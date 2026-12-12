import { Request, Response } from 'express';
import materialIntakeModel, { MATERIAL_CATALOG, MaterialType, materialNeedsVariant } from '../models/materialIntake.model';
import { deleteMediaForMaterialIntake } from './media.controller';

const isMaterialType = (value: unknown): value is MaterialType =>
  typeof value === 'string' && value in MATERIAL_CATALOG;

const parseDate = (value: unknown): string | null => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T00:00:00`);
  if (Number.isNaN(date.getTime())) return null;
  return value;
};

const parseInput = (body: any) => {
  if (!isMaterialType(body?.materialType)) {
    return { error: 'Chọn loại nguyên liệu' };
  }
  const quantity = Number(body.quantity);
  if (!Number.isFinite(quantity) || quantity <= 0) {
    return { error: 'Số lượng phải lớn hơn 0' };
  }
  const unitPrice = Number(body.unitPrice);
  if (!Number.isFinite(unitPrice) || unitPrice < 0) {
    return { error: 'Giá nhập phải lớn hơn hoặc bằng 0' };
  }
  const supplier = typeof body.supplier === 'string' ? body.supplier.trim() : '';
  if (!supplier) {
    return { error: 'Nhập nguồn cung cấp' };
  }
  const intakeDate = parseDate(body.intakeDate);
  if (!intakeDate) {
    return { error: 'Chọn ngày nhập' };
  }
  const note = typeof body.note === 'string' ? body.note.trim() : '';
  const materialType = body.materialType as MaterialType;
  const variant = typeof body.variant === 'string' ? body.variant.trim().replace(/\s+/g, ' ') : '';
  if (materialNeedsVariant(materialType)) {
    if (!variant) {
      return { error: materialType === 'steel' ? 'Chọn loại sắt' : 'Chọn loại hóa chất' };
    }
    if (variant.length > 40) {
      return { error: 'Loại nguyên liệu tối đa 40 ký tự' };
    }
  }
  return {
    data: {
      materialType,
      variant: materialNeedsVariant(materialType) ? variant : undefined,
      quantity,
      unitPrice,
      supplier,
      intakeDate,
      note: note || undefined,
    },
  };
};

export const listMaterialIntakes = async (req: Request, res: Response) => {
  try {
    const materialType = typeof req.query.materialType === 'string' ? req.query.materialType : undefined;
    if (materialType && !isMaterialType(materialType)) {
      return res.status(400).json({ success: false, message: 'Loại nguyên liệu không hợp lệ' });
    }
    const items = await materialIntakeModel.list({
      materialType,
      supplier: typeof req.query.supplier === 'string' ? req.query.supplier : undefined,
      from: typeof req.query.from === 'string' ? req.query.from : undefined,
      to: typeof req.query.to === 'string' ? req.query.to : undefined,
    });
    return res.json({ success: true, data: items });
  } catch (error: any) {
    console.error('Error listing material intakes:', error);
    return res.status(500).json({ success: false, message: 'Không lấy được sổ nhập nguyên liệu', error: error.message });
  }
};

export const getMaterialIntake = async (req: Request, res: Response) => {
  try {
    const item = await materialIntakeModel.getById(req.params.id);
    if (!item) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy phiếu nhập' });
    }
    return res.json({ success: true, data: item });
  } catch (error: any) {
    return res.status(500).json({ success: false, message: 'Không lấy được phiếu nhập', error: error.message });
  }
};

export const createMaterialIntake = async (req: Request, res: Response) => {
  try {
    const parsed = parseInput(req.body);
    if ('error' in parsed) {
      return res.status(400).json({ success: false, message: parsed.error });
    }
    const item = await materialIntakeModel.create({
      ...parsed.data,
      createdBy: req.user?.userId,
    });
    return res.status(201).json({ success: true, data: item, message: 'Đã lưu phiếu nhập' });
  } catch (error: any) {
    console.error('Error creating material intake:', error);
    return res.status(500).json({ success: false, message: 'Không lưu được phiếu nhập', error: error.message });
  }
};

export const updateMaterialIntake = async (req: Request, res: Response) => {
  try {
    const parsed = parseInput(req.body);
    if ('error' in parsed) {
      return res.status(400).json({ success: false, message: parsed.error });
    }
    const item = await materialIntakeModel.update(req.params.id, parsed.data);
    if (!item) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy phiếu nhập' });
    }
    return res.json({ success: true, data: item, message: 'Đã cập nhật phiếu nhập' });
  } catch (error: any) {
    console.error('Error updating material intake:', error);
    return res.status(500).json({ success: false, message: 'Không cập nhật được phiếu nhập', error: error.message });
  }
};

export const deleteMaterialIntake = async (req: Request, res: Response) => {
  try {
    const existing = await materialIntakeModel.getById(req.params.id);
    if (!existing) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy phiếu nhập' });
    }
    await deleteMediaForMaterialIntake(req.params.id);
    await materialIntakeModel.delete(req.params.id);
    return res.json({ success: true, message: 'Đã xóa phiếu nhập' });
  } catch (error: any) {
    console.error('Error deleting material intake:', error);
    return res.status(500).json({ success: false, message: 'Không xóa được phiếu nhập', error: error.message });
  }
};
