import { Request, Response } from 'express';
import dealerModel, { DealerError } from '../models/dealer.model';

const cleanText = (value: unknown, max: number): string => {
  if (typeof value !== 'string') return '';
  return value.trim().replace(/\s+/g, ' ').slice(0, max);
};

const handleError = (res: Response, error: unknown, fallback: string) => {
  if (error instanceof DealerError) {
    return res.status(error.status).json({ success: false, message: error.message });
  }
  const message = error instanceof Error ? error.message : fallback;
  return res.status(500).json({ success: false, message: fallback, error: message });
};

export const listDealers = async (req: Request, res: Response) => {
  try {
    const activeOnly = req.query.active === '1' || req.query.active === 'true';
    const data = await dealerModel.list(activeOnly);
    return res.json({ success: true, data });
  } catch (error) {
    return handleError(res, error, 'Không lấy được danh sách đại lý');
  }
};

export const createDealer = async (req: Request, res: Response) => {
  try {
    const name = cleanText(req.body?.name, 255);
    if (!name) return res.status(400).json({ success: false, message: 'Nhập tên đại lý' });
    const phone = cleanText(req.body?.phone, 50);
    const address = typeof req.body?.address === 'string' ? req.body.address.trim().slice(0, 500) : '';
    const data = await dealerModel.create({
      name,
      phone: phone || undefined,
      address: address || undefined,
    });
    return res.status(201).json({ success: true, data, message: 'Đã thêm đại lý' });
  } catch (error) {
    return handleError(res, error, 'Không thêm được đại lý');
  }
};

export const updateDealer = async (req: Request, res: Response) => {
  try {
    const name = cleanText(req.body?.name, 255);
    if (!name) return res.status(400).json({ success: false, message: 'Nhập tên đại lý' });
    const phone = cleanText(req.body?.phone, 50);
    const address = typeof req.body?.address === 'string' ? req.body.address.trim().slice(0, 500) : '';
    const isActive = req.body?.isActive !== false;
    const data = await dealerModel.update(req.params.id, {
      name,
      phone: phone || undefined,
      address: address || undefined,
      isActive,
    });
    return res.json({ success: true, data, message: 'Đã cập nhật đại lý' });
  } catch (error) {
    return handleError(res, error, 'Không cập nhật được đại lý');
  }
};

export const deleteDealer = async (req: Request, res: Response) => {
  try {
    await dealerModel.remove(req.params.id);
    return res.json({ success: true, message: 'Đã xóa đại lý' });
  } catch (error) {
    return handleError(res, error, 'Không xóa được đại lý');
  }
};
