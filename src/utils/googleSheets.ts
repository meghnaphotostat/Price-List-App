import {
  PriceRow,
  RemoteAppConfig,
  SheetConfig,
  SheetSchemaInfo,
  StockStatus,
} from '../types/pricelist';
import { sanitizeRemotePinAuth } from './pinAuth';
import { convertToEnDigit, roundMoney } from './searchEngine';
import { sanitizeThemeConfig } from './themeEngine';

/**
 * Extracts Google Sheet ID & optional gid from any pasted Google Sheet link.
 */
export function parseGoogleSheetUrl(rawUrl: string, tabName?: string): string {
  const url = String(rawUrl || '').trim();
  if (!url) return '';

  if (url.includes('output=csv') || url.includes('tqx=out:csv') || url.endsWith('.csv')) {
    return url;
  }

  const idMatch = url.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  if (idMatch) {
    const sheetId = idMatch[1];
    const gidMatch = url.match(/[?#&]gid=(\d+)/);
    const params = new URLSearchParams({ tqx: 'out:csv' });
    if (tabName && tabName.trim()) {
      params.set('sheet', tabName.trim());
    } else if (gidMatch) {
      params.set('gid', gidMatch[1]);
    }
    return `https://docs.google.com/spreadsheets/d/${sheetId}/gviz/tq?${params.toString()}`;
  }

  if (/^[a-zA-Z0-9-_]{25,}$/.test(url)) {
    const params = new URLSearchParams({ tqx: 'out:csv' });
    if (tabName && tabName.trim()) {
      params.set('sheet', tabName.trim());
    }
    return `https://docs.google.com/spreadsheets/d/${url}/gviz/tq?${params.toString()}`;
  }

  return url;
}

/**
 * RFC-4180 compliant CSV parser handling quotes, commas inside quotes, and CRLF.
 */
export function parseCsvMatrix(csvText: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < csvText.length; i++) {
    const ch = csvText[i];
    const next = csvText[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ',') {
        row.push(cell.trim());
        cell = '';
      } else if (ch === '\r' && next === '\n') {
        row.push(cell.trim());
        if (row.some((c) => c !== '')) rows.push(row);
        row = [];
        cell = '';
        i++;
      } else if (ch === '\n' || ch === '\r') {
        row.push(cell.trim());
        if (row.some((c) => c !== '')) rows.push(row);
        row = [];
        cell = '';
      } else {
        cell += ch;
      }
    }
  }

  row.push(cell.trim());
  if (row.some((c) => c !== '')) rows.push(row);
  return rows;
}

function normalizeHeader(h: unknown): string {
  return String(h ?? '')
    .toLowerCase()
    .replace(/[\s_\-()৳/]+/g, '')
    .trim();
}

function normalizeStock(raw: unknown): StockStatus {
  const s = String(raw ?? '').toLowerCase().trim();
  if (!s) return 'available';
  if (s.includes('out') || s.includes('শেষ') || s.includes('নেই') || s.includes('nai') || s === '0') {
    return 'out';
  }
  if (s.includes('low') || s.includes('কম') || s.includes('limited')) {
    return 'low';
  }
  return 'available';
}

