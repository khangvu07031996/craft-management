import workItemModel from '../models/workItem.model';
import { CreateWorkItemDto, WorkItemResponse } from '../types/work.types';
import {
  mergeDraft,
  missingDraftFields,
  parseProductMessage,
  ProductDraft,
  SizeSpec,
  summarizeDraft,
  hasRecognizedProductFields,
  stripDiacritics,
  MULTI_SIZE_EXAMPLE,
  SINGLE_SIZE_EXAMPLE,
  SIZE_OVERRIDE_EXAMPLE,
} from './productChatParser';
import { ChatSpeaker, helpText } from './productChatVoice';

interface ChatSession {
  draft: ProductDraft;
  awaitingConfirm: boolean;
  awaitingRepeat: boolean;
  template?: ProductDraft;
  updatedAt: number;
}

const sessions = new Map<string, ChatSession>();
const SESSION_TTL_MS = 30 * 60 * 1000;
const REPEAT_EXAMPLE = 'Khay 2029 80';

const sessionKey = (channel: string, chatId: string) => `${channel}:${chatId}`;

const emptySession = (): ChatSession => ({
  draft: {},
  awaitingConfirm: false,
  awaitingRepeat: false,
  updatedAt: Date.now(),
});

const getSession = (key: string): ChatSession => {
  const existing = sessions.get(key);
  if (existing && Date.now() - existing.updatedAt < SESSION_TTL_MS) {
    return existing;
  }
  const created = emptySession();
  sessions.set(key, created);
  return created;
};

const saveSession = (key: string, session: ChatSession) => {
  session.updatedAt = Date.now();
  sessions.set(key, session);
};

const isConfirm = (text: string) => /^(ok|okay|dong y|đồng ý|tao|tạo|yes|ừ|u)$/i.test(text.trim());
const isCancel = (text: string) => /^(\/?huy|hủy|cancel|\/huy)$/i.test(text.trim());
const isHelp = (text: string) => /^(\/?help|\/start|huong dan|hướng dẫn)$/i.test(text.trim());
const isDeclineRepeat = (text: string) => /^(khong|không|thoi|thôi|dung|dừng|no|stop|khong can|không cần)$/i.test(text.trim());

