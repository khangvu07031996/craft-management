import { Router } from 'express';
import { authenticate } from '../middleware/auth.middleware';
import { requireAdmin } from '../middleware/role.middleware';
import {
  createMaterialIntake,
  deleteMaterialIntake,
  getMaterialIntake,
  listMaterialIntakes,
  updateMaterialIntake,
} from '../controllers/materialIntake.controller';

const router = Router();

router.use(authenticate);
router.use(requireAdmin);
router.get('/', listMaterialIntakes);
router.get('/:id', getMaterialIntake);
router.post('/', createMaterialIntake);
router.put('/:id', updateMaterialIntake);
router.delete('/:id', deleteMaterialIntake);

export default router;
