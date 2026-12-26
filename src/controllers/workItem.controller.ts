import { Request, Response } from 'express';
import workItemModel from '../models/workItem.model';
import steelCustomerModel from '../models/steelCustomer.model';
import shipmentModel from '../models/shipment.model';
import { CreateWorkItemDto, UpdateWorkItemDto } from '../types/work.types';
import { deleteMediaForWorkItem } from './media.controller';

export const getAllWorkItems = async (req: Request, res: Response) => {
  try {
    const { difficulty_level } = req.query;
    const workItems = await workItemModel.getAllWorkItems(
      difficulty_level as string | undefined
    );

    return res.json({
      success: true,
      data: workItems,
    });
  } catch (error: any) {
    console.error('Error fetching work items:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to fetch work items',
      error: error.message,
    });
  }
};

export const getWorkItemById = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const workItem = await workItemModel.getWorkItemById(id);

    if (!workItem) {
      return res.status(404).json({
        success: false,
        message: 'Work item not found',
      });
    }

    return res.json({
      success: true,
      data: workItem,
    });
  } catch (error: any) {
    console.error('Error fetching work item:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to fetch work item',
      error: error.message,
    });
  }
};

export const getSequencesInMonth = async (req: Request, res: Response) => {
  try {
    const { year, month } = req.params;
    const yearNum = parseInt(year);
    const monthNum = parseInt(month);
    
    if (isNaN(yearNum) || isNaN(monthNum) || monthNum < 1 || monthNum > 12) {
      return res.status(400).json({
        success: false,
        message: 'Invalid year or month'
      });
    }
    
    const sequences = await workItemModel.getSequencesInMonth(yearNum, monthNum);
    
    return res.json({
      success: true,
      data: sequences
    });
  } catch (error: any) {
    console.error('Error fetching sequences:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to fetch sequences',
      error: error.message,
    });
  }
};

