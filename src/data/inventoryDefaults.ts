import type {
  GodownRecord,
  ItemMasterRecord,
  StockGroupRecord,
  UomRecord,
} from '../services/mastersService';

export const DEFAULT_STOCK_GROUPS: StockGroupRecord[] = [
  { id: 'sg-1', name: 'Structural Steel & Rebar', description: 'Rebar, H-beams, and structural steel' },
  { id: 'sg-2', name: 'Cement & Aggregates', description: 'OPC cement, sand, and crushed aggregate' },
  { id: 'sg-3', name: 'MEP & Electrical', description: 'Cables, conduits, switchgear, and plumbing' },
  { id: 'sg-4', name: 'Finishing Materials', description: 'Tiles, paint, gypsum, and joinery' },
  { id: 'sg-5', name: 'Site Hardware', description: 'Scaffolding couplers, fasteners, and tools' },
  { id: 'sg-6', name: 'Site Subcontract Labour', description: 'Civil and MEP labour services' },
];

export const DEFAULT_GODOWNS: GodownRecord[] = [
  { id: 'gd-1', name: 'Ghala Main Yard', location: 'Muscat, Oman', is_default: true },
  { id: 'gd-2', name: 'Sohar Freezone Depot', location: 'Sohar, Oman', is_default: false },
  { id: 'gd-3', name: 'Al Khoudh Site Store', location: 'Al Khoudh, Muscat', is_default: false },
];

export const DEFAULT_UOMS: UomRecord[] = [
  { id: 'uom-1', symbol: 'Ton', formal_name: 'Metric Ton', decimal_places: 3 },
  { id: 'uom-2', symbol: 'Bag', formal_name: '50kg Bag', decimal_places: 0 },
  { id: 'uom-3', symbol: 'Box', formal_name: 'Standard Box', decimal_places: 0 },
  { id: 'uom-4', symbol: 'Pcs', formal_name: 'Pieces', decimal_places: 0 },
  { id: 'uom-5', symbol: 'Days', formal_name: 'Man-Days', decimal_places: 2 },
  { id: 'uom-6', symbol: 'Hrs', formal_name: 'Hours', decimal_places: 2 },
  { id: 'uom-7', symbol: 'Job', formal_name: 'Lump Sum Job', decimal_places: 0 },
];

export const DEFAULT_ITEMS: ItemMasterRecord[] = [
  {
    id: 'local-mat-1042',
    item_type: 'goods',
    sku: 'MAT-1042',
    name: 'OPC Cement (50kg Bag)',
    stock_group: 'Cement & Aggregates',
    uom: 'Bag',
    default_godown_name: 'Ghala Main Yard',
    sales_rate: 1.85,
    purchase_cost: 1.62,
    sales_ledger_name: '4010 · Construction Material Sales',
    purchase_ledger_name: '5010 · Direct Material Purchases',
    is_taxable: true,
    tax_treatment: 'standard',
    vat_rate: 5,
    opening_qty: 1480,
    opening_rate: 1.62,
    reorder_level: 500,
    transaction_count: 3,
  },
  {
    id: 'local-stl-2016',
    item_type: 'goods',
    sku: 'STL-2016',
    name: 'Deformed Steel Rebar 16mm',
    stock_group: 'Structural Steel & Rebar',
    uom: 'Ton',
    default_godown_name: 'Sohar Freezone Depot',
    sales_rate: 285.0,
    purchase_cost: 268.0,
    sales_ledger_name: '4010 · Construction Material Sales',
    purchase_ledger_name: '5010 · Direct Material Purchases',
    is_taxable: true,
    tax_treatment: 'standard',
    vat_rate: 5,
    opening_qty: 24.5,
    opening_rate: 268.0,
    reorder_level: 10,
    transaction_count: 2,
  },
  {
    id: 'local-mep-3104',
    item_type: 'goods',
    sku: 'MEP-3104',
    name: 'Armoured Copper Cable 4C x 16mm',
    stock_group: 'MEP & Electrical',
    uom: 'Box',
    default_godown_name: 'Al Khoudh Site Store',
    sales_rate: 165.0,
    purchase_cost: 145.0,
    sales_ledger_name: '4010 · Construction Material Sales',
    purchase_ledger_name: '5010 · Direct Material Purchases',
    is_taxable: true,
    tax_treatment: 'standard',
    vat_rate: 5,
    opening_qty: 6,
    opening_rate: 145.0,
    reorder_level: 15,
    transaction_count: 1,
  },
  {
    id: 'local-fin-4088',
    item_type: 'goods',
    sku: 'FIN-4088',
    name: 'Porcelain Floor Tile 60x60cm',
    stock_group: 'Finishing Materials',
    uom: 'Box',
    default_godown_name: 'Ghala Main Yard',
    sales_rate: 8.5,
    purchase_cost: 6.4,
    sales_ledger_name: '4010 · Construction Material Sales',
    purchase_ledger_name: '5010 · Direct Material Purchases',
    is_taxable: true,
    tax_treatment: 'standard',
    vat_rate: 5,
    opening_qty: 420,
    opening_rate: 6.4,
    reorder_level: 100,
    transaction_count: 0,
  },
  {
    id: 'local-hdw-5012',
    item_type: 'goods',
    sku: 'HDW-5012',
    name: 'Heavy-Duty Scaffolding Coupler',
    stock_group: 'Site Hardware',
    uom: 'Pcs',
    default_godown_name: 'Al Khoudh Site Store',
    sales_rate: 2.85,
    purchase_cost: 2.15,
    sales_ledger_name: '4010 · Construction Material Sales',
    purchase_ledger_name: '5010 · Direct Material Purchases',
    is_taxable: true,
    tax_treatment: 'standard',
    vat_rate: 5,
    opening_qty: 18,
    opening_rate: 2.15,
    reorder_level: 50,
    transaction_count: 0,
  },
];

const LS_KEYS = {
  items: 'nodedesk.local.items.v1',
  groups: 'nodedesk.local.groups.v1',
  godowns: 'nodedesk.local.godowns.v1',
  uoms: 'nodedesk.local.uoms.v1',
};

function readLocal<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeLocal<T>(key: string, value: T): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore storage quota errors
  }
}

export const localInventoryStore = {
  getItems: () => readLocal<ItemMasterRecord[]>(LS_KEYS.items, DEFAULT_ITEMS),
  setItems: (items: ItemMasterRecord[]) => writeLocal(LS_KEYS.items, items),
  getGroups: () => readLocal<StockGroupRecord[]>(LS_KEYS.groups, DEFAULT_STOCK_GROUPS),
  setGroups: (groups: StockGroupRecord[]) => writeLocal(LS_KEYS.groups, groups),
  getGodowns: () => readLocal<GodownRecord[]>(LS_KEYS.godowns, DEFAULT_GODOWNS),
  setGodowns: (godowns: GodownRecord[]) => writeLocal(LS_KEYS.godowns, godowns),
  getUoms: () => readLocal<UomRecord[]>(LS_KEYS.uoms, DEFAULT_UOMS),
  setUoms: (uoms: UomRecord[]) => writeLocal(LS_KEYS.uoms, uoms),
};
