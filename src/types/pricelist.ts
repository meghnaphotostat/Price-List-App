export type StockStatus = 'available' | 'low' | 'out';

export interface PriceRow {
  id: string;
  menuGroup: string;
  category: string;
  itemName: string;
  quality: string;
  size: string;
  dozenPrice: number;
  piecePrice: number;
  fabricNote: string;
  imageUrl?: string;
  stockStatus: StockStatus;
  updatedAt: string;
}

export interface QualityGroup {
  quality: string;
  rows: PriceRow[];
  minDozen: number;
  maxDozen: number;
  minPiece: number;
  maxPiece: number;
}

export interface GroupedItem {
  key: string;
  menuGroup: string;
  category: string;
  itemName: string;
  fabricNote: string;
  qualities: QualityGroup[];
  allRows: PriceRow[];
  minDozen: number;
  maxDozen: number;
  minPiece: number;
  maxPiece: number;
  totalVariants: number;
}

export interface EstimateLine {
  lineId: string;
  rowId: string;
  category: string;
  itemName: string;
  quality: string;
  size: string;
  unit: 'dozen' | 'piece';
  qty: number;
  unitPrice: number;
}

export type SheetMode = 'demo' | 'sheet_csv' | 'apps_script';

export interface RemotePinAuth {
  masterPinSalt?: string;
  masterPinHash?: string;
  twoStepEnabled?: boolean;
  twoStepSalt?: string;
  twoStepHash?: string;
  updatedAt?: number;
}

export interface ThemeConfig {
  primary?: string;
  headerBg?: string;
  bottomNavBg?: string;
  pageBg?: string;
  tableHeaderBg?: string;
}

export interface PwaBrandConfig {
  appName?: string;
  shortName?: string;
  iconBg?: string;
  icon192DataUrl?: string;
  icon512DataUrl?: string;
  iconMaskableDataUrl?: string;
  appleTouchDataUrl?: string;
}

export interface RemoteAppConfig {
  shopName?: string;
  shopOwner?: string;
  shopAddress?: string;
  autoRefreshSeconds?: number;
  updatedAt?: number;
  pinAuth?: RemotePinAuth;
  theme?: ThemeConfig | null;
  pwaBrand?: PwaBrandConfig | null;
  appsScriptUrl?: string;
  scriptVersion?: number;
  githubAutoSync?: boolean;
  githubRepo?: string;
}

export interface SheetConfig {
  mode: SheetMode;
  sheetUrl: string;
  sheetTabName: string;
  appsScriptUrl: string;
  autoRefreshSeconds: number;
  shopName: string;
  shopOwner: string;
  shopAddress: string;
  shopId?: string;
  pinSalt?: string;
  pinHash?: string;
  configUpdatedAt?: number;
  pinAuth?: RemotePinAuth;
  theme?: ThemeConfig;
  pwaBrand?: PwaBrandConfig;
}

export interface ShopProfile {
  id: string;
  shopName: string;
  shopOwner: string;
  shopAddress: string;
  mode: SheetMode;
  sheetUrl: string;
  sheetTabName: string;
  appsScriptUrl: string;
  autoRefreshSeconds: number;
  pinSalt?: string;
  pinHash?: string;
  createdAt: string;
}

export type PriceUnitDisplay = 'both' | 'dozen' | 'piece';
export type SortOption = 'default' | 'name_asc' | 'price_asc' | 'price_desc';
export type ActiveTab = 'pricelist' | 'estimate' | 'setup';

export interface SearchHistoryEntry {
  count: number;
  lastAt: number;
}

export interface SheetSchemaInfo {
  hasMenu: boolean;
  hasCompany: boolean;
  hasSubCategory: boolean;
  hasSize: boolean;
  hasDozenPrice: boolean;
  hasPiecePrice: boolean;
  hasQuality: boolean;
  hasNote: boolean;
  hasImage: boolean;
  hasStock: boolean;
  hasId: boolean;
  columnNames: string[];
}

