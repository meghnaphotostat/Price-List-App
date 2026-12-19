import { jsPDF } from 'jspdf';
import { EstimateLine, SheetConfig } from '../types/pricelist';
import { convertToBnDigit, formatTaka } from './searchEngine';

export type PaperSize = 'mobile' | 'a4' | 'a5' | 'pos80';

const PAGE_W = 1240;
const PAGE_H = 1754;
const MARGIN_X = 56;
const CONTENT_W = PAGE_W - MARGIN_X * 2;
const FONT_FAMILY = "'Hind Siliguri', 'Noto Sans Bengali', system-ui, -apple-system, sans-serif";

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const clean = text.trim();
  if (!clean) return [];
  const words = clean.split(/\s+/);
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      if (ctx.measureText(word).width <= maxWidth) {
        current = word;
      } else {
        let slice = '';
        for (const ch of Array.from(word)) {
          if (ctx.measureText(slice + ch).width <= maxWidth) {
            slice += ch;
          } else {
            if (slice) lines.push(slice);
            slice = ch;
          }
        }
        current = slice;
      }
    }
  }
  if (current) lines.push(current);
  return lines;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function createBlankPageCanvas(): {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
} {
  const canvas = document.createElement('canvas');
  canvas.width = PAGE_W;
  canvas.height = PAGE_H;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('ক্যানভাস তৈরি করা যায়নি');
  }

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, PAGE_W, PAGE_H);

  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 2;
  ctx.strokeRect(32, 32, PAGE_W - 64, PAGE_H - 64);

  ctx.fillStyle = '#e11d48';
  ctx.fillRect(32, 32, PAGE_W - 64, 12);

  return { canvas, ctx };
}

function drawTableHeader(ctx: CanvasRenderingContext2D, y: number): number {
  const rowH = 54;
  ctx.fillStyle = '#f1f5f9';
  ctx.fillRect(MARGIN_X, y, CONTENT_W, rowH);

  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 2;
  ctx.strokeRect(MARGIN_X, y, CONTENT_W, rowH);

  ctx.fillStyle = '#1e293b';
  ctx.font = `700 21px ${FONT_FAMILY}`;
  ctx.textBaseline = 'middle';

  const midY = y + rowH / 2;
  ctx.textAlign = 'center';
  ctx.fillText('নং', MARGIN_X + 34, midY);

  ctx.textAlign = 'left';
  ctx.fillText('পণ্যের বিবরণ', MARGIN_X + 82, midY);

  ctx.textAlign = 'right';
  ctx.fillText('দর', MARGIN_X + 760, midY);

  ctx.textAlign = 'center';
  ctx.fillText('পরিমাণ', MARGIN_X + 880, midY);

  ctx.textAlign = 'right';
  ctx.fillText('মোট টাকা', MARGIN_X + CONTENT_W - 20, midY);

  return y + rowH;
}

