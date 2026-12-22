export type DockCategory =
  | 'overview'
  | 'sales'
  | 'purchases'
  | 'banking'
  | 'masters'
  | 'reports'
  | 'system'
  | 'none';

export interface ScreenRoute {
  path: string;
  title: string;
  shortTitle: string;
  category: DockCategory;
  shortcut?: string;
  icon: string;
  description: string;
}

export const SCREEN_ROUTES: ScreenRoute[] = [
  { path: '/', title: 'Executive Gateway Dashboard', shortTitle: 'Dashboard', category: 'overview', icon: 'dashboard', description: 'Real-time liquidity, project profitability, and Oman 5% VAT position' },
  { path: '/document-chain', title: 'Document Chain (Quotation → DO → Tax Invoice)', shortTitle: 'Tax Invoices (F8)', category: 'sales', shortcut: 'F8', icon: 'receipt_long', description: 'Quotation to Delivery Order to Oman 5% VAT Tax Invoice workflow' },
  { path: '/quotations', title: 'Quotation Creation & PDF Share', shortTitle: 'Quotations', category: 'sales', shortcut: 'QT', icon: 'request_quote', description: 'Create sales quotations with Oman 5% VAT and instant PDF/WhatsApp share' },
  { path: '/delivery-notes', title: 'Delivery Note (DO) Dispatch', shortTitle: 'Delivery Notes (DO)', category: 'sales', shortcut: 'DO', icon: 'local_shipping', description: 'Site material dispatch, godown stock deduction, and signed DO receipt' },
  { path: '/company-launcher', title: 'Company Launcher & Create Company', shortTitle: 'Company Launcher', category: 'overview', shortcut: 'F3', icon: 'apartment', description: 'Switch active company workspace or create a new Oman VAT-ready entity' },
  { path: '/apps', title: 'Node Desk ERP — Applications', shortTitle: 'Applications', category: 'none', icon: 'apps', description: 'All 24 ERP modules launcher grid with category filters and search' },
  { path: '/company-features', title: 'Company Feature Configuration (F11)', shortTitle: 'Company Features', category: 'system', shortcut: 'F11', icon: 'tune', description: 'Accounting, inventory, Oman 5% VAT, print templates, and theme configuration' },
  { path: '/credit-debit-note', title: 'Credit Note & Debit Note', shortTitle: 'Credit & Debit Notes', category: 'sales', shortcut: 'CN/DN', icon: 'assignment_return', description: 'Sales returns, purchase returns, and Oman VAT tax adjustment notes' },
  { path: '/voucher-entry', title: 'Universal Double-Entry Voucher (F4–F9)', shortTitle: 'Double-Entry Voucher', category: 'banking', shortcut: 'F5', icon: 'edit_document', description: 'Contra (F4), Payment (F5), Receipt (F6), and Journal (F7) double-entry posting' },
  { path: '/purchase-bill', title: 'Purchase Bill & Expenses (F9)', shortTitle: 'Purchase Bills', category: 'purchases', shortcut: 'F9', icon: 'shopping_bag', description: 'Supplier tax invoices, input VAT claims, and direct site expenses' },
  { path: '/receipt-voucher', title: 'Receipt Voucher (F6)', shortTitle: 'Receipt Voucher', category: 'banking', shortcut: 'F6', icon: 'call_received', description: 'Customer collections, bill-by-bill invoice allocation, and bank/cash deposit' },
  { path: '/bank-reconciliation', title: 'Bank Reconciliation Statement (BRS)', shortTitle: 'Bank Reconciliation', category: 'banking', icon: 'account_balance', description: 'Bank Muscat statement matching, bank date entry, and unpresented cheque tracking' },
  { path: '/day-book', title: 'Day Book & Voucher Register', shortTitle: 'Day Book', category: 'reports', icon: 'menu_book', description: 'Chronological daily voucher register with type filters and party SOA' },
  { path: '/masters-directory', title: 'Customers & Suppliers Directory', shortTitle: 'Customers & Suppliers', category: 'masters', icon: 'groups', description: 'Oman VAT TRN profiles, credit limits, and live Dr/Cr ledger balances' },
  { path: '/project-costing', title: 'Project-Wise Costing & Profitability', shortTitle: 'Project Costing', category: 'reports', icon: 'engineering', description: 'Ex-VAT revenue, material, labour, and overhead tracking across sites' },
  { path: '/chart-of-accounts', title: 'Chart of Accounts (Groups & Ledgers)', shortTitle: 'Chart of Accounts', category: 'masters', icon: 'account_tree', description: 'Hierarchical double-entry ledger tree with live OMR closing balances' },
  { path: '/items-stock', title: 'Items, Stock & Godowns', shortTitle: 'Items & Stock', category: 'masters', icon: 'inventory_2', description: 'Warehouse inventory valuation, reorder alerts, and godown transfers' },
  { path: '/ledger-statement', title: 'Party & Ledger Statement (SOA & Aging)', shortTitle: 'Party SOA', category: 'reports', icon: 'fact_check', description: 'Running balance, bill-wise aging buckets, and shareable SOA in OMR' },
  { path: '/item-master', title: 'Create / Edit Item & Service Master', shortTitle: 'Create Item', category: 'masters', shortcut: 'Alt+C', icon: 'add_box', description: 'Configure stock item or labour service, ledger mapping, and 5% VAT rules' },
  { path: '/vat-reports', title: 'VAT Filing & Financial Reports', shortTitle: 'Oman 5% VAT Filing', category: 'reports', icon: 'percent', description: 'Oman Tax Authority 5% VAT return summary, Output vs Input VAT, and locking' },
  { path: '/financial-reports', title: 'Financial Reports Hub', shortTitle: 'Financial Reports', category: 'reports', icon: 'bar_chart', description: 'Trial Balance, split T-format Profit & Loss, Balance Sheet, and Aging' },
  { path: '/users-audit', title: 'Users, Roles (RBAC) & Audit Log', shortTitle: 'Users & Audit', category: 'system', icon: 'admin_panel_settings', description: 'Role-based permissions matrix and immutable voucher diff audit trail' },
  { path: '/backup-sync', title: 'Data Backup, Cloud Sync & Migration', shortTitle: 'Backup & Sync', category: 'system', icon: 'cloud_sync', description: 'SQLite WAL sync, AES-256 .zip backups, and Tally XML / Excel migration' },
  { path: '/voucher-registers', title: 'Voucher Registers Hub', shortTitle: 'Voucher Registers', category: 'reports', icon: 'table_chart', description: 'Sales, Purchase, Receipt, and Payment registers with drill-down drawer' },
];
