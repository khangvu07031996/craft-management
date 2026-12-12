import { Router } from 'express';
import multer from 'multer';
import { authenticate } from '../middleware/auth.middleware';
import { requireAdmin, requireEmployee } from '../middleware/role.middleware';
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

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 8 * 1024 * 1024, files: 10 },
});

const router = Router();

router.use(authenticate);
router.get('/me', getMyAvatar);
router.post('/me', upload.single('file'), uploadMyAvatar);
router.delete('/me', deleteMyAvatar);
router.get('/covers', requireEmployee, listMediaCovers);
router.get('/avatars', requireAdmin, listEmployeeAvatars);
router.get('/employee/:employeeId', requireAdmin, getEmployeeAvatar);
router.get('/material/:materialIntakeId', requireAdmin, listMediaByMaterialIntake);
router.post('/material', requireAdmin, upload.array('files', 5), uploadMaterialInvoice);
router.get('/', requireEmployee, listMediaByWorkItem);
router.post('/', requireAdmin, upload.array('files', 10), uploadMedia);
router.post('/employee', requireAdmin, upload.single('file'), uploadEmployeeAvatar);
router.delete('/:id', requireAdmin, deleteMedia);

export default router;