function buildPos80ReceiptPdf(
  lines: EstimateLine[],
  config: SheetConfig,
  dateStr: string,
  timeStr: string,
  fileName: string
): { file: File; blob: Blob; fileName: string } {
  const POS_W = 560;
  const PAD_X = 28;
  const INNER_W = POS_W - PAD_X * 2;

  const shopName = config.shopName?.trim() || 'সুজন গার্মেন্টস';
  const shopOwner = config.shopOwner?.trim() || '';
  const shopAddress = config.shopAddress?.trim() || '';

  const netTotal = lines.reduce(
    (acc, line) => acc + Math.round(line.qty * line.unitPrice * 100) / 100,
    0
  );
  const totalPieces = lines.reduce(
    (acc, line) => acc + (line.unit === 'dozen' ? line.qty * 12 : line.qty),
    0
  );

  // Measure dynamic height cleanly using a temp canvas
  const measureCanvas = document.createElement('canvas');
  measureCanvas.width = POS_W;
  measureCanvas.height = 100;
  const mCtx = measureCanvas.getContext('2d');
  if (!mCtx) throw new Error('ক্যানভাস তৈরি করা যায়নি');

  let headerH = 88;
  if (shopOwner) headerH += 26;
  if (shopAddress) headerH += 24;
  headerH += 56; // date row + divider

  const itemLayouts = lines.map((line, idx) => {
    mCtx.font = `700 20px ${FONT_FAMILY}`;
    const desc = [
      `${convertToBnDigit(idx + 1)}. ${line.itemName}`,
      line.quality ? line.quality : '',
      line.size ? `সাইজ ${line.size}` : '',
    ]
      .filter(Boolean)
      .join(' · ');
    const titleLines = wrapTextLines(mCtx, desc, INNER_W);
    const blockH = titleLines.length * 26 + 34;
    return { line, titleLines, blockH };
  });

  const bodyH = itemLayouts.reduce((s, item) => s + item.blockH, 0);
  const footerH = 165;
  const totalH = Math.max(420, headerH + bodyH + footerH);

  const canvas = document.createElement('canvas');
  canvas.width = POS_W;
  canvas.height = totalH;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('ক্যানভাস তৈরি করা যায়নি');

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, POS_W, totalH);

  let y = 30;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';

  ctx.fillStyle = '#0f172a';
  ctx.font = `700 30px ${FONT_FAMILY}`;
  ctx.fillText(shopName, POS_W / 2, y);
  y += 40;

  if (shopOwner) {
    ctx.fillStyle = '#334155';
    ctx.font = `600 17px ${FONT_FAMILY}`;
    ctx.fillText(shopOwner, POS_W / 2, y);
    y += 24;
  }
  if (shopAddress) {
    ctx.fillStyle = '#475569';
    ctx.font = `500 16px ${FONT_FAMILY}`;
    ctx.fillText(shopAddress, POS_W / 2, y);
    y += 24;
  }

  y += 8;
  ctx.strokeStyle = '#334155';
  ctx.setLineDash([6, 4]);
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(PAD_X, y);
  ctx.lineTo(POS_W - PAD_X, y);
  ctx.stroke();
  ctx.setLineDash([]);
  y += 14;

  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#1e293b';
  ctx.font = `700 17px ${FONT_FAMILY}`;
  ctx.textAlign = 'left';
  ctx.fillText(`তারিখ: ${dateStr}`, PAD_X, y + 8);
  ctx.textAlign = 'right';
  ctx.fillText(timeStr, POS_W - PAD_X, y + 8);
  y += 28;

  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(PAD_X, y);
  ctx.lineTo(POS_W - PAD_X, y);
  ctx.stroke();
  y += 14;

  itemLayouts.forEach(({ line, titleLines, blockH }) => {
    let rowY = y;
    ctx.textBaseline = 'top';
    ctx.textAlign = 'left';
    ctx.fillStyle = '#0f172a';
    ctx.font = `700 20px ${FONT_FAMILY}`;
    for (const tl of titleLines) {
      ctx.fillText(tl, PAD_X, rowY);
      rowY += 26;
    }

    const unitLabel = line.unit === 'dozen' ? 'ডজন' : 'পিস';
    const lineTotal = Math.round(line.qty * line.unitPrice * 100) / 100;

    ctx.fillStyle = '#475569';
    ctx.font = `600 18px ${FONT_FAMILY}`;
    ctx.textAlign = 'left';
    ctx.fillText(
      `${convertToBnDigit(line.qty)} ${unitLabel} × ${formatTaka(line.unitPrice)}`,
      PAD_X + 16,
      rowY + 2
    );

    ctx.fillStyle = '#0f172a';
    ctx.font = `700 19px ${FONT_FAMILY}`;
    ctx.textAlign = 'right';
    ctx.fillText(formatTaka(lineTotal), POS_W - PAD_X, rowY + 1);

    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(PAD_X, y + blockH - 5);
    ctx.lineTo(POS_W - PAD_X, y + blockH - 5);
    ctx.stroke();

    y += blockH;
  });

  y += 10;
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(PAD_X, y);
  ctx.lineTo(POS_W - PAD_X, y);
  ctx.stroke();
  y += 18;

  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#334155';
  ctx.font = `600 18px ${FONT_FAMILY}`;
  ctx.textAlign = 'left';
  ctx.fillText(`মোট আইটেম: ${convertToBnDigit(lines.length)} টি`, PAD_X, y);
  ctx.textAlign = 'right';
  ctx.fillText(`${convertToBnDigit(Math.round(totalPieces))} পিস`, POS_W - PAD_X, y);
  y += 34;

  ctx.fillStyle = '#0f172a';
  ctx.font = `700 24px ${FONT_FAMILY}`;
  ctx.textAlign = 'left';
  ctx.fillText('সর্বমোট বিল:', PAD_X, y);
  ctx.textAlign = 'right';
  ctx.fillText(formatTaka(netTotal), POS_W - PAD_X, y);
  y += 42;

  ctx.fillStyle = '#64748b';
  ctx.font = `500 16px ${FONT_FAMILY}`;
  ctx.textAlign = 'center';
  ctx.fillText('ধন্যবাদ — আবার আসবেন', POS_W / 2, y);

  const heightMm = Math.max(100, Math.ceil((totalH / POS_W) * 80));
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: [80, heightMm],
    compress: true,
  });

  const imgData = canvas.toDataURL('image/jpeg', 0.94);
  doc.addImage(imgData, 'JPEG', 0, 0, 80, heightMm, undefined, 'FAST');

  const blob = doc.output('blob');
  const file = new File([blob], fileName, { type: 'application/pdf' });
  return { file, blob, fileName };
}