export function extractGoogleDriveFileId(rawUrl: string): string | null {
  const url = rawUrl.trim();
  if (!url) return null;

  const fileMatch = url.match(/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)/);
  if (fileMatch) return fileMatch[1];

  const lh3Match = url.match(/lh3\.googleusercontent\.com\/d\/([a-zA-Z0-9_-]+)/);
  if (lh3Match) return lh3Match[1];

  const idParamMatch = url.match(/drive\.google\.com\/(?:open|uc|thumbnail)\?[^#]*\bid=([a-zA-Z0-9_-]+)/);
  if (idParamMatch) return idParamMatch[1];

  return null;
}

export function normalizeImageUrl(raw: unknown): string {
  const url = String(raw ?? '').trim();
  if (!url) return '';

  const driveId = extractGoogleDriveFileId(url);
  if (driveId) {
    return `https://drive.google.com/thumbnail?id=${driveId}&sz=w800`;
  }

  if (/^(https?:\/\/|data:image\/|\/|\.\/)/i.test(url)) {
    return url;
  }

  return '';
}

export function getImageFallbackUrls(primaryUrl: string): string[] {
  const driveId = extractGoogleDriveFileId(primaryUrl);
  if (!driveId) return [];
  return [
    `https://lh3.googleusercontent.com/d/${driveId}=w800`,
    `https://drive.google.com/uc?export=view&id=${driveId}`,
  ].filter((candidate) => candidate !== primaryUrl);
}

/**
 * Supports BOTH:
 * 1) Updated 6+ column sheet with extra Column A Menu Bar:
 *    [menu (মেনু), item_name (কোম্পানি), category (সাব-ক্যাটাগরি), size (সাইজ), dozen_price (ডজন), piece_price (পিছ), quality?]
 * 2) Classic 5-column Products sheet:
 *    [item_name (কোম্পানি), category (ক্যাটাগরি), size (সাইজ), dozen_price (ডজন), piece_price (পিছ)]
 */
function detectColumnIndices(headerRow: string[]) {
  const norm = headerRow.map(normalizeHeader);
  const findCol = (candidates: string[], excludeIdx: number[] = []): number => {
    return norm.findIndex(
      (h, idx) => !excludeIdx.includes(idx) && candidates.some((c) => h.includes(c))
    );
  };

  const sizeIdx = findCol(['size', 'সাইজ', 'মাপ']);
  const menuIdx = findCol(['menu', 'maincategory', 'section', 'মেনু', 'প্রধান', 'ধরণ', 'ধরন', 'group', 'maintype']);
  const companyIdx = findCol(['কোম্পানি', 'company', 'brand', 'itemname', 'product', 'আইটেম', 'পণ্য'], menuIdx !== -1 ? [menuIdx] : []);
  const catIdx = findCol(['subcategory', 'sub', 'সাবক্যাটাগরি', 'সাব', 'category', 'ক্যাটাগরি', 'type'], [menuIdx, companyIdx].filter((i) => i !== -1));

  let menuCol = menuIdx;
  let outerGroupCol = companyIdx !== -1 ? companyIdx : 0;
  let innerItemCol = catIdx !== -1 ? catIdx : 1;

  // Fallback positional detection if user added an unlabeled or custom Column A before size
  if (menuCol === -1 && sizeIdx >= 3) {
    menuCol = 0;
    outerGroupCol = 1;
    innerItemCol = 2;
  } else if (menuCol !== -1) {
    if (companyIdx === -1) {
      outerGroupCol = menuCol + 1;
    }
    if (catIdx === -1) {
      innerItemCol = outerGroupCol + 1;
    }
  } else if (companyIdx !== -1 && catIdx !== -1 && companyIdx !== catIdx) {
    outerGroupCol = companyIdx;
    innerItemCol = catIdx;
  }

  return {
    menuCol,
    outerGroupCol,
    innerItemCol,
    quality: findCol(['quality', 'grade', 'কোয়ালিটি', 'কোয়ালিটি', 'মান']),
    size: sizeIdx !== -1 ? sizeIdx : menuCol !== -1 ? 3 : 2,
    dozenPrice: findCol(['dozenprice', 'dozen', 'ডজনদাম', 'ডজন', 'dojon', 'rate12']),
    piecePrice: findCol(['pieceprice', 'piece', 'পিসদাম', 'পিছ', 'পিস', 'pice', 'pcs', 'unitprice']),
    fabricNote: findCol(['note', 'fabric', 'details', 'description', 'নোট', 'বিবরণ', 'কাপড়']),
    imageUrl: findCol(['image', 'img', 'photo', 'pic', 'picture', 'ছবি', 'পিকচার', 'ফটো', 'ইমেজ']),
    stockStatus: findCol(['stock', 'status', 'স্টক', 'অবস্থা']),
    id: findCol(['id', 'rowid', 'sku', 'কোড']),
    updatedAt: findCol(['updated', 'date', 'তারিখ', 'আপডেট']),
  };
}

function objectRecordsToMatrix(records: Record<string, unknown>[]): unknown[][] {
  if (!records.length) return [];
  const headerSet = new Set<string>();
  for (const rec of records) {
    if (rec && typeof rec === 'object') {
      Object.keys(rec).forEach((k) => {
        if (k.trim()) headerSet.add(k);
      });
    }
  }
  const headers = Array.from(headerSet);
  if (!headers.length) return [];
  const rows = records.map((rec) => headers.map((h) => rec?.[h] ?? ''));
  return [headers, ...rows];
}

function hasSheetHeaderRow(firstRow: string[]): boolean {
  return firstRow.some((cell) => {
    const h = normalizeHeader(cell);
    return (
      h.includes('menu') ||
      h.includes('মেনু') ||
      h.includes('item') ||
      h.includes('category') ||
      h.includes('quality') ||
      h.includes('size') ||
      h.includes('dozen') ||
      h.includes('piece') ||
      h.includes('image') ||
      h.includes('photo') ||
      h.includes('picture') ||
      h.includes('ছবি') ||
      h.includes('কোম্পানি') ||
      h.includes('ক্যাটাগরি') ||
      h.includes('ডজন') ||
      h.includes('পিছ') ||
      h.includes('পিস') ||
      h.includes('সাইজ')
    );
  });
}

export function inferSheetSchemaFromRows(rows: PriceRow[]): SheetSchemaInfo {
  return {
    hasMenu: rows.some((r) => Boolean(r.menuGroup.trim())),
    hasCompany: true,
    hasSubCategory: rows.some((r) => Boolean(r.itemName.trim())),
    hasSize: rows.some((r) => Boolean(r.size.trim())),
    hasDozenPrice: true,
    hasPiecePrice: true,
    hasQuality: rows.some((r) => Boolean(r.quality.trim())),
    hasNote: rows.some((r) => Boolean(r.fabricNote.trim())),
    hasImage: rows.some((r) => Boolean((r.imageUrl || '').trim())),
    hasStock: rows.some((r) => r.stockStatus !== 'available'),
    hasId: false,
    columnNames: [],
  };
}

export function extractSheetSchemaFromMatrix(
  matrixInput: unknown[],
  parsedRows: PriceRow[] = []
): SheetSchemaInfo {
  const inferred = inferSheetSchemaFromRows(parsedRows);
  if (!Array.isArray(matrixInput) || matrixInput.length === 0) return inferred;

  const matrix: unknown[][] =
    matrixInput[0] && !Array.isArray(matrixInput[0]) && typeof matrixInput[0] === 'object'
      ? objectRecordsToMatrix(matrixInput as Record<string, unknown>[])
      : (matrixInput as unknown[][]);

  if (!matrix.length) return inferred;
  const firstRow = (matrix[0] || []).map((c) => String(c ?? '').trim());
  if (!hasSheetHeaderRow(firstRow)) return inferred;

  const colMap = detectColumnIndices(firstRow);
  return {
    hasMenu: colMap.menuCol >= 0 || inferred.hasMenu,
    hasCompany: colMap.outerGroupCol >= 0,
    hasSubCategory: colMap.innerItemCol >= 0 || inferred.hasSubCategory,
    hasSize: colMap.size >= 0 || inferred.hasSize,
    hasDozenPrice: colMap.dozenPrice >= 0,
    hasPiecePrice: colMap.piecePrice >= 0,
    hasQuality: colMap.quality >= 0 || inferred.hasQuality,
    hasNote: colMap.fabricNote >= 0 || inferred.hasNote,
    hasImage: colMap.imageUrl >= 0 || inferred.hasImage,
    hasStock: colMap.stockStatus >= 0 || inferred.hasStock,
    hasId: colMap.id >= 0,
    columnNames: firstRow.filter(Boolean),
  };
}

export function matrixToPriceRows(matrixInput: unknown[], lastUpdatedOverride = ''): PriceRow[] {
  if (!Array.isArray(matrixInput) || matrixInput.length === 0) return [];

  const matrix: unknown[][] =
    matrixInput[0] && !Array.isArray(matrixInput[0]) && typeof matrixInput[0] === 'object'
      ? objectRecordsToMatrix(matrixInput as Record<string, unknown>[])
      : (matrixInput as unknown[][]);

  if (!matrix.length) return [];

  const firstRow = (matrix[0] || []).map((c) => String(c ?? ''));
  const hasHeader = hasSheetHeaderRow(firstRow);

  const colMap = hasHeader
    ? detectColumnIndices(firstRow)
    : {
        menuCol: -1,
        outerGroupCol: 0,
        innerItemCol: 1,
        quality: -1,
        size: 2,
        dozenPrice: 3,
        piecePrice: 4,
        fabricNote: 5,
        imageUrl: 6,
        stockStatus: 7,
        id: 8,
        updatedAt: 9,
      };

  const dataRows = hasHeader ? matrix.slice(1) : matrix;
  const parsed: PriceRow[] = [];

  dataRows.forEach((rawRow, idx) => {
    const get = (colIdx: number) =>
      colIdx >= 0 ? String(rawRow?.[colIdx] ?? '').trim() : '';

    const menuGroup = get(colMap.menuCol);
    const category = get(colMap.outerGroupCol) || 'সাধারণ আইটেম';
    const itemName = get(colMap.innerItemCol);
    const quality = get(colMap.quality);
    const size = convertToEnDigit(get(colMap.size));

    if (!category && !itemName) return;

    let dozenPrice = roundMoney(colMap.dozenPrice >= 0 ? rawRow?.[colMap.dozenPrice] : 0);
    let piecePrice = roundMoney(colMap.piecePrice >= 0 ? rawRow?.[colMap.piecePrice] : 0);

    if (dozenPrice > 0 && piecePrice <= 0) {
      piecePrice = Math.round((dozenPrice / 12) * 100) / 100;
    } else if (piecePrice > 0 && dozenPrice <= 0) {
      dozenPrice = Math.round(piecePrice * 12 * 100) / 100;
    }

    if (dozenPrice <= 0 && piecePrice <= 0) return;

    const fabricNote = get(colMap.fabricNote);
    const imageUrl = normalizeImageUrl(get(colMap.imageUrl));
    const stockStatus = normalizeStock(get(colMap.stockStatus));
    const id = get(colMap.id) || `ROW-${idx + 2}-${category.slice(0, 6)}-${size}`;
    const updatedAt = get(colMap.updatedAt) || lastUpdatedOverride || '';

    parsed.push({
      id,
      menuGroup,
      category,
      itemName,
      quality,
      size,
      dozenPrice,
      piecePrice,
      fabricNote,
      imageUrl,
      stockStatus,
      updatedAt,
    });
  });

  return parsed;
}

function assertHttpUrl(rawUrl: string, fieldLabel: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    throw new Error(`${fieldLabel} দেওয়া হয়নি।`);
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error(`${fieldLabel} সঠিক নয়।`);
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error(`শুধুমাত্র নিরাপদ http/https ${fieldLabel} ব্যবহার করা যাবে।`);
  }
  return parsed.toString();
}

