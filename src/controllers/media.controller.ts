import { Request, Response } from 'express';
import path from 'path';
import { randomUUID } from 'crypto';
import mediaModel from '../models/media.model';
import workItemModel from '../models/workItem.model';
import materialIntakeModel from '../models/materialIntake.model';
import employeeModel from '../models/employee.model';
import userModel from '../models/user.model';
import { UserRole } from '../types/user.types';
import { isSiloReady, putMediaObject, removeMediaObject } from '../services/silo.service';

const ALLOWED_MIME = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/gif']);

const normalizedMime = (file: Express.Multer.File): string => {
  const mime = (file.mimetype || '').toLowerCase();
  if (mime === 'image/jpg') return 'image/jpeg';
  if (ALLOWED_MIME.has(mime)) return mime === 'image/jpg' ? 'image/jpeg' : mime;

  const ext = path.extname(file.originalname || '').toLowerCase();
  if (!mime || mime === 'application/octet-stream') {
    if (ext === '.png') return 'image/png';
    if (ext === '.webp') return 'image/webp';
    if (ext === '.gif') return 'image/gif';
    if (ext === '.jpg' || ext === '.jpeg' || ext === '') return 'image/jpeg';
  }
  return mime;
};
const MAX_FILE_SIZE = 8 * 1024 * 1024;

const extensionFor = (mimeType: string, originalName: string): string => {
  const fromName = path.extname(originalName).toLowerCase();
  if (fromName && fromName.length <= 5) return fromName;
  if (mimeType === 'image/png') return '.png';
  if (mimeType === 'image/webp') return '.webp';
  if (mimeType === 'image/gif') return '.gif';
  return '.jpg';
};

const unavailable = (res: Response) =>
  res.status(503).json({
    success: false,
    message: 'Kho media Silo chưa sẵn sàng',
  });

export const listMediaCovers = async (_req: Request, res: Response) => {
  try {
    const covers = await mediaModel.listCovers();
    return res.json({ success: true, data: covers });
  } catch (error: any) {
    return res.status(500).json({
      success: false,
      message: 'Không lấy được ảnh sản phẩm',
      error: error.message,
    });
  }
};

export const listMediaByWorkItem = async (req: Request, res: Response) => {
  try {
    const { workItemId } = req.query;
    if (!workItemId || typeof workItemId !== 'string') {
      return res.status(400).json({
        success: false,
        message: 'Thiếu workItemId',
      });
    }
    const items = await mediaModel.listByWorkItem(workItemId);
    return res.json({ success: true, data: items });
  } catch (error: any) {
    return res.status(500).json({
      success: false,
      message: 'Không lấy được danh sách media',
      error: error.message,
    });
  }
};

export const uploadMedia = async (req: Request, res: Response) => {
  try {
    if (!isSiloReady()) {
      return unavailable(res);
    }

    const workItemId = typeof req.body?.workItemId === 'string' ? req.body.workItemId : '';
    if (!workItemId) {
      return res.status(400).json({ success: false, message: 'Thiếu workItemId' });
    }

    const workItem = await workItemModel.getWorkItemById(workItemId);
    if (!workItem) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy sản phẩm' });
    }

    const files = (req.files as Express.Multer.File[] | undefined) || [];
    if (files.length === 0) {
      return res.status(400).json({ success: false, message: 'Chưa chọn file media' });
    }

    const created = [];
    for (const file of files) {
      const mimeType = normalizedMime(file);
      if (!ALLOWED_MIME.has(mimeType) && mimeType !== 'image/jpeg') {
        return res.status(400).json({
          success: false,
          message: 'Chỉ nhận ảnh JPG, PNG, WEBP hoặc GIF',
        });
      }
      if (file.size > MAX_FILE_SIZE) {
        return res.status(400).json({
          success: false,
          message: 'Mỗi file tối đa 8MB',
        });
      }

      const storedMime = mimeType === 'image/jpg' ? 'image/jpeg' : mimeType;
      const objectKey = `products/${workItemId}/${randomUUID()}${extensionFor(storedMime, file.originalname)}`;
      const publicUrl = await putMediaObject(objectKey, file.buffer, storedMime);
      const asset = await mediaModel.create({
        workItemId,
        objectKey,
        originalName: file.originalname || `anh-san-pham${extensionFor(storedMime, '')}`,
        mimeType: storedMime,
        sizeBytes: file.size,
        publicUrl,
        createdBy: req.user?.userId,
      });
      created.push(asset);
    }

    return res.status(201).json({
      success: true,
      data: created,
      message: `Đã lưu ${created.length} file media`,
    });
  } catch (error: any) {
    console.error('Error uploading media:', error);
    return res.status(500).json({
      success: false,
      message: 'Không lưu được media',
      error: error.message,
    });
  }
};