export const createWorkItem = async (req: Request, res: Response) => {
  try {
    const workItemData: CreateWorkItemDto = req.body;
    
    // Validation - sizes is required
    if (!workItemData.sizes || !Array.isArray(workItemData.sizes) || workItemData.sizes.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'Phải chọn ít nhất 1 cỡ sản phẩm',
      });
    }

    // Validate sizes are valid (A-F only)
    const allowedSizes = ['A', 'B', 'C', 'D', 'E', 'F'];
    const invalidSizes = workItemData.sizes.filter(s => !allowedSizes.includes(s.toUpperCase()));
    if (invalidSizes.length > 0) {
      return res.status(400).json({
        success: false,
        message: `Cỡ không hợp lệ: ${invalidSizes.join(', ')}. Chỉ cho phép A-F`,
      });
    }

    // Normalize sizes to uppercase
    workItemData.sizes = workItemData.sizes.map(s => s.toUpperCase());

    if (workItemData.sizeSpecs !== undefined && !Array.isArray(workItemData.sizeSpecs)) {
      return res.status(400).json({
        success: false,
        message: 'Thông tin theo từng cỡ không hợp lệ',
      });
    }

    if (Array.isArray(workItemData.sizeSpecs)) {
      for (const spec of workItemData.sizeSpecs) {
        const size = String(spec?.size || '').toUpperCase();
        if (!workItemData.sizes.includes(size)) {
          return res.status(400).json({
            success: false,
            message: `Cỡ ${size || '?'} không nằm trong danh sách cỡ đã chọn`,
          });
        }
        if (spec.pricePerWeld === undefined || spec.pricePerWeld < 0) {
          return res.status(400).json({
            success: false,
            message: `Giá mối của cỡ ${size} phải lớn hơn hoặc bằng 0`,
          });
        }
        if (spec.weldsPerItem === undefined || spec.weldsPerItem < 0) {
          return res.status(400).json({
            success: false,
            message: `Số mối của cỡ ${size} phải lớn hơn hoặc bằng 0`,
          });
        }
        if (spec.totalQuantity !== undefined && spec.totalQuantity < 0) {
          return res.status(400).json({
            success: false,
            message: `Số lượng của cỡ ${size} phải lớn hơn hoặc bằng 0`,
          });
        }
        if (spec.maxOvertimeQuantity !== undefined && spec.maxOvertimeQuantity < 0) {
          return res.status(400).json({
            success: false,
            message: `Số lượng tăng ca của cỡ ${size} phải lớn hơn hoặc bằng 0`,
          });
        }
        spec.size = size;
      }
    }

    const sizeSpecBySize = new Map((workItemData.sizeSpecs || []).map((spec) => [spec.size.toUpperCase(), spec]));
    const hasCompleteSizeSpecs = workItemData.sizes.every((size) => {
      const spec = sizeSpecBySize.get(size);
      return spec && spec.pricePerWeld !== undefined && spec.weldsPerItem !== undefined;
    });

    if (hasCompleteSizeSpecs) {
      const firstSpec = sizeSpecBySize.get(workItemData.sizes[0]);
      if (workItemData.pricePerWeld === undefined && firstSpec) {
        workItemData.pricePerWeld = firstSpec.pricePerWeld;
      }
      if (workItemData.weldsPerItem === undefined && firstSpec) {
        workItemData.weldsPerItem = firstSpec.weldsPerItem;
      }
      if (workItemData.totalQuantity === undefined && firstSpec?.totalQuantity !== undefined) {
        workItemData.totalQuantity = firstSpec.totalQuantity;
      }
    }

    // Validate other required fields
    if (!workItemData.difficultyLevel || (!hasCompleteSizeSpecs && workItemData.pricePerWeld === undefined)) {
      return res.status(400).json({
        success: false,
        message: 'Difficulty level and price per weld are required',
      });
    }

    if (workItemData.pricePerWeld < 0) {
      return res.status(400).json({
        success: false,
        message: 'Price per weld must be non-negative',
      });
    }

    const hasQuantity =
      (workItemData.totalQuantity !== undefined && workItemData.totalQuantity >= 0) ||
      workItemData.sizes.every((size) => {
        const qty = sizeSpecBySize.get(size)?.totalQuantity;
        return qty !== undefined && qty >= 0;
      });

    if (!hasQuantity) {
      return res.status(400).json({
        success: false,
        message: 'Total quantity must be non-negative',
      });
    }

    if (!hasCompleteSizeSpecs && (workItemData.weldsPerItem === undefined || workItemData.weldsPerItem < 0)) {
      return res.status(400).json({
        success: false,
        message: 'Welds per item must be non-negative',
      });
    }

    if (workItemData.weldsPerItem !== undefined && workItemData.weldsPerItem < 0) {
      return res.status(400).json({
        success: false,
        message: 'Welds per item must be non-negative',
      });
    }

    if (workItemData.weight !== undefined && workItemData.weight < 0) {
      return res.status(400).json({
        success: false,
        message: 'Weight must be non-negative',
      });
    }

    if (workItemData.maxOvertimeQuantity !== undefined && workItemData.maxOvertimeQuantity < 0) {
      return res.status(400).json({
        success: false,
        message: 'Số lượng được tăng ca phải lớn hơn hoặc bằng 0',
      });
    }

    if (workItemData.fulfillmentType !== 'customer' && workItemData.fulfillmentType !== 'internal') {
      return res.status(400).json({
        success: false,
        message: 'Phải chọn loại hàng: khách ngoài hoặc nội bộ',
      });
    }

    if (workItemData.existingSequence) {
      const now = new Date();
      const sequences = await workItemModel.getSequencesInMonth(now.getFullYear(), now.getMonth() + 1);
      const existing = sequences.find((item) => item.sequence === workItemData.existingSequence);
      if (existing?.fulfillmentType && existing.fulfillmentType !== workItemData.fulfillmentType) {
        return res.status(400).json({
          success: false,
          message: existing.fulfillmentType === 'internal'
            ? 'STT này đang là hàng nội bộ. Cỡ mới phải cùng loại.'
            : 'STT này đang là hàng khách ngoài. Cỡ mới phải cùng loại.',
        });
      }
    }

    // Optional: Normalize empty strings
    if (workItemData.description !== undefined && workItemData.description.trim() === '') {
      workItemData.description = undefined;
    }
    if (workItemData.shape !== undefined && workItemData.shape.trim() === '') {
      workItemData.shape = undefined;
    }

    if (workItemData.mainEmployeeId) {
      const label = await workItemModel.getMainWorkerLabel(workItemData.mainEmployeeId);
      if (!label) {
        return res.status(400).json({
          success: false,
          message: 'Người làm chính không tồn tại',
        });
      }
    } else {
      workItemData.mainEmployeeId = undefined;
    }

    if (workItemData.fulfillmentType !== 'customer') {
      workItemData.customerId = undefined;
    } else if (workItemData.customerId) {
      const customer = await steelCustomerModel.getById(workItemData.customerId);
      if (!customer || !customer.isActive) {
        return res.status(400).json({
          success: false,
          message: 'Khách không tồn tại hoặc đã ngưng dùng',
        });
      }
    } else {
      workItemData.customerId = undefined;
    }

    workItemData.createdSource = 'admin';
    const workItems = await workItemModel.createWorkItem(workItemData);

    return res.status(201).json({
      success: true,
      data: workItems,
      message: `Đã tạo ${workItems.length} sản phẩm thành công`,
    });
  } catch (error: any) {
    console.error('Error creating work item:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to create work item',
      error: error.message,
    });
  }
};

