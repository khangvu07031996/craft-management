import { Router } from 'express';
import { authenticate } from '../middleware/auth.middleware';
import { requireAdmin } from '../middleware/role.middleware';
import { chatWithProductBot } from '../controllers/bot.controller';

const router = Router();

router.use(authenticate);
router.post('/chat', requireAdmin, chatWithProductBot);

export default router;
