import { Router } from 'express';
import { authenticate } from '../middleware/auth.middleware';
import { requireAdmin, requireDispatcher } from '../middleware/role.middleware';
import { createDealer, deleteDealer, listDealers, updateDealer } from '../controllers/dealer.controller';

const router = Router();

router.use(authenticate);
router.get('/', requireDispatcher, listDealers);
router.post('/', requireAdmin, createDealer);
router.put('/:id', requireAdmin, updateDealer);
router.delete('/:id', requireAdmin, deleteDealer);

export default router;