function parseRemoteAppConfig(raw: unknown): RemoteAppConfig | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const pinAuth = sanitizeRemotePinAuth(obj.pinAuth);
  const hasExplicitThemeNull = obj.theme === null;
  const theme = sanitizeThemeConfig(obj.theme);
  const hasExplicitBrandNull = obj.pwaBrand === null;
  let pwaBrand: RemoteAppConfig['pwaBrand'] = undefined;
  if (obj.pwaBrand && typeof obj.pwaBrand === 'object' && !Array.isArray(obj.pwaBrand)) {
    const b = obj.pwaBrand as Record<string, unknown>;
    const appName = typeof b.appName === 'string' && b.appName.trim() ? b.appName.trim().slice(0, 80) : undefined;
    const shortName = typeof b.shortName === 'string' && b.shortName.trim() ? b.shortName.trim().slice(0, 14) : undefined;
    const iconBg = typeof b.iconBg === 'string' && /^#[0-9a-fA-F]{6}$/.test(b.iconBg.trim()) ? b.iconBg.trim().toLowerCase() : undefined;
    if (appName || shortName || iconBg) {
      pwaBrand = { ...(appName ? { appName } : {}), ...(shortName ? { shortName } : {}), ...(iconBg ? { iconBg } : {}) };
    }
  }
  const updatedAt =
    typeof obj.updatedAt === 'number' && Number.isFinite(obj.updatedAt) && obj.updatedAt > 0
      ? Math.round(obj.updatedAt)
      : undefined;
  const shopName = typeof obj.shopName === 'string' && obj.shopName.trim() ? obj.shopName.trim().slice(0, 80) : undefined;
  const shopOwner = typeof obj.shopOwner === 'string' ? obj.shopOwner.trim().slice(0, 100) : undefined;
  const shopAddress = typeof obj.shopAddress === 'string' ? obj.shopAddress.trim().slice(0, 120) : undefined;
  const autoRefreshSeconds =
    typeof obj.autoRefreshSeconds === 'number' && Number.isFinite(obj.autoRefreshSeconds)
      ? Math.max(0, Math.min(3600, Math.round(obj.autoRefreshSeconds)))
      : undefined;
  const rawScriptCandidate =
    typeof obj.appsScriptUrl === 'string' ? obj.appsScriptUrl.trim() : '';
  const appsScriptUrl =
    rawScriptCandidate &&
    /^https:\/\/script\.google(usercontent)?\.com\//i.test(rawScriptCandidate) &&
    !/\/dev(?:\/|$|\?)/i.test(rawScriptCandidate)
      ? rawScriptCandidate
      : undefined;
  const scriptVersion =
    typeof obj.scriptVersion === 'number' && Number.isFinite(obj.scriptVersion)
      ? Math.round(obj.scriptVersion)
      : undefined;
  const githubAutoSync =
    typeof obj.githubAutoSync === 'boolean' ? obj.githubAutoSync : undefined;
  const githubRepo =
    typeof obj.githubRepo === 'string' && obj.githubRepo.trim()
      ? obj.githubRepo.trim().slice(0, 120)
      : undefined;
  if (
    !shopName &&
    shopOwner === undefined &&
    shopAddress === undefined &&
    !pinAuth &&
    !theme &&
    !hasExplicitThemeNull &&
    !pwaBrand &&
    !hasExplicitBrandNull &&
    !appsScriptUrl &&
    !scriptVersion &&
    githubAutoSync === undefined &&
    !updatedAt
  ) {
    return null;
  }
  return {
    ...(shopName ? { shopName } : {}),
    ...(shopOwner !== undefined ? { shopOwner } : {}),
    ...(shopAddress !== undefined ? { shopAddress } : {}),
    ...(autoRefreshSeconds !== undefined ? { autoRefreshSeconds } : {}),
    ...(updatedAt ? { updatedAt } : {}),
    ...(pinAuth ? { pinAuth } : {}),
    ...(theme ? { theme } : hasExplicitThemeNull ? { theme: null } : {}),
    ...(pwaBrand ? { pwaBrand } : hasExplicitBrandNull ? { pwaBrand: null } : {}),
    ...(appsScriptUrl ? { appsScriptUrl } : {}),
    ...(scriptVersion ? { scriptVersion } : {}),
    ...(githubAutoSync !== undefined ? { githubAutoSync } : {}),
    ...(githubRepo ? { githubRepo } : {}),
  };
}

