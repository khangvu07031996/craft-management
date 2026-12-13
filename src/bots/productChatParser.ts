export interface SizeSpec {
  size: string;
  pricePerWeld?: number;
  weldsPerItem?: number;
  totalQuantity?: number;
  maxOvertimeQuantity?: number;
}

export interface ProductDraft {
  description?: string;
  shape?: string;
  sizes?: string[];
  sizeSpecs?: Record<string, SizeSpec>;
  difficultyLevel?: string;
  pricePerWeld?: number;
  totalQuantity?: number;
  weldsPerItem?: number;
  estimatedDeliveryDate?: string;
  weight?: number;
  maxOvertimeQuantity?: number;
  overtimeRatioDivisor?: number;
  fulfillmentType?: 'customer' | 'internal';
}

export interface ParsedProductMessage {
  draft: ProductDraft;
  lookupCode?: string;
  labeled?: boolean;
  missing: string[];
}

const SHAPE_MAP: Record<string, string> = {
  tron: 'Tròn',
  vuong: 'Vuông',
  'chu nhat': 'Chữ nhật',
  chunhat: 'Chữ nhật',
  khac: 'Khác',
};

const DIFFICULTY_MAP: Record<string, string> = {
  de: 'dễ',
  'trung binh': 'trung bình',
  tb: 'trung bình',
  kho: 'khó',
};

const STOP_WORDS = new Set([
  'them', 'sp', 'san', 'pham', 'tao', 'cho', 'voi', 'va', 'cai', 'hang',
  'size', 'co', 'sl', 'gia', 'moi', 'han', 'khoang', 'ngay', 'xuat',
  'tang', 'ca', 'ty', 'le', 'mac', 'dinh', 'can', 'nang', 'ok',
]);

const SIZE_ORDER = ['A', 'B', 'C', 'D', 'E', 'F'];

export const SIZE_OVERRIDE_EXAMPLE = 'A 15 80';
export const MULTI_SIZE_EXAMPLE = 'Quây cây 2028 vuông A D khó 12 100 43 nội bộ';
export const SINGLE_SIZE_EXAMPLE = 'Quây cây 2028 vuông A khó 12 100 43 khách ngoài';

export const stripDiacritics = (value: string): string =>
  value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D');

