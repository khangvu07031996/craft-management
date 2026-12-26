import { Router } from 'express';
import authRoutes from './auth.routes';
import userRoutes from './user.routes';
import employeeRoutes from './employee.routes';
import workRoutes from './work.routes';
import botRoutes from './bot.routes';
import mediaRoutes from './media.routes';
import materialRoutes from './material.routes';
import shipmentRoutes from './shipment.routes';
import dealerRoutes from './dealer.routes';
import steelCustomerRoutes from './steelCustomer.routes';

const router = Router();

// Register routes
router.use('/auth', authRoutes);
router.use('/users', userRoutes);
router.use('/employees', employeeRoutes);
router.use('/work', workRoutes);
router.use('/bots', botRoutes);
router.use('/media', mediaRoutes);
router.use('/materials', materialRoutes);
router.use('/shipments', shipmentRoutes);
router.use('/dealers', dealerRoutes);
router.use('/steel-customers', steelCustomerRoutes);

// Health check endpoint
router.get('/health', (_req, res) => {
  res.status(200).json({
    success: true,
    message: 'Server is running',
    timestamp: new Date().toISOString(),
  });
});

export default router;