export const updateWorkItem = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const workItemData: UpdateWorkItemDto = req.body;

    if (workItemData.pricePerWeld !== undefined && workItemData.pricePerWeld < 0) {
      return res.status(400).json({
        success: false,
        message: 'Price per weld must be non-negative',
      });
    }

    if (workItemData.totalQuantity !== undefined && workItemData.totalQuantity < 0) {
      return res.status(400).json({
        success: false,
        message: 'Total quantity must be non-negative',
      });
    }

    if (workItemData.weldsPerItem !== undefined && workItemData.weldsPerItem < 0) {
      return res.status(400).json({
        success: false,
        message: 'Welds per item must be non-negative',
      });
    }

    if (workItemData.weight !== undefined && workItemData.weight < 0) {
      return res.status(400).json({
        success: false,
        message: 'Weight must be non-negative',
      });
    }

    if (workItemData.maxOvertimeQuantity !== undefined && workItemData.maxOvertimeQuantity < 0) {
      return res.status(400).json({
        success: false,
        message: 'Số lượng được tăng ca phải lớn hơn hoặc bằng 0',
      });
    }

    if (workItemData.fulfillmentType !== 'customer' && workItemData.fulfillmentType !== 'internal') {
      return res.status(400).json({
        success: false,
        message: 'Phải chọn loại hàng: khách ngoài hoặc nội bộ',
      });
    }

    if (workItemData.mainEmployeeId) {
      const label = await workItemModel.getMainWorkerLabel(workItemData.mainEmployeeId);
      if (!label) {
        return res.status(400).json({
          success: false,
          message: 'Người làm chính không tồn tại',
        });
      }
    }

    const current = await workItemModel.getWorkItemById(id);
    if (!current) {
      return res.status(404).json({
        success: false,
        message: 'Work item not found',
      });
    }

    if (workItemData.fulfillmentType === 'customer' && workItemData.customerId) {
      const customer = await steelCustomerModel.getById(workItemData.customerId);
      const keepingCurrent = current.customerId === workItemData.customerId;
      if (!customer || (!customer.isActive && !keepingCurrent)) {
        return res.status(400).json({
          success: false,
          message: 'Khách không tồn tại hoặc đã ngưng dùng',
        });
      }
    }

    if (current.fulfillmentType && current.fulfillmentType !== workItemData.fulfillmentType) {
      const hasShipment = await shipmentModel.hasActiveShipment(id);
      if (hasShipment) {
        return res.status(400).json({
          success: false,
          message: 'Sản phẩm đã có phiếu xuất, không đổi được loại khách ngoài hoặc nội bộ',
        });
      }
    }

    const workItem = await workItemModel.updateWorkItem(id, workItemData);

    if (!workItem) {
      return res.status(404).json({
        success: false,
        message: 'Work item not found',
      });
    }

    return res.json({
      success: true,
      data: workItem,
      message: 'Work item updated successfully',
    });
  } catch (error: any) {
    console.error('Error updating work item:', error);
    const statusCode = error.message?.includes('không được nhỏ hơn số lượng tăng ca đã làm') ? 400 : 500;
    return res.status(statusCode).json({
      success: false,
      message: statusCode === 400 ? error.message : 'Failed to update work item',
      error: error.message,
    });
  }
};

export const deleteWorkItem = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const shipmentModel = (await import('../models/shipment.model')).default;
    if (await shipmentModel.workItemHasShippingHistory(id)) {
      return res.status(400).json({
        success: false,
        message: 'Sản phẩm đã có phiếu xuất hoặc phiếu nhập đại lý nên không xóa được',
      });
    }
    await deleteMediaForWorkItem(id);
    const deleted = await workItemModel.deleteWorkItem(id);

    if (!deleted) {
      return res.status(404).json({
        success: false,
        message: 'Work item not found',
      });
    }

    return res.json({
      success: true,
      message: 'Work item deleted successfully',
    });
  } catch (error: any) {
    console.error('Error deleting work item:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to delete work item',
      error: error.message,
    });
  }
};