const normalize = (value: string): string =>
  stripDiacritics(value)
    .toLowerCase()
    .replace(/[_|;]+/g, ' ')
    .replace(/,(?!\d)/g, ' ')
    .replace(/(?<!\d),/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const uniqueSizes = (sizes: string[]): string[] =>
  Array.from(new Set(sizes.map((size) => size.toUpperCase())))
    .filter((size) => /^[A-F]$/.test(size))
    .sort((a, b) => SIZE_ORDER.indexOf(a) - SIZE_ORDER.indexOf(b));

const parseNumber = (value: string): number | undefined => {
  const parsed = Number(value.replace(',', '.'));
  return Number.isFinite(parsed) ? parsed : undefined;
};

const sizeSpecOf = (draft: ProductDraft, size: string): SizeSpec | undefined =>
  draft.sizeSpecs?.[size.toUpperCase()];

const resolvedPrice = (draft: ProductDraft, size?: string): number | undefined =>
  (size ? sizeSpecOf(draft, size)?.pricePerWeld : undefined) ?? draft.pricePerWeld;

const resolvedWelds = (draft: ProductDraft, size?: string): number | undefined =>
  (size ? sizeSpecOf(draft, size)?.weldsPerItem : undefined) ?? draft.weldsPerItem;

export const missingDraftFields = (draft: ProductDraft): string[] => {
  const missing: string[] = [];
  const sizes = draft.sizes || [];
  if (sizes.length === 0) missing.push('cỡ (A-F)');
  if (!draft.difficultyLevel) missing.push('độ khó (dễ / trung bình / khó)');

  const sizesToCheck = sizes.length > 0 ? sizes : [undefined];
  if (sizesToCheck.some((size) => {
    const price = resolvedPrice(draft, size);
    return price === undefined || price < 0;
  })) {
    missing.push('giá mối');
  }
  if (sizesToCheck.some((size) => {
    const welds = resolvedWelds(draft, size);
    return welds === undefined || welds <= 0;
  })) {
    missing.push('số mối/SP');
  }

  const hasQuantity =
    (draft.totalQuantity !== undefined && draft.totalQuantity > 0) ||
    (sizes.length > 0 && sizes.every((size) => {
      const quantity = sizeSpecOf(draft, size)?.totalQuantity;
      return quantity !== undefined && quantity > 0;
    }));
  if (!hasQuantity) missing.push('số lượng');
  if (draft.fulfillmentType !== 'customer' && draft.fulfillmentType !== 'internal') {
    missing.push('loại hàng (khách ngoài / nội bộ)');
  }
  return missing;
};

export const hasRecognizedProductFields = (draft: ProductDraft): boolean =>
  Boolean(
    (draft.sizes && draft.sizes.length > 0) ||
      (draft.sizeSpecs && Object.keys(draft.sizeSpecs).length > 0) ||
      draft.shape ||
      draft.difficultyLevel ||
      draft.pricePerWeld !== undefined ||
      draft.totalQuantity !== undefined ||
      draft.weldsPerItem !== undefined ||
      draft.maxOvertimeQuantity !== undefined ||
      draft.overtimeRatioDivisor !== undefined ||
      draft.estimatedDeliveryDate ||
      draft.weight !== undefined ||
      Boolean(draft.fulfillmentType)
  );

const originalTokens = (value: string): string[] => value.trim().split(/\s+/).filter(Boolean);

const DIFFICULTY_TOKENS: Record<string, string> = {
  dễ: 'dễ',
  de: 'dễ',
  khó: 'khó',
  kho: 'khó',
  tb: 'trung bình',
};

const SHAPE_TOKENS: Record<string, string> = {
  tròn: 'Tròn',
  tron: 'Tròn',
  vuông: 'Vuông',
  vuong: 'Vuông',
  khác: 'Khác',
  khac: 'Khác',
};

const mergeSizeSpecs = (
  base?: Record<string, SizeSpec>,
  incoming?: Record<string, SizeSpec>
): Record<string, SizeSpec> | undefined => {
  if (!base && !incoming) return undefined;
  const merged: Record<string, SizeSpec> = { ...(base || {}) };
  Object.entries(incoming || {}).forEach(([size, spec]) => {
    merged[size] = {
      ...(merged[size] || { size }),
      ...Object.fromEntries(Object.entries(spec).filter(([, value]) => value !== undefined && value !== '')),
      size,
    };
  });
  return merged;
};

export const mergeDraft = (base: ProductDraft, incoming: ProductDraft): ProductDraft => {
  const next: ProductDraft = {
    ...base,
    ...Object.fromEntries(Object.entries(incoming).filter(([, value]) => value !== undefined && value !== '')),
    sizes: uniqueSizes([...(base.sizes || []), ...(incoming.sizes || [])]),
    sizeSpecs: mergeSizeSpecs(base.sizeSpecs, incoming.sizeSpecs),
  };

  const sizes = next.sizes || Object.keys(next.sizeSpecs || {});
  if (sizes.length > 0) {
    next.sizes = uniqueSizes(sizes);
  }

  if ((next.sizes || []).length === 1) {
    const size = (next.sizes || [])[0];
    const spec = next.sizeSpecs?.[size];
    if (spec?.pricePerWeld !== undefined) next.pricePerWeld = spec.pricePerWeld;
    if (spec?.weldsPerItem !== undefined) next.weldsPerItem = spec.weldsPerItem;
    if (spec?.totalQuantity !== undefined) next.totalQuantity = spec.totalQuantity;
  }

  return next;
};

const isSizeToken = (token: string): boolean => /^[A-Fa-f]$/.test(token);
const isNumberToken = (token: string): boolean => /^\d+(?:[.,]\d+)?$/.test(token);

const extractSizeSpecs = (tokens: string[]): { specs: Record<string, SizeSpec>; consumed: Set<string> } => {
  const specs: Record<string, SizeSpec> = {};
  const consumed = new Set<string>();

  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index];
    if (!isSizeToken(token)) continue;

    const size = token.toUpperCase();
    const next = tokens[index + 1];
    const labeledPrice = next && /^(gia|giá|price)$/i.test(normalize(next)) ? tokens[index + 2] : undefined;
    const labeledWeldsIndex = labeledPrice
      ? tokens.findIndex((candidate, candidateIndex) => candidateIndex > index + 2 && /^(moi|mối)$/i.test(normalize(candidate)))
      : -1;
    const labeledWelds = labeledWeldsIndex >= 0 ? tokens[labeledWeldsIndex + 1] : undefined;

    if (labeledPrice && isNumberToken(labeledPrice) && labeledWelds && isNumberToken(labeledWelds)) {
      specs[size] = {
        size,
        pricePerWeld: parseNumber(labeledPrice),
        weldsPerItem: parseNumber(labeledWelds),
      };
      consumed.add(labeledPrice);
      consumed.add(labeledWelds);
      continue;
    }

    const numbers: string[] = [];
    let cursor = index + 1;
    while (cursor < tokens.length && isNumberToken(tokens[cursor]) && numbers.length < 3) {
      numbers.push(tokens[cursor]);
      cursor += 1;
    }

    if (numbers.length >= 2) {
      const spec: SizeSpec = { size, pricePerWeld: parseNumber(numbers[0]) };
      if (numbers.length === 2) {
        spec.weldsPerItem = parseNumber(numbers[1]);
      } else {
        spec.totalQuantity = parseNumber(numbers[1]);
        spec.weldsPerItem = parseNumber(numbers[2]);
      }
      specs[size] = spec;
      numbers.forEach((value) => consumed.add(value));
    }
  }

  return { specs, consumed };
};

