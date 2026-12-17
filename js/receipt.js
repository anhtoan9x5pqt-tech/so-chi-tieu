// js/receipt.js — Receipt Photo Compression, Gemini Vision Interactions API Client & 3-Mode Transaction Builder

import { parseAmountInput, todayISO, uid } from './utils.js';

export const API_KEY_STORAGE = 'so_chi_tieu_gemini_key_v1';
export const MODEL_STORAGE = 'so_chi_tieu_gemini_model_v1';
export const DEFAULT_GEMINI_MODEL = 'gemini-4-hydrogen';
export const SUPPORTED_GEMINI_MODELS = [
  { id: 'gemini-4-hydrogen', label: 'Gemini 4 Hydrogen (Chính xác nhất)' },
  { id: 'gemini-3.5-flash-lite', label: 'Gemini 3.5 Flash-Lite (Siêu nhanh, ít quá tải)' },
  { id: 'gemini-4-argon', label: 'Gemini 4 Argon (Dự phòng thông minh)' },
];

export function getFallbackModelChain(primaryModel = DEFAULT_GEMINI_MODEL) {
  const ordered = [primaryModel, 'gemini-3.5-flash-lite', 'gemini-4-hydrogen', 'gemini-4-argon'];
  return Array.from(new Set(ordered.filter((m) => SUPPORTED_GEMINI_MODELS.some((x) => x.id === m))));
}

export function getSavedApiKey(storage = window.localStorage) {
  try {
    return (storage.getItem(API_KEY_STORAGE) || '').trim();
  } catch {
    return '';
  }
}

export function saveApiKey(key, storage = window.localStorage) {
  const clean = String(key || '').trim();
  if (!clean) {
    storage.removeItem(API_KEY_STORAGE);
  } else {
    storage.setItem(API_KEY_STORAGE, clean);
  }
}

export function getSavedModel(storage = window.localStorage) {
  try {
    const m = storage.getItem(MODEL_STORAGE);
    if (SUPPORTED_GEMINI_MODELS.some((x) => x.id === m)) return m;
  } catch {}
  return DEFAULT_GEMINI_MODEL;
}

export function saveModel(modelId, storage = window.localStorage) {
  if (SUPPORTED_GEMINI_MODELS.some((x) => x.id === modelId)) {
    storage.setItem(MODEL_STORAGE, modelId);
  }
}

/**
 * Compress a phone camera photo / screenshot to crisp JPEG base64 (max 1400px longest side)
 * so uploads stay fast (~150-350 KB) while keeping small Vietnamese thermal receipt text legible.
 */
