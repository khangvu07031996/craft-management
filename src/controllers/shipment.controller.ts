import { Request, Response } from 'express';
import shipmentModel, { DestinationType, ShipmentError, ShipmentItemInput } from '../models/shipment.model';

const parseDate = (value: unknown): string | null => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T00:00:00`);
  if (Number.isNaN(date.getTime())) return null;
  return value;
};

const parseItems = (value: unknown): ShipmentItemInput[] | { error: string } => {
  if (!Array.isArray(value) || value.length === 0) {
    return { error: 'Chọn ít nhất một sản phẩm' };
  }

  const items: ShipmentItemInput[] = [];
  const seen = new Set<string>();
  for (const raw of value) {
    const workItemId = typeof raw?.workItemId === 'string' ? raw.workItemId : '';
    const quantity = Number(raw?.quantity);
    if (!workItemId) return { error: 'Thiếu sản phẩm trong phiếu' };
    if (!Number.isFinite(quantity) || quantity <= 0) return { error: 'Số lượng phải lớn hơn 0' };
    if (seen.has(workItemId)) return { error: 'Mỗi sản phẩm chỉ chọn một lần trong phiếu' };
    seen.add(workItemId);
    items.push({ workItemId, quantity });
  }
  return items;
};

const handleError = (res: Response, error: unknown, fallback: string) => {
  if (error instanceof ShipmentError) {
    return res.status(error.status).json({ success: false, message: error.message });
  }
  const message = error instanceof Error ? error.message : fallback;
  return res.status(500).json({ success: false, message: fallback, error: message });
};

export const getShipmentStock = async (_req: Request, res: Response) => {
  try {
    const data = await shipmentModel.listStock();
    return res.json({ success: true, data });
  } catch (error) {
    return handleError(res, error, 'Không lấy được tồn xuất hàng');
  }
};

export const listShipments = async (req: Request, res: Response) => {
  try {
    const data = await shipmentModel.listShipments({
      destinationType: typeof req.query.destinationType === 'string' ? req.query.destinationType : undefined,
      from: typeof req.query.from === 'string' ? req.query.from : undefined,
      to: typeof req.query.to === 'string' ? req.query.to : undefined,
    });
    return res.json({ success: true, data });
  } catch (error) {
    return handleError(res, error, 'Không lấy được phiếu xuất');
  }
};

export const createShipment = async (req: Request, res: Response) => {
  try {
    const userId = req.user?.userId;
    if (!userId) return res.status(401).json({ success: false, message: 'Unauthorized' });

    const shippedAt = parseDate(req.body?.shippedAt);
    if (!shippedAt) return res.status(400).json({ success: false, message: 'Chọn ngày xuất' });

    const destinationType = req.body?.destinationType;
    if (destinationType !== 'customer' && destinationType !== 'dealer') {
      return res.status(400).json({ success: false, message: 'Chọn khách ngoài hoặc đại lý' });
    }

    const dealerId = typeof req.body?.dealerId === 'string' ? req.body.dealerId.trim() : '';
    const recipientName = typeof req.body?.recipientName === 'string' ? req.body.recipientName.trim().replace(/\s+/g, ' ') : '';
    if (destinationType === 'dealer' && !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(dealerId)) {
      return res.status(400).json({ success: false, message: 'Chọn đại lý đã cấu hình' });
    }
    if (destinationType === 'customer' && !recipientName) {
      return res.status(400).json({ success: false, message: 'Nhập tên khách hàng' });
    }
    if (recipientName.length > 255) {
      return res.status(400).json({ success: false, message: 'Tên nơi nhận tối đa 255 ký tự' });
    }

    const items = parseItems(req.body?.items);
    if ('error' in items) return res.status(400).json({ success: false, message: items.error });

    const recipientPhone = typeof req.body?.recipientPhone === 'string' ? req.body.recipientPhone.trim() : '';
    const note = typeof req.body?.note === 'string' ? req.body.note.trim() : '';

    const data = await shipmentModel.createShipment({
      shippedAt,
      destinationType: destinationType as DestinationType,
      recipientName: recipientName || 'Đại lý',
      recipientPhone: recipientPhone || undefined,
      dealerId: destinationType === 'dealer' ? dealerId : undefined,
      note: note || undefined,
      items,
      createdBy: userId,
    });

    return res.status(201).json({ success: true, data, message: 'Đã lưu phiếu xuất' });
  } catch (error) {
    return handleError(res, error, 'Không lưu được phiếu xuất');
  }
};

export const updateShipment = async (req: Request, res: Response) => {
  try {
    const userId = req.user?.userId;
    if (!userId) return res.status(401).json({ success: false, message: 'Unauthorized' });

    const shippedAt = parseDate(req.body?.shippedAt);
    if (!shippedAt) return res.status(400).json({ success: false, message: 'Chọn ngày xuất' });

    const items = parseItems(req.body?.items);
    if ('error' in items) return res.status(400).json({ success: false, message: items.error });

    const recipientName = typeof req.body?.recipientName === 'string' ? req.body.recipientName.trim().replace(/\s+/g, ' ') : '';
    if (recipientName.length > 255) {
      return res.status(400).json({ success: false, message: 'Tên nơi nhận tối đa 255 ký tự' });
    }
    const recipientPhone = typeof req.body?.recipientPhone === 'string' ? req.body.recipientPhone.trim() : '';
    const note = typeof req.body?.note === 'string' ? req.body.note.trim() : '';

    const data = await shipmentModel.updateShipment(req.params.id, {
      shippedAt,
      recipientName: recipientName || undefined,
      recipientPhone: recipientPhone || undefined,
      note: note || undefined,
      items,
    });
    return res.json({ success: true, data, message: 'Đã sửa phiếu xuất' });
  } catch (error) {
    return handleError(res, error, 'Không sửa được phiếu xuất');
  }
};

export const updateDealerReceipt = async (req: Request, res: Response) => {
  try {
    const userId = req.user?.userId;
    if (!userId) return res.status(401).json({ success: false, message: 'Unauthorized' });

    const receivedAt = parseDate(req.body?.receivedAt);
    if (!receivedAt) return res.status(400).json({ success: false, message: 'Chọn ngày nhập' });

    const items = parseItems(req.body?.items);
    if ('error' in items) return res.status(400).json({ success: false, message: items.error });

    const note = typeof req.body?.note === 'string' ? req.body.note.trim() : '';
    const data = await shipmentModel.updateDealerReceipt(req.params.id, {
      receivedAt,
      note: note || undefined,
      items,
    });
    return res.json({ success: true, data, message: 'Đã sửa phiếu nhập' });
  } catch (error) {
    return handleError(res, error, 'Không sửa được phiếu nhập');
  }
};

export const cancelShipment = async (req: Request, res: Response) => {
  try {
    const userId = req.user?.userId;
    if (!userId) return res.status(401).json({ success: false, message: 'Unauthorized' });
    const data = await shipmentModel.cancelShipment(req.params.id, userId);
    return res.json({ success: true, data, message: 'Đã hủy phiếu xuất' });
  } catch (error) {
    return handleError(res, error, 'Không hủy được phiếu xuất');
  }
};

export const listDealerBalances = async (_req: Request, res: Response) => {
  try {
    const data = await shipmentModel.listDealerBalances();
    return res.json({ success: true, data });
  } catch (error) {
    return handleError(res, error, 'Không lấy được công nợ đại lý');
  }
};

export const listDealerReceipts = async (req: Request, res: Response) => {
  try {
    const data = await shipmentModel.listDealerReceipts({
      from: typeof req.query.from === 'string' ? req.query.from : undefined,
      to: typeof req.query.to === 'string' ? req.query.to : undefined,
    });
    return res.json({ success: true, data });
  } catch (error) {
    return handleError(res, error, 'Không lấy được phiếu nhập');
  }
};

export const createDealerReceipt = async (req: Request, res: Response) => {
  try {
    const userId = req.user?.userId;
    if (!userId) return res.status(401).json({ success: false, message: 'Unauthorized' });

    const receivedAt = parseDate(req.body?.receivedAt);
    if (!receivedAt) return res.status(400).json({ success: false, message: 'Chọn ngày nhập' });

    const dealerName = typeof req.body?.dealerName === 'string' ? req.body.dealerName.trim().replace(/\s+/g, ' ') : '';
    if (!dealerName) return res.status(400).json({ success: false, message: 'Chọn đại lý' });

    const items = parseItems(req.body?.items);
    if ('error' in items) return res.status(400).json({ success: false, message: items.error });

    const note = typeof req.body?.note === 'string' ? req.body.note.trim() : '';
    const data = await shipmentModel.createDealerReceipt({
      receivedAt,
      dealerName,
      note: note || undefined,
      items,
      createdBy: userId,
    });

    return res.status(201).json({ success: true, data, message: 'Đã lưu phiếu nhập' });
  } catch (error) {
    return handleError(res, error, 'Không lưu được phiếu nhập');
  }
};

export const cancelDealerReceipt = async (req: Request, res: Response) => {
  try {
    const userId = req.user?.userId;
    if (!userId) return res.status(401).json({ success: false, message: 'Unauthorized' });
    const data = await shipmentModel.cancelDealerReceipt(req.params.id, userId);
    return res.json({ success: true, data, message: 'Đã hủy phiếu nhập' });
  } catch (error) {
    return handleError(res, error, 'Không hủy được phiếu nhập');
  }
};