export async function fetchGoogleSheetBundle(
  config: SheetConfig
): Promise<{ rows: PriceRow[]; schema: SheetSchemaInfo; remoteAppConfig?: RemoteAppConfig | null }> {
  if (config.mode === 'apps_script') {
    const scriptUrl = assertHttpUrl(config.appsScriptUrl, 'Apps Script Web App URL');
    const separator = scriptUrl.includes('?') ? '&' : '?';
    const res = await fetch(`${scriptUrl}${separator}t=${Date.now()}`, {
      method: 'GET',
      cache: 'no-store',
      redirect: 'follow',
    });
    if (!res.ok) {
      throw new Error('Apps Script সার্ভার থেকে ডাটা পাওয়া যায়নি।');
    }
    const payload = await res.json();
    const rawList = Array.isArray(payload)
      ? payload
      : Array.isArray(payload?.data)
        ? payload.data
        : null;
    if (!rawList) {
      throw new Error(payload?.message || 'Apps Script থেকে সঠিক ফরম্যাটে ডাটা আসেনি।');
    }
    const lastUpdated = typeof payload?.lastUpdated === 'string' ? payload.lastUpdated : '';
    const rows = matrixToPriceRows(rawList, lastUpdated);
    if (!rows.length) {
      throw new Error('গুগল শিটে কোনো বৈধ মূল্য তালিকা পাওয়া যায়নি।');
    }
    const schema = extractSheetSchemaFromMatrix(rawList, rows);
    const remoteAppConfig = parseRemoteAppConfig(payload?.appConfig);
    return { rows, schema, remoteAppConfig };
  }

  if (config.mode === 'sheet_csv') {
    const rawCsvUrl = parseGoogleSheetUrl(config.sheetUrl, config.sheetTabName);
    const csvUrl = assertHttpUrl(rawCsvUrl, 'গুগল শিটের লিংক');
    const separator = csvUrl.includes('?') ? '&' : '?';
    const res = await fetch(`${csvUrl}${separator}_t=${Date.now()}`, {
      method: 'GET',
      cache: 'no-store',
      redirect: 'follow',
    });
    if (!res.ok) {
      throw new Error('গুগল শিট থেকে CSV লোড করা যায়নি। শিটটি "Anyone with the link can view" করা আছে কিনা দেখুন।');
    }
    const text = await res.text();
    if (text.trim().startsWith('<!DOCTYPE') || text.trim().startsWith('<html')) {
      throw new Error('গুগল শিটটি প্রাইভেট অবস্থায় আছে। শিট Share সেটিংস থেকে "Anyone with the link (Viewer)" চালু করুন।');
    }
    const matrix = parseCsvMatrix(text);
    const rows = matrixToPriceRows(matrix);
    if (!rows.length) {
      throw new Error('শিটে কোনো আইটেম পাওয়া যায়নি। কলামের নামগুলো সঠিক কিনা দেখুন।');
    }
    const schema = extractSheetSchemaFromMatrix(matrix, rows);
    return { rows, schema };
  }

  return { rows: [], schema: inferSheetSchemaFromRows([]) };
}