export function compressReceiptImage(file, maxDim = 1400, quality = 0.85) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Không thể đọc tệp ảnh đã chọn.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Định dạng ảnh không được trình duyệt hỗ trợ.'));
      img.onload = () => {
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          const ratio = Math.min(maxDim / width, maxDim / height);
          width = Math.round(width * ratio);
          height = Math.round(height * ratio);
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        const dataUrl = canvas.toDataURL('image/jpeg', quality);
        const base64 = dataUrl.split(',')[1];
        resolve({ base64, mimeType: 'image/jpeg', previewUrl: dataUrl, width, height });
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

/**
 * Extract output text from a Gemini Interactions API response (supports 2026-05-20 `steps` schema).
 */
export function extractInteractionText(responseJson) {
  if (!responseJson || typeof responseJson !== 'object') return '';
  if (Array.isArray(responseJson.steps)) {
    const texts = [];
    for (const step of responseJson.steps) {
      if (step && step.type === 'model_output' && Array.isArray(step.content)) {
        for (const part of step.content) {
          if (part && part.type === 'text' && typeof part.text === 'string') {
            texts.push(part.text);
          }
        }
      }
    }
    if (texts.length > 0) return texts.join('');
  }
  if (Array.isArray(responseJson.outputs)) {
    const texts = responseJson.outputs
      .filter((o) => o && o.type === 'text' && typeof o.text === 'string')
      .map((o) => o.text);
    if (texts.length > 0) return texts.join('');
  }
  return '';
}

/**
 * Validate and normalize parsed receipt JSON into editable UI scan state.
 */
export function normalizeReceiptResult(rawObj, categories, fallbackDate = todayISO()) {
  const validExpIds = new Set(categories.filter((c) => !c.isSystem && c.type === 'expense').map((c) => c.id));
  const validIncIds = new Set(categories.filter((c) => !c.isSystem && c.type === 'income').map((c) => c.id));

  const txType = rawObj?.transaction_type === 'income' ? 'income' : 'expense';
  const validSet = txType === 'income' ? validIncIds : validExpIds;
  const fallbackCat = txType === 'income' ? 'cat_inc_other' : 'cat_exp_other';

  const rawDate = String(rawObj?.date || '').trim();
  const date = /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : fallbackDate;
  const merchant = String(rawObj?.merchant || '').trim();
  const printedTotal = Math.max(0, Math.round(Number(rawObj?.total_amount) || 0));

  const rawItems = Array.isArray(rawObj?.items) ? rawObj.items : [];
  const items = rawItems
    .map((it) => {
      const amt = Math.max(0, Math.round(Number(it?.amount) || parseAmountInput(it?.amount)));
      const name = String(it?.name || '').trim();
      const catId = validSet.has(it?.category_id) ? it.category_id : fallbackCat;
      return {
        id: uid('ritem'),
        checked: true,
        name: name || merchant || 'Mục hóa đơn',
        quantity: Math.max(1, Number(it?.quantity) || 1),
        amount: amt,
        categoryId: catId,
      };
    })
    .filter((it) => it.amount > 0);

  // If the receipt only had a grand total (e.g., bank transfer slip) and empty items array
  if (items.length === 0 && printedTotal > 0) {
    items.push({
      id: uid('ritem'),
      checked: true,
      name: merchant || 'Hóa đơn',
      quantity: 1,
      amount: printedTotal,
      categoryId: fallbackCat,
    });
  }

  return {
    merchant,
    date,
    transactionType: txType,
    printedTotal: printedTotal || items.reduce((s, i) => s + i.amount, 0),
    items,
  };
}

/**
 * Call Gemini Vision via Interactions REST API (v1/interactions, Api-Revision: 2026-05-20)
 * with Structured JSON Output to extract Vietnamese receipt items & categories.
 */
export async function scanReceiptWithGemini({
  apiKey,
  model = DEFAULT_GEMINI_MODEL,
  base64,
  mimeType = 'image/jpeg',
  categories,
  fallbackDate = todayISO(),
  fetchImpl = window.fetch.bind(window),
  onStatus = null,
}) {
  if (!apiKey || !apiKey.trim()) {
    throw new Error('Bạn chưa nhập Gemini API Key. Hãy dán API Key miễn phí trước khi quét.');
  }

  const expCats = categories.filter((c) => !c.isSystem && c.type === 'expense');
  const incCats = categories.filter((c) => !c.isSystem && c.type === 'income');
  const catGuide = [
    'Danh mục CHI TIÊU (expense):',
    ...expCats.map((c) => `- ${c.id}: ${c.name}`),
    'Danh mục THU NHẬP (income):',
    ...incCats.map((c) => `- ${c.id}: ${c.name}`),
  ].join('\n');

  const prompt = [
    'Bạn là chuyên gia đọc hóa đơn, biên lai siêu thị, bill quán ăn và ảnh chuyển khoản Việt Nam.',
    'Hãy trích xuất CHÍNH XÁC thông tin từ ảnh hóa đơn này sang JSON theo schema đã định:',
    '1. merchant: Tên cửa hàng / quán ăn / siêu thị / người nhận (ngắn gọn, rõ ràng).',
    `2. date: Ngày trên hóa đơn dạng YYYY-MM-DD. Nếu không thấy hoặc mờ, dùng "${fallbackDate}".`,
    '3. transaction_type: "expense" (chi tiêu / mua hàng / chuyển tiền đi) hoặc "income" (nhận tiền / hoàn tiền).',
    '4. total_amount: Tổng số tiền thực thanh toán cuối cùng bằng số nguyên VND (ví dụ 50.000đ -> 50000, không viết 50).',
    '5. items: Danh sách từng món hàng / hạng mục trên hóa đơn. Với mỗi mục:',
    '   - name: Tên món gọn gàng bằng tiếng Việt có dấu (viết hoa chữ đầu).',
    '   - quantity: Số lượng (mặc định 1).',
    '   - amount: Thành tiền cuối cùng của dòng đó (số nguyên VND, đã nhân số lượng và trừ giảm giá dòng nếu có).',
    '   - category_id: Chọn CHÍNH XÁC 1 mã category_id phù hợp nhất từ danh sách sau:',
    catGuide,
    'Lưu ý quan trọng:',
    '- Nếu là hóa đơn siêu thị có nhiều nhóm hàng (đồ ăn, đồ gia dụng, thuốc...), phân loại đúng từng món vào danh mục riêng của món đó.',
    '- Nếu hóa đơn có thêm VAT / phí giao hàng / phí dịch vụ tính riêng ở cuối bill, thêm 1 mục riêng để tổng các mục khớp với total_amount.',
    '- Nếu hóa đơn có giảm giá chung toàn bill (voucher/chiết khấu), phân bổ hoặc trừ vào mục phù hợp để tổng các mục khớp sát với total_amount (không trả số tiền âm).',
    '- Nếu là ảnh chụp chuyển khoản ngân hàng / MoMo không liệt kê món, tạo 1 mục duy nhất với nội dung chuyển khoản và total_amount.',
  ].join('\n');

  const modelChain = getFallbackModelChain(model);
  let lastError = null;
  let usedModel = modelChain[0];

  for (let i = 0; i < modelChain.length; i++) {
    const candidateModel = modelChain[i];
    usedModel = candidateModel;
    if (i > 0 && typeof onStatus === 'function') {
      onStatus(`${modelChain[i - 1]} đang bận, tự động chuyển sang ${candidateModel}...`);
    }

    const body = {
      model: candidateModel,
      store: false,
      generation_config: {
        thinking_level: 'low',
      },
      input: [
        { type: 'text', text: prompt },
        { type: 'image', mime_type: mimeType, data: base64 },
      ],
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            merchant: { type: 'string' },
            date: { type: 'string' },
            transaction_type: { type: 'string', enum: ['expense', 'income'] },
            total_amount: { type: 'number' },
            items: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  name: { type: 'string' },
                  quantity: { type: 'number' },
                  amount: { type: 'number' },
                  category_id: { type: 'string' },
                },
                required: ['name', 'amount', 'category_id'],
              },
            },
          },
          required: ['merchant', 'date', 'total_amount', 'items'],
        },
      },
    };

    const resp = await fetchImpl('https://generativelanguage.googleapis.com/v1/interactions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey.trim(),
        'Api-Revision': '2026-05-20',
      },
      body: JSON.stringify(body),
    });

    if (!resp.ok) {
      let detail = '';
      try {
        const errJson = await resp.json();
        detail = errJson?.error?.message || '';
      } catch {}
      if (resp.status === 400 || resp.status === 401 || resp.status === 403) {
        throw new Error(`API Key không hợp lệ hoặc không có quyền truy cập (${resp.status}). ${detail}`);
      }
      // On temporary overload / rate limit (503, 429, 500, 504), automatically try the next model in chain
      if ([429, 500, 502, 503, 504].includes(resp.status)) {
        lastError = new Error(
          resp.status === 503
            ? `Máy chủ Gemini đang quá tải tạm thời (503). Bạn bấm "Thử quét lại" sau vài giây nhé.`
            : resp.status === 429
            ? 'Đã vượt hạn mức gọi miễn phí tạm thời (429). Vui lòng thử lại sau 1 phút.'
            : `Lỗi kết nối Gemini AI (${resp.status}). ${detail}`
        );
        continue;
      }
      throw new Error(`Lỗi kết nối Gemini AI (${resp.status}). ${detail}`);
    }

    const data = await resp.json();
    const rawText = extractInteractionText(data).trim();
    if (!rawText) {
      lastError = new Error('Gemini không trả về kết quả đọc hóa đơn. Vui lòng chụp rõ hơn và thử lại.');
      continue;
    }

    const cleaned = rawText.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
    let parsed;
    try {
      parsed = JSON.parse(cleaned);
    } catch {
      throw new Error('Không thể phân tích dữ liệu hóa đơn trả về. Vui lòng thử chụp lại rõ nét hơn.');
    }

    const result = normalizeReceiptResult(parsed, categories, fallbackDate);
    result.usedModel = usedModel;
    return result;
  }

  throw lastError || new Error('Không thể kết nối tới Gemini AI lúc này. Vui lòng thử lại sau vài giây.');
}