const normalizeName = (value?: string): string =>
  stripDiacritics(value || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const nameTokens = (value?: string): string[] =>
  normalizeName(value)
    .split(' ')
    .filter(Boolean);

const namesAreSimilar = (incoming?: string, existing?: string): boolean => {
  const left = nameTokens(incoming);
  const right = nameTokens(existing);
  if (left.length === 0 || right.length === 0) return false;
  if (normalizeName(incoming).length < 4 || normalizeName(existing).length < 4) return false;
  const [shorter, longer] = left.length <= right.length ? [left, right] : [right, left];
  const longerSet = new Set(longer);
  return shorter.every((token) => longerSet.has(token));
};

const templateFromDraft = (draft: ProductDraft): ProductDraft => {
  const sizeSpecs = draft.sizeSpecs
    ? Object.fromEntries(
        Object.entries(draft.sizeSpecs).map(([size, spec]) => [
          size,
          {
            size,
            pricePerWeld: spec.pricePerWeld,
            weldsPerItem: spec.weldsPerItem,
          } satisfies SizeSpec,
        ])
      )
    : undefined;

  return {
    shape: draft.shape,
    sizes: draft.sizes,
    sizeSpecs,
    difficultyLevel: draft.difficultyLevel,
    pricePerWeld: draft.pricePerWeld,
    weldsPerItem: draft.weldsPerItem,
    overtimeRatioDivisor: draft.overtimeRatioDivisor,
    fulfillmentType: draft.fulfillmentType,
  };
};

const sharedPrice = (draft: ProductDraft): number | undefined => {
  const size = draft.sizes?.[0];
  return (size ? draft.sizeSpecs?.[size]?.pricePerWeld : undefined) ?? draft.pricePerWeld;
};

const sharedWelds = (draft: ProductDraft): number | undefined => {
  const size = draft.sizes?.[0];
  return (size ? draft.sizeSpecs?.[size]?.weldsPerItem : undefined) ?? draft.weldsPerItem;
};

const repeatPrompt = (template: ProductDraft): string => {
  const sizes = (template.sizes || []).join(' ') || '?';
  return [
    'Bác tạo tiếp cùng mẫu không ạ?',
    `Cùng cỡ ${sizes} · ${template.difficultyLevel || '?'} · ${template.fulfillmentType === 'internal' ? 'nội bộ' : 'khách ngoài'} · ${sharedPrice(template) ?? '?'}₫/mối · ${sharedWelds(template) ?? '?'} mối.`,
    `Bác gửi tên và số lượng, ví dụ: ${REPEAT_EXAMPLE}`,
    'Gõ không để dừng ạ.',
  ].join('\n');
};

const isNumberToken = (token: string): boolean => /^\d+(?:[.,]\d+)?$/.test(token);
const isModelNumber = (token: string): boolean => /^\d{4,}$/.test(token);

const looksLikeFullProduct = (text: string, parsed: ReturnType<typeof parseProductMessage>): boolean => {
  const incomingNumberCount = (text.match(/\d+(?:[.,]\d+)?/g) || []).length;
  const hasCoreSignal = Boolean(
    (parsed.draft.sizes && parsed.draft.sizes.length > 0) ||
      (parsed.draft.sizeSpecs && Object.keys(parsed.draft.sizeSpecs).length > 0) ||
      parsed.draft.shape ||
      parsed.draft.difficultyLevel ||
      parsed.draft.overtimeRatioDivisor ||
      parsed.draft.estimatedDeliveryDate ||
      parsed.draft.fulfillmentType
  );
  const numericOnly = /^(?:[\d.,]+|\s|sl|so luong|qty|gia|price|moi|han)+$/i.test(text);
  const hasModelName = /\b\d{4,}\b/.test(text) && /[A-Za-zÀ-ỹ]/.test(text);
  return Boolean(
    hasCoreSignal ||
      parsed.labeled ||
      (numericOnly && incomingNumberCount >= 3) ||
      (hasModelName && incomingNumberCount >= 4)
  );
};

const parseRepeatFollowUp = (text: string): ProductDraft => {
  const tokens = text.trim().split(/\s+/).filter(Boolean);
  const quantityIndexes = tokens
    .map((token, index) => ({ token, index }))
    .filter(({ token }) => isNumberToken(token) && !isModelNumber(token));
  const quantityToken = quantityIndexes.length > 0 ? quantityIndexes[quantityIndexes.length - 1] : undefined;
  const descriptionTokens = tokens.filter((_, index) => index !== quantityToken?.index);
  const draft: ProductDraft = {};
  if (descriptionTokens.length > 0) {
    draft.description = descriptionTokens.join(' ');
  }
  if (quantityToken) {
    draft.totalQuantity = Number(quantityToken.token.replace(',', '.'));
  }
  return draft;
};

const findSimilarProducts = async (draft: ProductDraft): Promise<WorkItemResponse[]> => {
  if (!draft.description || normalizeName(draft.description).length < 4) {
    return [];
  }

  const items = await workItemModel.getAllWorkItems();
  const seen = new Set<string>();
  const matches: WorkItemResponse[] = [];

  for (const item of items) {
    if (!namesAreSimilar(draft.description, item.description || item.name)) {
      continue;
    }
    const key = `${normalizeName(item.description || item.name)}|${item.shape || ''}`;
    if (seen.has(key)) continue;
    seen.add(key);
    matches.push(item);
    if (matches.length >= 5) break;
  }

  return matches;
};

const confirmReply = async (draft: ProductDraft): Promise<string> => {
  const similar = await findSimilarProducts(draft);
  const sizeHint =
    (draft.sizes || []).length > 1
      ? sizesHaveDifferentSpecs(draft)
        ? `Một số cỡ đang khác giá hoặc số mối. Bác gõ ok để cháu tạo, hủy để bỏ, hoặc sửa thêm ví dụ: ${SIZE_OVERRIDE_EXAMPLE}`
        : `Giá mối và số mối đang dùng chung cho các cỡ. Nếu một cỡ khác, bác gửi ví dụ: ${SIZE_OVERRIDE_EXAMPLE}. Gõ ok để cháu tạo, hủy để bỏ.`
      : 'Bác gõ ok để cháu tạo, hủy để bỏ, hoặc gửi lại để sửa.';

  const lines = ['Bác xác nhận tạo sản phẩm giúp cháu nhé?', summarizeDraft(draft)];

  if (similar.length > 0) {
    lines.push('', 'Cháu thấy đã có sản phẩm gần giống:');
    similar.forEach((item) => {
      lines.push(
        `• ${item.productCode || item.name} · ${item.description || item.name} · SL ${item.quantityMade || 0}/${item.totalQuantity}`
      );
    });
    lines.push('Bác gõ ok nếu vẫn muốn tạo, hủy để bỏ, hoặc gửi lại để sửa.');
    return lines.join('\n');
  }

  lines.push(sizeHint);
  return lines.join('\n');
};

const askForMissing = (draft: ProductDraft): string =>
  [
    'Cháu đã nhận một phần thông tin.',
    summarizeDraft(draft),
    `Còn thiếu: ${missingDraftFields(draft).join(', ')}`,
    `Bác gửi tiếp phần thiếu giúp cháu, ví dụ: ${missingFollowUpExample(draft)}`,
  ].join('\n');

const missingFollowUpExample = (draft: ProductDraft): string =>
  draft.fulfillmentType ? 'khó 12 100 43' : 'khó 12 100 43 nội bộ';

const sizesHaveDifferentSpecs = (draft: ProductDraft): boolean => {
  const sizes = draft.sizes || [];
  if (sizes.length < 2) return false;
  const prices = new Set(sizes.map((size) => draft.sizeSpecs?.[size]?.pricePerWeld ?? draft.pricePerWeld));
  const welds = new Set(sizes.map((size) => draft.sizeSpecs?.[size]?.weldsPerItem ?? draft.weldsPerItem));
  return prices.size > 1 || welds.size > 1;
};

const toCreateDto = (draft: ProductDraft): CreateWorkItemDto => {
  const sizes = draft.sizes || [];
  const sizeSpecs = sizes.map((size) => {
    const spec = draft.sizeSpecs?.[size];
    const totalQuantity = Number(spec?.totalQuantity ?? draft.totalQuantity);
    const maxOvertimeQuantity =
      spec?.maxOvertimeQuantity ??
      draft.maxOvertimeQuantity ??
      Math.floor(totalQuantity / (draft.overtimeRatioDivisor || 4));
    return {
      size,
      pricePerWeld: Number(spec?.pricePerWeld ?? draft.pricePerWeld),
      weldsPerItem: Number(spec?.weldsPerItem ?? draft.weldsPerItem),
      totalQuantity,
      maxOvertimeQuantity,
    };
  });
  const first = sizeSpecs[0];

  return {
    description: draft.description,
    shape: draft.shape,
    sizes,
    difficultyLevel: draft.difficultyLevel || 'dễ',
    pricePerWeld: Number(first?.pricePerWeld ?? draft.pricePerWeld),
    totalQuantity: Number(first?.totalQuantity ?? draft.totalQuantity),
    weldsPerItem: Number(first?.weldsPerItem ?? draft.weldsPerItem),
    estimatedDeliveryDate: draft.estimatedDeliveryDate,
    weight: draft.weight,
    maxOvertimeQuantity: first?.maxOvertimeQuantity,
    sizeSpecs,
    createdSource: 'cua',
    fulfillmentType: draft.fulfillmentType || 'customer',
  };
};

const formatCreated = (items: Array<{ productCode?: string; name: string; size?: string; pricePerWeld: number; weldsPerItem: number; totalQuantity: number; maxOvertimeQuantity: number }>) =>
  [
    `Cháu đã tạo ${items.length} sản phẩm:`,
    ...items.map((item) => `• ${item.productCode || item.name} · cỡ ${item.size || '?'} · ${item.pricePerWeld}₫/mối · ${item.weldsPerItem} mối · ${item.totalQuantity} SP · tăng ca ${item.maxOvertimeQuantity}`),
  ].join('\n');

export const handleProductChat = async (
  channel: string,
  chatId: string,
  rawText: string,
  speaker?: ChatSpeaker
): Promise<string> => {
  const text = rawText.trim();
  if (!text) {
    return 'Bác gửi nội dung giúp cháu nhé. Gõ /help để xem mẫu ạ.';
  }

  const key = sessionKey(channel, chatId);
  const session = getSession(key);

  if (isHelp(text)) {
    return helpText(speaker);
  }

  if (isCancel(text)) {
    sessions.delete(key);
    return 'Cháu đã hủy phiên nhập rồi. Bác gửi tin mới nếu muốn tạo sản phẩm ạ.';
  }

  if (session.awaitingRepeat && isDeclineRepeat(text)) {
    sessions.delete(key);
    return 'Dạ, cháu dừng ở đây. Bác gửi tin mới nếu muốn tạo sản phẩm ạ.';
  }

  if (isConfirm(text)) {
    if (session.awaitingRepeat && !session.awaitingConfirm) {
      return `Bác gửi tên và số lượng để cháu tạo tiếp giúp nhé, ví dụ: ${REPEAT_EXAMPLE}`;
    }
    if (!session.awaitingConfirm) {
      return `Chưa có sản phẩm chờ xác nhận. Bác gửi thông tin sản phẩm trước, ví dụ:\n${SINGLE_SIZE_EXAMPLE}\nNhiều cỡ: ${MULTI_SIZE_EXAMPLE}`;
    }
    const missing = missingDraftFields(session.draft);
    if (missing.length > 0) {
      session.awaitingConfirm = false;
      saveSession(key, session);
      return `Cháu chưa tạo được. Còn thiếu: ${missing.join(', ')}`;
    }

    const createdDraft = session.draft;
    const created = await workItemModel.createWorkItem(toCreateDto(createdDraft));
    session.template = templateFromDraft(createdDraft);
    session.draft = {};
    session.awaitingConfirm = false;
    session.awaitingRepeat = true;
    saveSession(key, session);
    return [formatCreated(created), '', repeatPrompt(session.template)].join('\n');
  }

  const parsed = parseProductMessage(text);
  const sessionHasDraft = hasRecognizedProductFields(session.draft);
  const incomingNumberCount = (text.match(/\d+(?:[.,]\d+)?/g) || []).length;
  const hasCoreSignal = Boolean(
    (parsed.draft.sizes && parsed.draft.sizes.length > 0) ||
      (parsed.draft.sizeSpecs && Object.keys(parsed.draft.sizeSpecs).length > 0) ||
      parsed.draft.shape ||
      parsed.draft.difficultyLevel ||
      parsed.draft.overtimeRatioDivisor ||
      parsed.draft.estimatedDeliveryDate ||
      parsed.draft.fulfillmentType
  );
  const canUseNumericFollowUp = sessionHasDraft && incomingNumberCount > 0;
  const numericOnly = /^(?:[\d.,]+|\s|sl|so luong|qty|gia|price|moi|han)+$/i.test(text);
  const hasModelName = /\b\d{4,}\b/.test(text) && /[A-Za-zÀ-ỹ]/.test(text);
  const incomingRecognized =
    hasCoreSignal ||
    Boolean(parsed.labeled) ||
    (numericOnly && incomingNumberCount >= 3) ||
    (hasModelName && (incomingNumberCount === 1 || incomingNumberCount >= 4));
  const repeatFollowUp = session.awaitingRepeat && session.template ? parseRepeatFollowUp(text) : {};
  const canUseRepeatFollowUp = Boolean(
    session.awaitingRepeat &&
      session.template &&
      ((repeatFollowUp.totalQuantity !== undefined && repeatFollowUp.totalQuantity > 0) ||
        (hasModelName && repeatFollowUp.description))
  );

  if (/^(?:\/?giong|clone)\b/i.test(text) || (!parsed.lookupCode && !incomingRecognized && !canUseNumericFollowUp && !canUseRepeatFollowUp)) {
    return [
      'Cháu chưa hiểu tin này.',
      session.awaitingRepeat && session.template
        ? repeatPrompt(session.template)
        : [
            'Bác gửi theo mẫu giúp cháu, ví dụ:',
            SINGLE_SIZE_EXAMPLE,
            `Nhiều cỡ: ${MULTI_SIZE_EXAMPLE}`,
            `Nếu một cỡ khác: ${SIZE_OVERRIDE_EXAMPLE}`,
            sessionHasDraft ? `Phiên hiện tại vẫn giữ. Còn thiếu: ${missingDraftFields(session.draft).join(', ') || 'không'}` : 'Gõ /help để cháu giải thích từng tham số ạ.',
          ].join('\n'),
    ].join('\n');
  }

  if (parsed.lookupCode) {
    const item = await workItemModel.getWorkItemByProductCode(parsed.lookupCode);
    if (!item) {
      return `Cháu không tìm thấy sản phẩm ${parsed.lookupCode}`;
    }
    return [
      `${item.productCode} · ${item.name}`,
      `${item.difficultyLevel} · ${item.pricePerWeld}₫/mối · ${item.weldsPerItem} mối`,
      `SL ${item.quantityMade || 0}/${item.totalQuantity} · tăng ca ${item.overtimeQuantityMade || 0}/${item.maxOvertimeQuantity}`,
      `Loại hàng: ${item.fulfillmentType === 'internal' ? 'Nội bộ' : item.fulfillmentType === 'customer' ? 'Khách ngoài' : 'Chưa phân loại'}`,
      `Trạng thái: ${item.status}`,
    ].join('\n');
  }

  if (session.awaitingRepeat && session.template) {
    if (looksLikeFullProduct(text, parsed)) {
      session.awaitingRepeat = false;
      session.template = undefined;
      session.draft = parsed.draft;
    } else {
      const followUp = parseRepeatFollowUp(text);
      const hasName = Boolean(followUp.description);
      const hasQuantity = followUp.totalQuantity !== undefined && followUp.totalQuantity > 0;
      if (!hasName && !hasQuantity) {
        return [
          'Cháu chưa hiểu tin này.',
          repeatPrompt(session.template),
        ].join('\n');
      }
      session.draft = mergeDraft(session.template, {
        ...session.draft,
        ...followUp,
      });
      session.awaitingRepeat = missingDraftFields(session.draft).length > 0;
    }
  } else {
    session.draft = mergeDraft(session.draft, parsed.draft);
  }

  const missing = missingDraftFields(session.draft);

  if (missing.length > 0) {
    session.awaitingConfirm = false;
    saveSession(key, session);
    if (session.awaitingRepeat && session.template) {
      return [
        'Cháu đã nhận một phần thông tin.',
        summarizeDraft(session.draft),
        `Còn thiếu: ${missing.join(', ')}`,
        `Bác gửi tiếp giúp cháu, ví dụ: ${REPEAT_EXAMPLE}`,
      ].join('\n');
    }
    return askForMissing(session.draft);
  }

  session.awaitingConfirm = true;
  session.awaitingRepeat = false;
  saveSession(key, session);
  return confirmReply(session.draft);
};
