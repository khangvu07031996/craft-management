import { Request, Response } from 'express';
import steelCustomerModel, { SteelCustomerError } from '../models/steelCustomer.model';

const cleanText = (value: unknown, max: number): string => {
  if (typeof value !== 'string') return '';
  return value.trim().replace(/\s+/g, ' ').slice(0, max);
};

const handleError = (res: Response, error: unknown, fallback: string) => {
  if (error instanceof SteelCustomerError) {
    return res.status(error.status).json({ success: false, message: error.message });
  }
  const message = error instanceof Error ? error.message : fallback;
  return res.status(500).json({ success: false, message: fallback, error: message });
};

export const listSteelCustomers = async (req: Request, res: Response) => {
  try {
    const activeOnly = req.query.active === '1' || req.query.active === 'true';
    const data = await steelCustomerModel.list(activeOnly);
    return res.json({ success: true, data });
  } catch (error) {
    return handleError(res, error, 'Không lấy được danh sách khách');
  }
};

export const createSteelCustomer = async (req: Request, res: Response) => {
  try {
    const name = cleanText(req.body?.name, 255);
    if (!name) return res.status(400).json({ success: false, message: 'Nhập tên khách' });
    const phone = cleanText(req.body?.phone, 50);
    const note = typeof req.body?.note === 'string' ? req.body.note.trim().slice(0, 500) : '';
    const data = await steelCustomerModel.create({
      name,
      phone: phone || undefined,
      note: note || undefined,
    });
    return res.status(201).json({ success: true, data, message: 'Đã thêm khách' });
  } catch (error) {
    return handleError(res, error, 'Không thêm được khách');
  }
};

export const updateSteelCustomer = async (req: Request, res: Response) => {
  try {
    const name = cleanText(req.body?.name, 255);
    if (!name) return res.status(400).json({ success: false, message: 'Nhập tên khách' });
    const phone = cleanText(req.body?.phone, 50);
    const note = typeof req.body?.note === 'string' ? req.body.note.trim().slice(0, 500) : '';
    const data = await steelCustomerModel.update(req.params.id, {
      name,
      phone: phone || undefined,
      note: note || undefined,
      isActive: req.body?.isActive !== false,
    });
    return res.json({ success: true, data, message: 'Đã cập nhật khách' });
  } catch (error) {
    return handleError(res, error, 'Không cập nhật được khách');
  }
};

export const deleteSteelCustomer = async (req: Request, res: Response) => {
  try {
    await steelCustomerModel.remove(req.params.id);
    return res.json({ success: true, message: 'Đã xóa khách' });
  } catch (error) {
    return handleError(res, error, 'Không xóa được khách');
  }
};