export async function fetchFromGoogleSheet(config: SheetConfig): Promise<PriceRow[]> {
  const { rows } = await fetchGoogleSheetBundle(config);
  return rows;
}

export async function mutateAppsScriptRow(
  appsScriptUrl: string,
  action: 'addPrice' | 'editPrice' | 'deletePrice',
  rowData: Partial<PriceRow> & { id: string },
  originalRow?: Partial<PriceRow>
): Promise<void> {
  const url = assertHttpUrl(appsScriptUrl, 'Apps Script URL');
  const separator = url.includes('?') ? '&' : '?';
  const payload =
    action === 'editPrice' && originalRow
      ? {
          action,
          ...rowData,
          origId: originalRow.id ?? rowData.id,
          origMenuGroup: originalRow.menuGroup ?? rowData.menuGroup ?? '',
          origCategory: originalRow.category ?? rowData.category ?? '',
          origItemName: originalRow.itemName ?? rowData.itemName ?? '',
          origSize: originalRow.size ?? rowData.size ?? '',
          origQuality: originalRow.quality ?? rowData.quality ?? '',
        }
      : { action, ...rowData };

  const res = await fetch(`${url}${separator}action=${encodeURIComponent(action)}&t=${Date.now()}`, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify(payload),
    cache: 'no-store',
  });
  const result = await res.json().catch(() => ({}));
  if (!res.ok || (result.status !== 'success' && result.status !== 'duplicate')) {
    throw new Error(result.message || 'গুগল শিটে আপডেট করা যায়নি।');
  }
}

