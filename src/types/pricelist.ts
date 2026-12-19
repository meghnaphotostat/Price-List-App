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

export interface SheetConfig {
  mode: SheetMode;
  sheetUrl: string;
  sheetTabName: string;
  appsScriptUrl: string;
  autoRefreshSeconds: number;
  shopName: string;
  shopOwner: string;
  shopAddress: string;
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

