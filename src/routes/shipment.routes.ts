import { Router } from 'express';
import { authenticate } from '../middleware/auth.middleware';
import { requireAdmin, requireDispatcher } from '../middleware/role.middleware';
import {
  cancelDealerReceipt,
  cancelShipment,
  createDealerReceipt,
  createShipment,
  updateDealerReceipt,
  updateShipment,
  getShipmentStock,
  listDealerBalances,
  listDealerReceipts,
  listShipments,
} from '../controllers/shipment.controller';

const router = Router();

router.use(authenticate);
router.use(requireDispatcher);

router.get('/stock', getShipmentStock);
router.get('/dealer-balances', listDealerBalances);
router.get('/dealer-receipts', listDealerReceipts);
router.post('/dealer-receipts', createDealerReceipt);
router.put('/dealer-receipts/:id', updateDealerReceipt);
router.post('/dealer-receipts/:id/cancel', requireAdmin, cancelDealerReceipt);
router.get('/', listShipments);
router.post('/', createShipment);
router.put('/:id', updateShipment);
router.post('/:id/cancel', requireAdmin, cancelShipment);

export default router;
