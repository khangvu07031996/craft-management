import { Router } from 'express';
import multer from 'multer';
import { authenticate } from '../middleware/auth.middleware';
import { requireAdmin, requireRole } from '../middleware/role.middleware';
import { UserRole } from '../types/user.types';
import {
  deleteMedia,
  deleteMyAvatar,
  getEmployeeAvatar,
  getMyAvatar,
  listEmployeeAvatars,
  listMediaByWorkItem,
  listMediaByMaterialIntake,
  listMediaCovers,
  uploadEmployeeAvatar,
  uploadMaterialInvoice,
  uploadMedia,
  uploadMyAvatar,
} from '../controllers/media.controller';

const requireProductPhotoReader = requireRole(UserRole.EMPLOYEE, UserRole.ADMIN, UserRole.DISPATCHER);
const requireProductPhotoWriter = requireRole(UserRole.ADMIN, UserRole.DISPATCHER);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 8 * 1024 * 1024, files: 10 },
});

const router = Router();

router.use(authenticate);
router.get('/me', getMyAvatar);
router.post('/me', upload.single('file'), uploadMyAvatar);
router.delete('/me', deleteMyAvatar);
router.get('/covers', requireProductPhotoReader, listMediaCovers);
router.get('/avatars', requireAdmin, listEmployeeAvatars);
router.get('/employee/:employeeId', requireAdmin, getEmployeeAvatar);
router.get('/material/:materialIntakeId', requireAdmin, listMediaByMaterialIntake);
router.post('/material', requireAdmin, upload.array('files', 5), uploadMaterialInvoice);
router.get('/', requireProductPhotoReader, listMediaByWorkItem);
router.post('/', requireProductPhotoWriter, upload.array('files', 10), uploadMedia);
router.post('/employee', requireAdmin, upload.single('file'), uploadEmployeeAvatar);
router.delete('/:id', requireRole(UserRole.ADMIN, UserRole.DISPATCHER), deleteMedia);

export default router;
