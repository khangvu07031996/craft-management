import { Request, Response } from 'express';
import { handleProductChat } from '../bots/productChatFlow';
import userModel from '../models/user.model';

export const chatWithProductBot = async (req: Request, res: Response) => {
  try {
    const message = typeof req.body?.message === 'string' ? req.body.message : '';
    const userId = req.user?.userId;
    if (!userId) {
      return res.status(401).json({ success: false, message: 'Authentication required' });
    }

    const user = await userModel.getUserById(userId);
    const reply = await handleProductChat('web', userId, message, {
      firstName: user?.firstName,
      lastName: user?.lastName,
    });
    return res.json({
      success: true,
      data: { reply },
    });
  } catch (error: any) {
    console.error('Error handling product bot chat:', error);
    return res.status(500).json({
      success: false,
      message: 'Không xử lý được tin nhắn bot',
      error: error.message,
    });
  }
};