export const parseProductMessage = (rawText: string): ParsedProductMessage => {
  const original = rawText.trim();
  const text = normalize(original);
  const draft: ProductDraft = {};

  const lookupMatch = text.match(/^(?:\/?sp|xem)\s+([0-9]{6}[a-f])/i);
  if (lookupMatch) {
    return { draft: {}, lookupCode: lookupMatch[1].toUpperCase(), missing: [] };
  }

  const ratioMatch = text.match(/\b1\s*\/\s*([234568])\b/);
  if (ratioMatch) {
    draft.overtimeRatioDivisor = parseInt(ratioMatch[1], 10);
  }

  const dateMatch = original.match(/\b(\d{4}-\d{2}-\d{2})\b/) || original.match(/\b(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})\b/);
  if (dateMatch) {
    if (dateMatch[1] && dateMatch[1].includes('-') && dateMatch[1].length === 10) {
      draft.estimatedDeliveryDate = dateMatch[1];
    } else if (dateMatch[3]) {
      const day = dateMatch[1].padStart(2, '0');
      const month = dateMatch[2].padStart(2, '0');
      draft.estimatedDeliveryDate = `${dateMatch[3]}-${month}-${day}`;
    }
  }

  const customerMatch = /\bkhach ngoai\b/.test(text);
  const internalMatch = /\bnoi bo\b/.test(text);
  if (customerMatch !== internalMatch) {
    draft.fulfillmentType = customerMatch ? 'customer' : 'internal';
  }

  const labeledQty = text.match(/(?:sl|so luong|qty)\s*[:=]?\s*(\d+(?:[.,]\d+)?)/);
  const labeledPrice = text.match(/(?:gia|price)\s*[:=]?\s*(\d+(?:[.,]\d+)?)/);
  const labeledWelds = text.match(/(?:moi(?:\s*han)?|welds?)\s*[:=]?\s*(\d+(?:[.,]\d+)?)/);
  const labeledOvertime = text.match(/(?:tang ca|tc)\s*[:=]?\s*(\d+(?:[.,]\d+)?)/);
  const labeledWeight = text.match(/(?:can nang|can|kg)\s*[:=]?\s*(\d+(?:[.,]\d+)?)/);

  if (labeledQty) draft.totalQuantity = parseNumber(labeledQty[1]);
  if (labeledOvertime) draft.maxOvertimeQuantity = parseNumber(labeledOvertime[1]);
  if (labeledWeight) draft.weight = parseNumber(labeledWeight[1]);
  const labeled = Boolean(labeledQty || labeledPrice || labeledWelds || labeledOvertime || labeledWeight);

  const tokens = originalTokens(original);
  const plainTokens = tokens.map((token) => normalize(token));

  if (/\bchu nhat\b/.test(text) || /\bchunhat\b/.test(text)) draft.shape = SHAPE_MAP['chu nhat'];
  else {
    const shapeToken = tokens.find((token) => SHAPE_TOKENS[token.toLowerCase()] || SHAPE_TOKENS[normalize(token)]);
    if (shapeToken) {
      draft.shape = SHAPE_TOKENS[shapeToken.toLowerCase()] || SHAPE_TOKENS[normalize(shapeToken)];
    }
  }

  if (/\btrung binh\b/.test(text) || plainTokens.includes('tb')) {
    draft.difficultyLevel = DIFFICULTY_MAP['trung binh'];
  } else {
    const difficultyToken = tokens.find((token) => DIFFICULTY_TOKENS[token.toLowerCase()]);
    if (difficultyToken) {
      draft.difficultyLevel = DIFFICULTY_TOKENS[difficultyToken.toLowerCase()];
    }
  }

  const sizeTokens = tokens
    .filter((token) => /^[A-Fa-f]$/.test(token))
    .map((token) => token.toUpperCase());
  tokens.forEach((token) => {
    if (/^[A-Fa-f](?:[\/,+][A-Fa-f])+$/.test(token)) {
      sizeTokens.push(...token.split(/[\/,+]/).map((size) => size.toUpperCase()));
    }
  });
  if (sizeTokens.length > 0) {
    draft.sizes = uniqueSizes(sizeTokens);
  }

  const { specs: sizeSpecs, consumed: sizeSpecNumbers } = extractSizeSpecs(tokens);
  if (Object.keys(sizeSpecs).length > 0) {
    draft.sizeSpecs = sizeSpecs;
    draft.sizes = uniqueSizes([...(draft.sizes || []), ...Object.keys(sizeSpecs)]);
  }

  const hasPerSizeSpecs = Object.keys(sizeSpecs).length > 0;
  if (!hasPerSizeSpecs) {
    if (labeledPrice) draft.pricePerWeld = parseNumber(labeledPrice[1]);
    if (labeledWelds) draft.weldsPerItem = parseNumber(labeledWelds[1]);
  }

  const consumedNumbers = new Set<string>(sizeSpecNumbers);
  [labeledQty, labeledOvertime, labeledWeight].forEach((match) => {
    if (match?.[1]) consumedNumbers.add(match[1]);
  });
  [labeledPrice, labeledWelds].forEach((match) => {
    if (match?.[1]) consumedNumbers.add(match[1]);
  });
  if (ratioMatch) {
    consumedNumbers.add('1');
    consumedNumbers.add(ratioMatch[1]);
  }
  if (dateMatch) {
    dateMatch.slice(1).forEach((part) => part && consumedNumbers.add(part));
  }

  const leftoverNumbers = Array.from(text.matchAll(/\b\d+(?:[.,]\d+)?\b/g))
    .map((match) => match[0])
    .filter((value) => !consumedNumbers.has(value) && !/^\d{6}$/.test(value));

  const difficultyIndex = Math.max(
    text.search(/\bkho\b/),
    text.search(/\bde\b/),
    text.search(/\btb\b/),
    text.search(/\btrung binh\b/)
  );
  const numbersAfter = (source: string) =>
    Array.from(source.matchAll(/\b\d+(?:[.,]\d+)?\b/g))
      .map((match) => match[0])
      .filter((value) => !consumedNumbers.has(value) && !/^\d{6}$/.test(value));
  const numbersAfterDifficulty = difficultyIndex >= 0 ? numbersAfter(text.slice(difficultyIndex)) : [];
  const sizeIndex = Math.max(
    ...Array.from(text.matchAll(/\b[a-f]\b/g)).map((match) => match.index ?? -1),
    -1
  );
  const numbersAfterSize = sizeIndex >= 0 ? numbersAfter(text.slice(sizeIndex)) : [];
  const modelNumberIndex = leftoverNumbers.findIndex((value) => /^\d{4,}(?:[.,]\d+)?$/.test(value));
  const numbersAfterModel =
    modelNumberIndex >= 0 ? leftoverNumbers.slice(modelNumberIndex + 1) : [];
  const numericOnly = tokens.every((token) =>
    isNumberToken(token) || /^(sl|so|luong|qty|gia|price|moi|han|welds?)$/i.test(normalize(token))
  );
  const structuredSource =
    numbersAfterDifficulty.length > 0
      ? numbersAfterDifficulty
      : numbersAfterSize.length > 0
        ? numbersAfterSize
        : numericOnly
          ? leftoverNumbers
          : numbersAfterModel.length >= 3
            ? numbersAfterModel
            : [];

  const usedStructuredNumbers = new Set<string>(sizeSpecNumbers);
  [labeledQty, labeledOvertime, labeledWeight].forEach((match) => {
    if (match?.[1]) usedStructuredNumbers.add(match[1]);
  });
  [labeledPrice, labeledWelds].forEach((match) => {
    if (match?.[1]) usedStructuredNumbers.add(match[1]);
  });

  const assignStructured = (numbers: string[]) => {
    if (hasPerSizeSpecs) {
      if (numbers.length >= 3) {
        const trailing =
          numbers.length >= 4 && !draft.overtimeRatioDivisor ? numbers.slice(-4) : numbers.slice(-3);
        if (draft.pricePerWeld === undefined) {
          draft.pricePerWeld = parseNumber(trailing[0]);
          usedStructuredNumbers.add(trailing[0]);
        }
        if (draft.totalQuantity === undefined) {
          draft.totalQuantity = parseNumber(trailing[1]);
          usedStructuredNumbers.add(trailing[1]);
        }
        if (draft.weldsPerItem === undefined) {
          draft.weldsPerItem = parseNumber(trailing[2]);
          usedStructuredNumbers.add(trailing[2]);
        }
        if (draft.maxOvertimeQuantity === undefined && trailing[3] !== undefined && !draft.overtimeRatioDivisor) {
          draft.maxOvertimeQuantity = parseNumber(trailing[3]);
          usedStructuredNumbers.add(trailing[3]);
        }
        return;
      }
      const qtySource =
        numbersAfterDifficulty.length > 0
          ? numbersAfterDifficulty
          : leftoverNumbers.length === 1
            ? leftoverNumbers
            : [];
      if (qtySource.length >= 1 && draft.totalQuantity === undefined) {
        draft.totalQuantity = parseNumber(qtySource[0]);
        usedStructuredNumbers.add(qtySource[0]);
      }
      return;
    }

    if (numbers.length >= 3) {
      const trailing =
        numbers.length >= 4 && !draft.overtimeRatioDivisor ? numbers.slice(-4) : numbers.slice(-3);
      if (draft.pricePerWeld === undefined) {
        draft.pricePerWeld = parseNumber(trailing[0]);
        usedStructuredNumbers.add(trailing[0]);
      }
      if (draft.totalQuantity === undefined) {
        draft.totalQuantity = parseNumber(trailing[1]);
        usedStructuredNumbers.add(trailing[1]);
      }
      if (draft.weldsPerItem === undefined) {
        draft.weldsPerItem = parseNumber(trailing[2]);
        usedStructuredNumbers.add(trailing[2]);
      }
      if (draft.maxOvertimeQuantity === undefined && trailing[3] !== undefined && !draft.overtimeRatioDivisor) {
        draft.maxOvertimeQuantity = parseNumber(trailing[3]);
        usedStructuredNumbers.add(trailing[3]);
      }
      return;
    }
    if (numbers.length === 1) {
      if (draft.pricePerWeld === undefined) {
        draft.pricePerWeld = parseNumber(numbers[0]);
      } else if (draft.totalQuantity === undefined) {
        draft.totalQuantity = parseNumber(numbers[0]);
      } else if (draft.weldsPerItem === undefined) {
        draft.weldsPerItem = parseNumber(numbers[0]);
      }
      usedStructuredNumbers.add(numbers[0]);
    } else if (numbers.length === 2) {
      if (draft.pricePerWeld === undefined && draft.weldsPerItem === undefined) {
        draft.pricePerWeld = parseNumber(numbers[0]);
        draft.weldsPerItem = parseNumber(numbers[1]);
      } else {
        if (draft.totalQuantity === undefined) draft.totalQuantity = parseNumber(numbers[0]);
        if (draft.weldsPerItem === undefined) draft.weldsPerItem = parseNumber(numbers[1]);
      }
      usedStructuredNumbers.add(numbers[0]);
      usedStructuredNumbers.add(numbers[1]);
    }
  };

  assignStructured(structuredSource);

  if (draft.totalQuantity !== undefined && draft.overtimeRatioDivisor && draft.maxOvertimeQuantity === undefined) {
    draft.maxOvertimeQuantity = Math.floor(draft.totalQuantity / draft.overtimeRatioDivisor);
  }

  const rawTokens = original.split(/\s+/).filter(Boolean);
  const skipFulfillment = new Set<number>();
  for (let index = 0; index < rawTokens.length - 1; index += 1) {
    const first = normalize(rawTokens[index]);
    const second = normalize(rawTokens[index + 1]);
    if ((first === 'khach' && second === 'ngoai') || (first === 'noi' && second === 'bo')) {
      skipFulfillment.add(index);
      skipFulfillment.add(index + 1);
    }
  }

  const descriptionTokens = rawTokens
    .filter((token, index) => {
      if (skipFulfillment.has(index)) return false;
      const plain = normalize(token);
      if (!plain) return false;
      if (STOP_WORDS.has(plain)) return false;
      if (/^[a-f]$/i.test(plain)) return false;
      if (/^\d+(?:[.,]\d+)?$/.test(plain)) return !usedStructuredNumbers.has(plain) && !consumedNumbers.has(plain);
      if (/^1\/[234568]$/.test(plain)) return false;
      if (SHAPE_MAP[plain] || DIFFICULTY_MAP[plain] || plain === 'chu' || plain === 'nhat' || plain === 'trung' || plain === 'binh') return false;
      if (/^\d{4}-\d{2}-\d{2}$/.test(token) || /^\d{1,2}[\/\-]\d{1,2}[\/\-]\d{4}$/.test(token)) return false;
      return true;
    });

  if (descriptionTokens.length > 0) {
    draft.description = descriptionTokens.join(' ');
  }

  return {
    draft,
    labeled: labeled || hasPerSizeSpecs,
    missing: missingDraftFields(draft),
  };
};