export const deleteMedia = async (req: Request, res: Response) => {
  try {
    if (!isSiloReady()) {
      return unavailable(res);
    }

    const asset = await mediaModel.getById(req.params.id);
    if (!asset) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy media' });
    }

    const user = req.user?.userId ? await userModel.getUserById(req.user.userId) : null;
    if (!user) {
      return res.status(401).json({ success: false, message: 'Chưa đăng nhập' });
    }
    const canDeleteOwnPhoto =
      user.role === UserRole.DISPATCHER &&
      Boolean(asset.workItemId) &&
      asset.createdBy === user.id;
    if (user.role !== UserRole.ADMIN && !canDeleteOwnPhoto) {
      return res.status(403).json({
        success: false,
        message: 'Chỉ xóa được ảnh sản phẩm do mình thêm',
      });
    }

    await removeMediaObject(asset.objectKey);
    await mediaModel.deleteById(asset.id);
    return res.json({ success: true, message: 'Đã xóa media' });
  } catch (error: any) {
    console.error('Error deleting media:', error);
    return res.status(500).json({
      success: false,
      message: 'Không xóa được media',
      error: error.message,
    });
  }
};

export const listEmployeeAvatars = async (_req: Request, res: Response) => {
  try {
    const avatars = await mediaModel.listEmployeeAvatars();
    return res.json({ success: true, data: avatars });
  } catch (error: any) {
    return res.status(500).json({
      success: false,
      message: 'Không lấy được ảnh nhân viên',
      error: error.message,
    });
  }
};

export const getEmployeeAvatar = async (req: Request, res: Response) => {
  try {
    const asset = await mediaModel.getByEmployeeId(req.params.employeeId);
    return res.json({ success: true, data: asset });
  } catch (error: any) {
    return res.status(500).json({
      success: false,
      message: 'Không lấy được ảnh nhân viên',
      error: error.message,
    });
  }
};

export const uploadEmployeeAvatar = async (req: Request, res: Response) => {
  try {
    if (!isSiloReady()) {
      return unavailable(res);
    }

    const employeeId = typeof req.body?.employeeId === 'string' ? req.body.employeeId : '';
    if (!employeeId) {
      return res.status(400).json({ success: false, message: 'Thiếu employeeId' });
    }

    const employee = await employeeModel.getEmployeeById(employeeId);
    if (!employee) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy nhân viên' });
    }

    const file = req.file;
    if (!file) {
      return res.status(400).json({ success: false, message: 'Chưa chọn ảnh nhân viên' });
    }

    const mimeType = normalizedMime(file);
    if (!ALLOWED_MIME.has(mimeType) && mimeType !== 'image/jpeg') {
      return res.status(400).json({
        success: false,
        message: 'Chỉ nhận ảnh JPG, PNG, WEBP hoặc GIF',
      });
    }
    if (file.size > MAX_FILE_SIZE) {
      return res.status(400).json({
        success: false,
        message: 'Mỗi file tối đa 8MB',
      });
    }

    const storedMime = mimeType === 'image/jpg' ? 'image/jpeg' : mimeType;
    const objectKey = `employees/${employeeId}/${randomUUID()}${extensionFor(storedMime, file.originalname)}`;
    const publicUrl = await putMediaObject(objectKey, file.buffer, storedMime);
    const fileFields = {
      objectKey,
      originalName: file.originalname || `anh-nhan-vien${extensionFor(storedMime, '')}`,
      mimeType: storedMime,
      sizeBytes: file.size,
      publicUrl,
    };

    const existing = await mediaModel.getByEmployeeId(employeeId);
    let asset;
    try {
      asset = existing
        ? await mediaModel.updateFile(existing.id, fileFields)
        : await mediaModel.create({
            employeeId,
            createdBy: req.user?.userId,
            ...fileFields,
          });
    } catch (error) {
      await removeMediaObject(objectKey).catch(() => undefined);
      throw error;
    }

    if (existing && existing.objectKey !== objectKey) {
      await removeMediaObject(existing.objectKey).catch((error) => {
        console.warn('Could not remove previous employee avatar', existing.objectKey, error);
      });
    }

    return res.status(201).json({
      success: true,
      data: asset,
      message: 'Đã lưu ảnh nhân viên',
    });
  } catch (error: any) {
    console.error('Error uploading employee avatar:', error);
    return res.status(500).json({
      success: false,
      message: 'Không lưu được ảnh nhân viên',
      error: error.message,
    });
  }
};