function buildMobileSharePdf(
  lines: EstimateLine[],
  config: SheetConfig,
  dateStr: string,
  timeStr: string,
  fileName: string
): { file: File; blob: Blob; fileName: string } {
  // 105mm wide mobile portrait memo (half A4 width, auto-fit height) — razor-sharp & readable on phones without zooming
  const W = 840;
  const PAD = 34;
  const INNER_W = W - PAD * 2;
  const accent =
    config.theme?.primary && /^#[0-9a-fA-F]{6}$/.test(config.theme.primary.trim())
      ? config.theme.primary.trim()
      : '#e11d48';

  const shopName = config.shopName?.trim() || 'সুজন গার্মেন্টস';
  const shopOwner = config.shopOwner?.trim() || '';
  const shopAddress = config.shopAddress?.trim() || '';

  const netTotal = lines.reduce(
    (acc, line) => acc + Math.round(line.qty * line.unitPrice * 100) / 100,
    0
  );
  const totalPieces = lines.reduce(
    (acc, line) => acc + (line.unit === 'dozen' ? line.qty * 12 : line.qty),
    0
  );

  const measureCanvas = document.createElement('canvas');
  measureCanvas.width = W;
  measureCanvas.height = 100;
  const mCtx = measureCanvas.getContext('2d');
  if (!mCtx) throw new Error('ক্যানভাস তৈরি করা যায়নি');

  let headerH = 98;
  if (shopOwner) headerH += 30;
  if (shopAddress) headerH += 28;
  headerH += 64;

  const itemLayouts = lines.map((line, idx) => {
    mCtx.font = `700 26px ${FONT_FAMILY}`;
    const titleLines = wrapTextLines(
      mCtx,
      `${convertToBnDigit(idx + 1)}. ${line.itemName}`,
      INNER_W - 210
    );
    const details = [line.quality ? line.quality : '', line.size ? `সাইজ ${line.size}` : '']
      .filter(Boolean)
      .join(' · ');
    const blockH = Math.max(82, titleLines.length * 34 + (details ? 28 : 0) + 28);
    return { line, titleLines, details, blockH };
  });

  const bodyH = itemLayouts.reduce((s, item) => s + item.blockH, 0);
  const footerH = 192;
  const totalH = Math.max(640, headerH + bodyH + footerH);

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = totalH;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('ক্যানভাস তৈরি করা যায়নি');

  // Crisp 2D card frame
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, W, totalH);
  ctx.fillStyle = '#ffffff';
  drawRoundedRect(ctx, 16, 16, W - 32, totalH - 32, 20);
  ctx.fill();
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Brand top bar
  ctx.fillStyle = accent;
  drawRoundedRect(ctx, 16, 16, W - 32, 18, 12);
  ctx.fill();
  ctx.fillRect(16, 24, W - 32, 10);

  let y = 56;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillStyle = accent;
  ctx.font = `700 40px ${FONT_FAMILY}`;
  ctx.fillText(shopName, W / 2, y);
  y += 50;

  if (shopOwner) {
    ctx.fillStyle = '#334155';
    ctx.font = `600 20px ${FONT_FAMILY}`;
    ctx.fillText(shopOwner, W / 2, y);
    y += 28;
  }
  if (shopAddress) {
    ctx.fillStyle = '#475569';
    ctx.font = `500 19px ${FONT_FAMILY}`;
    ctx.fillText(shopAddress, W / 2, y);
    y += 28;
  }

  y += 10;
  ctx.strokeStyle = accent;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(PAD, y);
  ctx.lineTo(W - PAD, y);
  ctx.stroke();
  y += 18;

  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#0f172a';
  ctx.font = `700 22px ${FONT_FAMILY}`;
  ctx.textAlign = 'left';
  ctx.fillText('ক্যাশ মেমো / দর হিসাব', PAD, y + 10);
  ctx.fillStyle = '#475569';
  ctx.font = `600 19px ${FONT_FAMILY}`;
  ctx.textAlign = 'right';
  ctx.fillText(`${dateStr} · ${timeStr}`, W - PAD, y + 10);
  y += 38;

  itemLayouts.forEach(({ line, titleLines, details, blockH }, idx) => {
    ctx.fillStyle = idx % 2 === 0 ? '#ffffff' : '#f1f5f9';
    ctx.fillRect(PAD - 8, y, INNER_W + 16, blockH);

    const unitLabel = line.unit === 'dozen' ? 'ডজন' : 'পিস';
    const lineTotal = Math.round(line.qty * line.unitPrice * 100) / 100;

    let rowY = y + 16;
    ctx.textBaseline = 'top';
    ctx.textAlign = 'left';
    ctx.fillStyle = '#0f172a';
    ctx.font = `700 25px ${FONT_FAMILY}`;
    for (const tl of titleLines) {
      ctx.fillText(tl, PAD + 4, rowY);
      rowY += 32;
    }

    if (details) {
      ctx.fillStyle = '#475569';
      ctx.font = `500 20px ${FONT_FAMILY}`;
      ctx.fillText(details, PAD + 4, rowY + 1);
      rowY += 26;
    }

    ctx.textAlign = 'right';
    ctx.textBaseline = 'top';
    ctx.fillStyle = accent;
    ctx.font = `700 27px ${FONT_FAMILY}`;
    ctx.fillText(formatTaka(lineTotal), W - PAD - 4, y + 18);

    ctx.fillStyle = '#475569';
    ctx.font = `600 19px ${FONT_FAMILY}`;
    ctx.fillText(
      `${convertToBnDigit(line.qty)} ${unitLabel} × ${formatTaka(line.unitPrice)}`,
      W - PAD - 4,
      y + 52
    );

    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(PAD - 8, y + blockH);
    ctx.lineTo(W - PAD + 8, y + blockH);
    ctx.stroke();

    y += blockH;
  });

  y += 22;
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#334155';
  ctx.font = `600 21px ${FONT_FAMILY}`;
  ctx.textAlign = 'left';
  ctx.fillText('মোট আইটেম ও পরিমাণ', PAD + 4, y + 12);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#0f172a';
  ctx.font = `700 21px ${FONT_FAMILY}`;
  ctx.fillText(
    `${convertToBnDigit(lines.length)} টি (${convertToBnDigit(Math.round(totalPieces))} পিস)`,
    W - PAD - 4,
    y + 12
  );
  y += 42;

  drawRoundedRect(ctx, PAD, y, INNER_W, 74, 14);
  ctx.fillStyle = accent;
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = `700 26px ${FONT_FAMILY}`;
  ctx.textAlign = 'left';
  ctx.fillText('সর্বমোট বিল', PAD + 24, y + 37);
  ctx.font = `700 32px ${FONT_FAMILY}`;
  ctx.textAlign = 'right';
  ctx.fillText(formatTaka(netTotal), W - PAD - 24, y + 37);
  y += 102;

  ctx.fillStyle = '#64748b';
  ctx.font = `500 18px ${FONT_FAMILY}`;
  ctx.textAlign = 'center';
  ctx.fillText('ধন্যবাদ — আবার আসবেন', W / 2, y);

  const widthMm = 105;
  const heightMm = Math.max(120, Math.ceil((totalH / W) * widthMm));
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: [widthMm, heightMm],
    compress: true,
  });
  const imgData = canvas.toDataURL('image/jpeg', 0.93);
  doc.addImage(imgData, 'JPEG', 0, 0, widthMm, heightMm, undefined, 'FAST');

  const blob = doc.output('blob');
  const file = new File([blob], fileName, { type: 'application/pdf' });
  return { file, blob, fileName };
}

