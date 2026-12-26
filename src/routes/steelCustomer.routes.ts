import { Router } from 'express';
import { authenticate } from '../middleware/auth.middleware';
import { requireAdmin } from '../middleware/role.middleware';
import {
  createSteelCustomer,
  deleteSteelCustomer,
  listSteelCustomers,
  updateSteelCustomer,
} from '../controllers/steelCustomer.controller';

const router = Router();

router.use(authenticate);
router.get('/', requireAdmin, listSteelCustomers);
router.post('/', requireAdmin, createSteelCustomer);
router.put('/:id', requireAdmin, updateSteelCustomer);
router.delete('/:id', requireAdmin, deleteSteelCustomer);

export default router;