export const deleteMediaForWorkItem = async (workItemId: string): Promise<void> => {
  const assets = await mediaModel.listByWorkItemForDelete(workItemId);
  for (const asset of assets) {
    try {
      if (isSiloReady()) {
        await removeMediaObject(asset.objectKey);
      }
    } catch (error) {
      console.warn('Could not remove media object', asset.objectKey, error);
    }
  }
};

const currentUser = async (req: Request) => {
  if (!req.user?.userId) return null;
  return userModel.getUserById(req.user.userId);
};

export const getMyAvatar = async (req: Request, res: Response) => {
  try {
    const user = await currentUser(req);
    if (!user) {
      return res.status(401).json({ success: false, message: 'Chưa đăng nhập' });
    }
    if (user.employeeId) {
      const employeeAvatar = await mediaModel.getByEmployeeId(user.employeeId);
      if (employeeAvatar) {
        return res.json({ success: true, data: employeeAvatar });
      }
    }
    const userAvatar = await mediaModel.getByUserId(user.id);
    return res.json({ success: true, data: userAvatar });
  } catch (error: any) {
    return res.status(500).json({
      success: false,
      message: 'Không lấy được ảnh tài khoản',
      error: error.message,
    });
  }
};

export const uploadMyAvatar = async (req: Request, res: Response) => {
  try {
    if (!isSiloReady()) {
      return unavailable(res);
    }
    const user = await currentUser(req);
    if (!user) {
      return res.status(401).json({ success: false, message: 'Chưa đăng nhập' });
    }

    const file = req.file;
    if (!file) {
      return res.status(400).json({ success: false, message: 'Chưa chọn ảnh đại diện' });
    }
    const mimeType = normalizedMime(file);
    if (!ALLOWED_MIME.has(mimeType) && mimeType !== 'image/jpeg') {
      return res.status(400).json({
        success: false,
        message: 'Chỉ nhận ảnh JPG, PNG, WEBP hoặc GIF',
      });
    }
    if (file.size > MAX_FILE_SIZE) {
      return res.status(400).json({
        success: false,
        message: 'Mỗi file tối đa 8MB',
      });
    }

    const storedMime = mimeType === 'image/jpg' ? 'image/jpeg' : mimeType;
    const ownerFolder = user.employeeId ? `employees/${user.employeeId}` : `users/${user.id}`;
    const objectKey = `${ownerFolder}/${randomUUID()}${extensionFor(storedMime, file.originalname)}`;
    const publicUrl = await putMediaObject(objectKey, file.buffer, storedMime);
    const fileFields = {
      objectKey,
      originalName: file.originalname || `anh-dai-dien${extensionFor(storedMime, '')}`,
      mimeType: storedMime,
      sizeBytes: file.size,
      publicUrl,
    };

    const existing = user.employeeId
      ? await mediaModel.getByEmployeeId(user.employeeId)
      : await mediaModel.getByUserId(user.id);
    let asset;
    try {
      asset = existing
        ? await mediaModel.updateFile(existing.id, fileFields)
        : await mediaModel.create({
            employeeId: user.employeeId,
            userId: user.employeeId ? undefined : user.id,
            createdBy: user.id,
            ...fileFields,
          });
    } catch (error) {
      await removeMediaObject(objectKey).catch(() => undefined);
      throw error;
    }

    if (existing && existing.objectKey !== objectKey) {
      await removeMediaObject(existing.objectKey).catch((error) => {
        console.warn('Could not remove previous account avatar', existing.objectKey, error);
      });
    }

    return res.status(201).json({
      success: true,
      data: asset,
      message: 'Đã lưu ảnh đại diện',
    });
  } catch (error: any) {
    console.error('Error uploading account avatar:', error);
    return res.status(500).json({
      success: false,
      message: 'Không lưu được ảnh đại diện',
      error: error.message,
    });
  }
};