export async function generateMemoPdfFile(
  lines: EstimateLine[],
  config: SheetConfig,
  paperSize: PaperSize = 'mobile'
): Promise<{ file: File; blob: Blob; fileName: string }> {
  if (typeof document !== 'undefined' && document.fonts?.ready) {
    try {
      await document.fonts.ready;
    } catch {
      // ignore font loading timeout
    }
  }

  const now = new Date();
  const dateStr = now.toLocaleDateString('bn-BD', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
  const timeStr = now.toLocaleTimeString('bn-BD', {
    hour: '2-digit',
    minute: '2-digit',
  });

  const stamp = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const fileName = `Cash-Memo-${paperSize === 'mobile' ? 'Mobile' : paperSize.toUpperCase()}-${stamp}.pdf`;

  if (paperSize === 'mobile') {
    return buildMobileSharePdf(lines, config, dateStr, timeStr, fileName);
  }
  if (paperSize === 'pos80') {
    return buildPos80ReceiptPdf(lines, config, dateStr, timeStr, fileName);
  }

  const shopName = config.shopName?.trim() || 'সুজন গার্মেন্টস';
  const shopOwner = config.shopOwner?.trim() || '';
  const shopAddress = config.shopAddress?.trim() || '';

  const netTotal = lines.reduce(
    (acc, line) => acc + Math.round(line.qty * line.unitPrice * 100) / 100,
    0
  );
  const totalPieces = lines.reduce(
    (acc, line) => acc + (line.unit === 'dozen' ? line.qty * 12 : line.qty),
    0
  );

  const pages: HTMLCanvasElement[] = [];
  let pageNum = 1;

  let { canvas, ctx } = createBlankPageCanvas();
  pages.push(canvas);

  const drawFirstPageHeader = (): number => {
    let curY = 78;
    ctx.textBaseline = 'top';
    ctx.textAlign = 'center';

    ctx.fillStyle = '#e11d48';
    ctx.font = `700 44px ${FONT_FAMILY}`;
    ctx.fillText(shopName, PAGE_W / 2, curY);
    curY += 56;

    if (shopOwner) {
      ctx.fillStyle = '#334155';
      ctx.font = `600 21px ${FONT_FAMILY}`;
      ctx.fillText(shopOwner, PAGE_W / 2, curY);
      curY += 32;
    }

    if (shopAddress) {
      ctx.fillStyle = '#475569';
      ctx.font = `500 20px ${FONT_FAMILY}`;
      ctx.fillText(shopAddress, PAGE_W / 2, curY);
      curY += 34;
    }

    curY += 8;
    ctx.strokeStyle = '#e11d48';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(MARGIN_X, curY);
    ctx.lineTo(PAGE_W - MARGIN_X, curY);
    ctx.stroke();
    curY += 18;

    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#0f172a';
    ctx.font = `700 22px ${FONT_FAMILY}`;
    ctx.textAlign = 'left';
    ctx.fillText('ক্যাশ মেমো / দর হিসাব', MARGIN_X, curY + 12);

    ctx.fillStyle = '#475569';
    ctx.font = `600 20px ${FONT_FAMILY}`;
    ctx.textAlign = 'right';
    ctx.fillText(`তারিখ: ${dateStr}   সময়: ${timeStr}`, PAGE_W - MARGIN_X, curY + 12);

    return curY + 42;
  };

  const drawContinuationHeader = (pNum: number): number => {
    const curY = 74;
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#e11d48';
    ctx.font = `700 28px ${FONT_FAMILY}`;
    ctx.textAlign = 'left';
    ctx.fillText(shopName, MARGIN_X, curY);

    ctx.fillStyle = '#475569';
    ctx.font = `600 20px ${FONT_FAMILY}`;
    ctx.textAlign = 'right';
    ctx.fillText(
      `তারিখ: ${dateStr}  ·  পাতা ${convertToBnDigit(pNum)}`,
      PAGE_W - MARGIN_X,
      curY
    );

    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(MARGIN_X, curY + 26);
    ctx.lineTo(PAGE_W - MARGIN_X, curY + 26);
    ctx.stroke();

    return curY + 44;
  };

  let y = drawFirstPageHeader();
  y = drawTableHeader(ctx, y);

  const MAX_CONTENT_Y = 1480;

  lines.forEach((line, idx) => {
    ctx.font = `700 22px ${FONT_FAMILY}`;
    const titleLines = wrapTextLines(ctx, line.itemName, 510);

    const subDetailStr = [
      line.quality ? line.quality : '',
      line.size ? `সাইজ ${line.size}` : '',
    ]
      .filter(Boolean)
      .join(' · ');

    ctx.font = `500 18px ${FONT_FAMILY}`;
    const subLines = subDetailStr ? wrapTextLines(ctx, subDetailStr, 510) : [];

    const rowHeight = Math.max(
      58,
      20 + titleLines.length * 29 + (subLines.length > 0 ? subLines.length * 24 + 4 : 0) + 14
    );

    if (y + rowHeight > MAX_CONTENT_Y) {
      ctx.fillStyle = '#64748b';
      ctx.font = `600 18px ${FONT_FAMILY}`;
      ctx.textAlign = 'right';
      ctx.textBaseline = 'bottom';
      ctx.fillText('চলমান — পরের পাতা দেখুন...', PAGE_W - MARGIN_X, PAGE_H - 54);

      pageNum += 1;
      const nextPage = createBlankPageCanvas();
      canvas = nextPage.canvas;
      ctx = nextPage.ctx;
      pages.push(canvas);

      y = drawContinuationHeader(pageNum);
      y = drawTableHeader(ctx, y);
    }

    ctx.fillStyle = idx % 2 === 0 ? '#ffffff' : '#f8fafc';
    ctx.fillRect(MARGIN_X, y, CONTENT_W, rowHeight);

    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(MARGIN_X, y, CONTENT_W, rowHeight);

    const centerY = y + rowHeight / 2;

    ctx.fillStyle = '#475569';
    ctx.font = `700 20px ${FONT_FAMILY}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`${convertToBnDigit(idx + 1)}.`, MARGIN_X + 34, centerY);

    let textY = y + 18;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillStyle = '#0f172a';
    ctx.font = `700 22px ${FONT_FAMILY}`;
    for (const tl of titleLines) {
      ctx.fillText(tl, MARGIN_X + 82, textY);
      textY += 29;
    }
    if (subLines.length > 0) {
      textY += 2;
      ctx.fillStyle = '#475569';
      ctx.font = `500 18px ${FONT_FAMILY}`;
      for (const sl of subLines) {
        ctx.fillText(sl, MARGIN_X + 82, textY);
        textY += 24;
      }
    }

    const unitLabel = line.unit === 'dozen' ? 'ডজন' : 'পিস';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'right';
    ctx.fillStyle = '#334155';
    ctx.font = `600 19px ${FONT_FAMILY}`;
    ctx.fillText(`${formatTaka(line.unitPrice)}/${unitLabel}`, MARGIN_X + 760, centerY);

    ctx.textAlign = 'center';
    ctx.fillStyle = '#0f172a';
    ctx.font = `700 20px ${FONT_FAMILY}`;
    ctx.fillText(`${convertToBnDigit(line.qty)} ${unitLabel}`, MARGIN_X + 880, centerY);

    const lineTotal = Math.round(line.qty * line.unitPrice * 100) / 100;
    ctx.textAlign = 'right';
    ctx.fillStyle = '#be123c';
    ctx.font = `700 22px ${FONT_FAMILY}`;
    ctx.fillText(formatTaka(lineTotal), MARGIN_X + CONTENT_W - 20, centerY);

    y += rowHeight;
  });

  const footerNeedH = 250;
  if (y + footerNeedH > PAGE_H - 50) {
    pageNum += 1;
    const nextPage = createBlankPageCanvas();
    canvas = nextPage.canvas;
    ctx = nextPage.ctx;
    pages.push(canvas);
    y = drawContinuationHeader(pageNum);
  }

  y += 24;
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#334155';
  ctx.font = `600 21px ${FONT_FAMILY}`;
  ctx.textAlign = 'left';
  ctx.fillText('মোট আইটেম ও পরিমাণ:', MARGIN_X, y + 18);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#0f172a';
  ctx.font = `700 21px ${FONT_FAMILY}`;
  ctx.fillText(
    `${convertToBnDigit(lines.length)} টি আইটেম (${convertToBnDigit(Math.round(totalPieces))} পিস)`,
    PAGE_W - MARGIN_X,
    y + 18
  );

  y += 48;
  drawRoundedRect(ctx, MARGIN_X, y, CONTENT_W, 74, 14);
  ctx.fillStyle = '#e11d48';
  ctx.fill();

  ctx.fillStyle = '#ffffff';
  ctx.font = `700 26px ${FONT_FAMILY}`;
  ctx.textAlign = 'left';
  ctx.fillText('সর্বমোট বিল', MARGIN_X + 26, y + 37);

  ctx.font = `700 32px ${FONT_FAMILY}`;
  ctx.textAlign = 'right';
  ctx.fillText(formatTaka(netTotal), PAGE_W - MARGIN_X - 26, y + 37);

  const sigY = Math.max(y + 145, PAGE_H - 135);
  ctx.strokeStyle = '#94a3b8';
  ctx.lineWidth = 2;

  ctx.beginPath();
  ctx.moveTo(MARGIN_X + 20, sigY);
  ctx.lineTo(MARGIN_X + 250, sigY);
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(PAGE_W - MARGIN_X - 250, sigY);
  ctx.lineTo(PAGE_W - MARGIN_X - 20, sigY);
  ctx.stroke();

  ctx.fillStyle = '#475569';
  ctx.font = `600 19px ${FONT_FAMILY}`;
  ctx.textAlign = 'center';
  ctx.fillText('ক্রেতার স্বাক্ষর', MARGIN_X + 135, sigY + 24);
  ctx.fillText('বিক্রেতার স্বাক্ষর', PAGE_W - MARGIN_X - 135, sigY + 24);

  ctx.fillStyle = '#94a3b8';
  ctx.font = `500 16px ${FONT_FAMILY}`;
  ctx.fillText('ধন্যবাদ — আবার আসবেন', PAGE_W / 2, PAGE_H - 54);

  const pageWmm = paperSize === 'a5' ? 148 : 210;
  const pageHmm = paperSize === 'a5' ? 210 : 297;

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: paperSize === 'a5' ? 'a5' : 'a4',
    compress: true,
  });

  pages.forEach((pCanvas, index) => {
    if (index > 0) doc.addPage();
    const imgData = pCanvas.toDataURL('image/jpeg', 0.94);
    doc.addImage(imgData, 'JPEG', 0, 0, pageWmm, pageHmm, undefined, 'FAST');
  });

  const blob = doc.output('blob');
  const file = new File([blob], fileName, { type: 'application/pdf' });

  return { file, blob, fileName };
}