export async function fetchRemoteAppConfigFast(
  appsScriptUrl: string,
  timeoutMs = 9000
): Promise<RemoteAppConfig | null> {
  const url = assertHttpUrl(appsScriptUrl, 'Apps Script URL');
  const separator = url.includes('?') ? '&' : '?';
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${url}${separator}action=getConfig&t=${Date.now()}`, {
      method: 'GET',
      cache: 'no-store',
      redirect: 'follow',
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const payload = await res.json().catch(() => null);
    if (!payload || typeof payload !== 'object') return null;
    return parseRemoteAppConfig((payload as Record<string, unknown>).appConfig);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function verifyPinViaAppsScript(
  appsScriptUrl: string,
  pin: string,
  twoStepCode?: string,
  checkTwoStep = false
): Promise<{
  supported: boolean;
  valid: boolean;
  twoStepRequired?: boolean;
  appConfig?: RemoteAppConfig | null;
  message?: string;
}> {
  try {
    const url = assertHttpUrl(appsScriptUrl, 'Apps Script URL');
    const separator = url.includes('?') ? '&' : '?';
    const res = await fetch(`${url}${separator}action=verifyPin&t=${Date.now()}`, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({
        action: 'verifyPin',
        pin,
        ...(twoStepCode ? { twoStepCode } : {}),
        checkTwoStep,
      }),
      cache: 'no-store',
    });
    const result = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    if (!result || typeof result.valid !== 'boolean') {
      // Older v1/v2 Apps Script does not implement verifyPin action
      return { supported: false, valid: false };
    }
    return {
      supported: true,
      valid: result.valid,
      twoStepRequired: Boolean(result.twoStepRequired),
      appConfig: parseRemoteAppConfig(result.appConfig),
      message: typeof result.message === 'string' ? result.message : undefined,
    };
  } catch {
    return { supported: false, valid: false };
  }
}

export interface AppsScriptGitHubSyncResult {
  ok: boolean;
  skipped?: boolean;
  message?: string;
  files?: string[];
}

export async function saveRemoteAppConfigDetailed(
  appsScriptUrl: string,
  currentPin: string,
  appConfig: RemoteAppConfig,
  currentTwoStepCode?: string,
  recoveryCode?: string,
  newPlainPin?: string,
  commitMessage?: string
): Promise<{ appConfig: RemoteAppConfig | null; githubSync: AppsScriptGitHubSyncResult | null }> {
  const url = assertHttpUrl(appsScriptUrl, 'Apps Script URL');
  const separator = url.includes('?') ? '&' : '?';
  const res = await fetch(`${url}${separator}action=saveAppConfig&t=${Date.now()}`, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({
      action: 'saveAppConfig',
      ...(currentPin ? { currentPin } : {}),
      ...(currentTwoStepCode ? { currentTwoStepCode } : {}),
      ...(recoveryCode ? { recoveryCode } : {}),
      ...(newPlainPin ? { newPlainPin } : {}),
      ...(commitMessage ? { commitMessage } : {}),
      appConfig,
    }),
    cache: 'no-store',
  });
  const result = await res.json().catch(() => ({}));
  if (!res.ok || result.status !== 'success') {
    throw new Error(
      result.message ||
        'পুরোনো Apps Script কোড চলছে — যেকোনো ডিভাইস থেকে রিয়েল-টাইম পিন, রঙ ও GitHub আপডেটের জন্য নতুন Apps Script (v5) কোডটি Google Sheet-এ আপডেট করুন।'
    );
  }
  const ghRaw = result.githubSync;
  const githubSync: AppsScriptGitHubSyncResult | null =
    ghRaw && typeof ghRaw === 'object'
      ? {
          ok: Boolean(ghRaw.ok),
          skipped: Boolean(ghRaw.skipped),
          message: typeof ghRaw.message === 'string' ? ghRaw.message : undefined,
          files: Array.isArray(ghRaw.files) ? ghRaw.files.map(String) : undefined,
        }
      : null;
  return {
    appConfig: parseRemoteAppConfig(result.appConfig),
    githubSync,
  };
}

export async function saveRemoteAppConfigViaAppsScript(
  appsScriptUrl: string,
  currentPin: string,
  appConfig: RemoteAppConfig,
  currentTwoStepCode?: string,
  recoveryCode?: string,
  newPlainPin?: string
): Promise<RemoteAppConfig | null> {
  const { appConfig: saved } = await saveRemoteAppConfigDetailed(
    appsScriptUrl,
    currentPin,
    appConfig,
    currentTwoStepCode,
    recoveryCode,
    newPlainPin
  );
  return saved;
}

export async function saveGitHubBridgeViaAppsScript(
  appsScriptUrl: string,
  currentPin: string,
  repo: string,
  branch: string,
  token: string,
  currentTwoStepCode?: string
): Promise<{ appConfig: RemoteAppConfig | null; githubSync: AppsScriptGitHubSyncResult | null }> {
  const url = assertHttpUrl(appsScriptUrl, 'Apps Script URL');
  const separator = url.includes('?') ? '&' : '?';
  const res = await fetch(`${url}${separator}action=saveGitHubBridge&t=${Date.now()}`, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({
      action: 'saveGitHubBridge',
      currentPin,
      ...(currentTwoStepCode ? { currentTwoStepCode } : {}),
      repo,
      branch,
      token,
    }),
    cache: 'no-store',
  });
  const result = await res.json().catch(() => ({}));
  if (!res.ok || result.status !== 'success') {
    throw new Error(
      result.message ||
        'সার্ভার-সাইড GitHub Auto-Sync চালু করতে নতুন Apps Script (v5) কোডটি Google Sheet-এ Deploy করুন।'
    );
  }
  return {
    appConfig: parseRemoteAppConfig(result.appConfig),
    githubSync: result.githubSync || null,
  };
}

export async function clearGitHubBridgeViaAppsScript(
  appsScriptUrl: string,
  currentPin: string,
  currentTwoStepCode?: string
): Promise<RemoteAppConfig | null> {
  const url = assertHttpUrl(appsScriptUrl, 'Apps Script URL');
  const separator = url.includes('?') ? '&' : '?';
  const res = await fetch(`${url}${separator}action=clearGitHubBridge&t=${Date.now()}`, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({
      action: 'clearGitHubBridge',
      currentPin,
      ...(currentTwoStepCode ? { currentTwoStepCode } : {}),
    }),
    cache: 'no-store',
  });
  const result = await res.json().catch(() => ({}));
  if (!res.ok || result.status !== 'success') {
    throw new Error(result.message || 'GitHub Auto-Sync বন্ধ করা যায়নি।');
  }
  return parseRemoteAppConfig(result.appConfig);
}