export const deleteMyAvatar = async (req: Request, res: Response) => {
  try {
    const user = await currentUser(req);
    if (!user) {
      return res.status(401).json({ success: false, message: 'Chưa đăng nhập' });
    }
    const asset = user.employeeId
      ? (await mediaModel.getByEmployeeId(user.employeeId)) || (await mediaModel.getByUserId(user.id))
      : await mediaModel.getByUserId(user.id);
    if (!asset) {
      return res.json({ success: true, message: 'Chưa có ảnh đại diện' });
    }
    if (isSiloReady()) {
      await removeMediaObject(asset.objectKey).catch((error) => {
        console.warn('Could not remove account avatar', asset.objectKey, error);
      });
    }
    await mediaModel.deleteById(asset.id);
    return res.json({ success: true, message: 'Đã xóa ảnh đại diện' });
  } catch (error: any) {
    return res.status(500).json({
      success: false,
      message: 'Không xóa được ảnh đại diện',
      error: error.message,
    });
  }
};

export const listMediaByMaterialIntake = async (req: Request, res: Response) => {
  try {
    const intake = await materialIntakeModel.getById(req.params.materialIntakeId);
    if (!intake) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy phiếu nhập' });
    }
    const items = await mediaModel.listByMaterialIntake(intake.id);
    return res.json({ success: true, data: items });
  } catch (error: any) {
    return res.status(500).json({
      success: false,
      message: 'Không lấy được ảnh hóa đơn',
      error: error.message,
    });
  }
};

export const uploadMaterialInvoice = async (req: Request, res: Response) => {
  try {
    if (!isSiloReady()) {
      return unavailable(res);
    }

    const materialIntakeId = typeof req.body?.materialIntakeId === 'string' ? req.body.materialIntakeId : '';
    if (!materialIntakeId) {
      return res.status(400).json({ success: false, message: 'Thiếu phiếu nhập' });
    }

    const intake = await materialIntakeModel.getById(materialIntakeId);
    if (!intake) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy phiếu nhập' });
    }

    const files = (req.files as Express.Multer.File[] | undefined) || [];
    if (files.length === 0) {
      return res.status(400).json({ success: false, message: 'Chưa chọn ảnh hóa đơn' });
    }

    const existing = await mediaModel.listByMaterialIntake(materialIntakeId);
    if (existing.length + files.length > 5) {
      return res.status(400).json({ success: false, message: 'Mỗi phiếu nhập lưu tối đa 5 ảnh hóa đơn' });
    }

    const created = [];
    for (const file of files) {
      const mimeType = normalizedMime(file);
      if (!ALLOWED_MIME.has(mimeType) && mimeType !== 'image/jpeg') {
        return res.status(400).json({
          success: false,
          message: 'Chỉ nhận ảnh JPG, PNG, WEBP hoặc GIF',
        });
      }
      if (file.size > MAX_FILE_SIZE) {
        return res.status(400).json({
          success: false,
          message: 'Mỗi file tối đa 8MB',
        });
      }

      const storedMime = mimeType === 'image/jpg' ? 'image/jpeg' : mimeType;
      const objectKey = `materials/${materialIntakeId}/${randomUUID()}${extensionFor(storedMime, file.originalname)}`;
      const publicUrl = await putMediaObject(objectKey, file.buffer, storedMime);
      const asset = await mediaModel.create({
        materialIntakeId,
        objectKey,
        originalName: file.originalname || `hoa-don${extensionFor(storedMime, '')}`,
        mimeType: storedMime,
        sizeBytes: file.size,
        publicUrl,
        createdBy: req.user?.userId,
      });
      created.push(asset);
    }

    return res.status(201).json({
      success: true,
      data: created,
      message: `Đã lưu ${created.length} ảnh hóa đơn`,
    });
  } catch (error: any) {
    console.error('Error uploading material invoice:', error);
    return res.status(500).json({
      success: false,
      message: 'Không lưu được ảnh hóa đơn',
      error: error.message,
    });
  }
};

export const deleteMediaForMaterialIntake = async (materialIntakeId: string): Promise<void> => {
  const assets = await mediaModel.listByMaterialIntake(materialIntakeId);
  for (const asset of assets) {
    try {
      if (isSiloReady()) {
        await removeMediaObject(asset.objectKey);
      }
    } catch (error) {
      console.warn('Could not remove material invoice', asset.objectKey, error);
    }
    await mediaModel.deleteById(asset.id);
  }
};

export const deleteMediaForEmployee = async (employeeId: string): Promise<void> => {
  const asset = await mediaModel.getByEmployeeId(employeeId);
  if (!asset) return;
  try {
    if (isSiloReady()) {
      await removeMediaObject(asset.objectKey);
    }
  } catch (error) {
    console.warn('Could not remove employee avatar', asset.objectKey, error);
  }
  await mediaModel.deleteById(asset.id);
};