/**
 * Convert reviewed receipt items into ready-to-save transaction payloads
 * according to the user's chosen save mode:
 *  - 'split': 1 transaction per checked item
 *  - 'group_category': 1 transaction per category (combining item labels in note)
 *  - 'single': 1 combined transaction for the entire receipt
 */
export function buildTransactionsFromScan(scan, mode = 'group_category', opts = {}) {
  const checked = (scan.items || []).filter((i) => i.checked && i.amount > 0);
  if (checked.length === 0) return [];

  const type = scan.transactionType === 'income' ? 'income' : 'expense';
  const date = scan.date || todayISO();
  const merchant = (scan.merchant || '').trim();
  const eventId = opts.eventId || null;
  const eventOccurrenceKey = opts.eventOccurrenceKey || null;

  if (mode === 'split') {
    return checked.map((item) => {
      const qtyTxt = item.quantity > 1 ? ` (x${item.quantity})` : '';
      const prefix = merchant && !item.name.toLowerCase().includes(merchant.toLowerCase()) ? `${merchant} — ` : '';
      return {
        type,
        amount: Math.round(item.amount),
        categoryId: item.categoryId,
        date,
        note: `${prefix}${item.name}${qtyTxt}`.trim(),
        eventId,
        eventOccurrenceKey,
      };
    });
  }

  if (mode === 'group_category') {
    const groups = new Map();
    for (const item of checked) {
      const cur = groups.get(item.categoryId) || { categoryId: item.categoryId, amount: 0, names: [] };
      cur.amount += Math.round(item.amount);
      cur.names.push(item.quantity > 1 ? `${item.name} x${item.quantity}` : item.name);
      groups.set(item.categoryId, cur);
    }
    return Array.from(groups.values()).map((g) => {
      const itemsText = g.names.join(', ');
      const note = merchant ? `${merchant}: ${itemsText}` : itemsText;
      return {
        type,
        amount: g.amount,
        categoryId: g.categoryId,
        date,
        note,
        eventId,
        eventOccurrenceKey,
      };
    });
  }

  // 'single' — 1 combined transaction using the category with the highest spend (or explicit override)
  const totalsByCat = new Map();
  let totalAmount = 0;
  const names = [];
  for (const item of checked) {
    totalAmount += Math.round(item.amount);
    totalsByCat.set(item.categoryId, (totalsByCat.get(item.categoryId) || 0) + item.amount);
    names.push(item.quantity > 1 ? `${item.name} x${item.quantity}` : item.name);
  }
  let dominantCat = checked[0].categoryId;
  let maxAmt = -1;
  for (const [cid, amt] of totalsByCat.entries()) {
    if (amt > maxAmt) {
      maxAmt = amt;
      dominantCat = cid;
    }
  }
  const summaryNote = merchant
    ? `${merchant}${names.length > 1 || names[0] !== merchant ? `: ${names.join(', ')}` : ''}`
    : names.join(', ');

  return [
    {
      type,
      amount: totalAmount,
      categoryId: opts.singleCategoryId || dominantCat,
      date,
      note: summaryNote,
      eventId,
      eventOccurrenceKey,
    },
  ];
}