export const fulfillmentLabel = (value?: 'customer' | 'internal'): string =>
  value === 'internal' ? 'Nội bộ' : value === 'customer' ? 'Khách ngoài' : 'Chưa chọn loại';

export const summarizeDraft = (draft: ProductDraft): string => {
  const sizes = draft.sizes || [];
  const overtimeFor = (quantity?: number, maxOvertime?: number) => {
    if (maxOvertime !== undefined) return maxOvertime;
    if (quantity === undefined) return undefined;
    return Math.floor(quantity / (draft.overtimeRatioDivisor || 4));
  };

  if (sizes.length > 1) {
    const sharedQty = draft.totalQuantity;
    const lines = [
      draft.description || 'Không mô tả',
      [draft.shape || 'Không hình', draft.difficultyLevel || '?', fulfillmentLabel(draft.fulfillmentType)].join(' · '),
      ...sizes.map((size) => {
        const spec = sizeSpecOf(draft, size);
        const quantity = spec?.totalQuantity ?? sharedQty;
        const price = spec?.pricePerWeld ?? draft.pricePerWeld;
        const welds = spec?.weldsPerItem ?? draft.weldsPerItem;
        return `• Cỡ ${size}: ${price ?? '?'}₫/mối · ${welds ?? '?'} mối · ${quantity ?? '?'} SP · tăng ca ${overtimeFor(quantity, spec?.maxOvertimeQuantity ?? draft.maxOvertimeQuantity) ?? '?'}`;
      }),
    ];
    if (draft.estimatedDeliveryDate) lines.push(`Xuất ${draft.estimatedDeliveryDate}`);
    if (draft.weight !== undefined) lines.push(`Cân ${draft.weight} kg`);
    return lines.join('\n');
  }

  const size = sizes[0];
  const spec = size ? sizeSpecOf(draft, size) : undefined;
  const price = spec?.pricePerWeld ?? draft.pricePerWeld;
  const welds = spec?.weldsPerItem ?? draft.weldsPerItem;
  const quantity = spec?.totalQuantity ?? draft.totalQuantity;
  const overtime = overtimeFor(quantity, spec?.maxOvertimeQuantity ?? draft.maxOvertimeQuantity);

  return [
    draft.description || 'Không mô tả',
    draft.shape || 'Không hình',
    `Cỡ ${sizes.join('/') || '?'}`,
    draft.difficultyLevel || '?',
    fulfillmentLabel(draft.fulfillmentType),
    `${price ?? '?'}₫/mối`,
    `${quantity ?? '?'} SP`,
    `${welds ?? '?'} mối`,
    `Tăng ca ${overtime ?? '?'}`,
    draft.estimatedDeliveryDate ? `Xuất ${draft.estimatedDeliveryDate}` : null,
    draft.weight !== undefined ? `Cân ${draft.weight} kg` : null,
  ]
    .filter(Boolean)
    .join(' · ');
};
