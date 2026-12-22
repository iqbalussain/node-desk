import { formatSupabaseError, getSupabaseConfigError, supabase } from '../lib/supabase';
import { logAuditEvent } from './auditService';
import { exportRowsToCsv } from './reportService';

export interface BackupSummary {
  filename: string;
  sizeBytes: number;
  createdAt: string;
  counts: Record<string, number>;
}

export interface RestoreSummary {
  filename: string;
  sourceCompany: string;
  exportedAt: string;
  restoredTables: Record<string, number>;
  totalRestored: number;
}

// Binary .ndb envelope specification:
// [0..14]  ASCII magic header: "NDERP_BACKUP_V1" (15 bytes)
// [15]     Format version byte: 0x01 (1 byte)
// [16..31] Random PBKDF2 salt (16 bytes)
// [32..43] Random AES-256-GCM IV (12 bytes)
// [44..75] SHA-256 integrity checksum over (magic + version + salt + iv + ciphertext) (32 bytes)
// [76..]   AES-256-GCM ciphertext + auth tag
const MAGIC_TEXT = 'NDERP_BACKUP_V1';
const FORMAT_VERSION = 0x01;
const SALT_LEN = 16;
const IV_LEN = 12;
const CHECKSUM_LEN = 32;
const HEADER_LEN = MAGIC_TEXT.length + 1 + SALT_LEN + IV_LEN + CHECKSUM_LEN; // 76 bytes
const DEFAULT_PASSPHRASE = 'AmityNode::NodeDeskERP::AES256GCM::V1';
const CORRUPT_ERROR = 'Invalid or corrupted Node Desk backup file.';

const BACKUP_TABLES = [
  'companies',
  'company_members',
  'ledger_groups',
  'ledgers',
  'stock_groups',
  'units_of_measure',
  'godowns',
  'item_masters',
  'vouchers',
  'voucher_entries',
  'bill_allocations',
  'quotations',
  'quotation_items',
  'delivery_orders',
  'delivery_order_items',
  'tax_invoices',
  'tax_invoice_items',
  'audit_logs',
] as const;

// Safe restoration order (parents before children)
const RESTORE_ORDER = [
  'ledger_groups',
  'ledgers',
  'stock_groups',
  'units_of_measure',
  'godowns',
  'item_masters',
  'quotations',
  'quotation_items',
  'delivery_orders',
  'delivery_order_items',
  'vouchers',
  'voucher_entries',
  'tax_invoices',
  'tax_invoice_items',
  'bill_allocations',
] as const;

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function concatBytes(chunks: Uint8Array[]): Uint8Array {
  const total = chunks.reduce((acc, c) => acc + c.byteLength, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.byteLength;
  }
  return out;
}

function bytesEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.byteLength !== b.byteLength) return false;
  let diff = 0;
  for (let i = 0; i < a.byteLength; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

async function deriveAesKey(passphrase: string, salt: Uint8Array): Promise<CryptoKey> {
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    encoder.encode(passphrase || DEFAULT_PASSPHRASE),
    { name: 'PBKDF2' },
    false,
    ['deriveKey']
  );

  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: salt as BufferSource,
      iterations: 120000,
      hash: 'SHA-256',
    },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

async function computeChecksum(
  prefix: Uint8Array,
  ciphertext: Uint8Array
): Promise<Uint8Array> {
  const combined = concatBytes([prefix, ciphertext]);
  const digest = await crypto.subtle.digest('SHA-256', combined as BufferSource);
  return new Uint8Array(digest);
}

async function encryptPayloadToNdb(
  jsonText: string,
  passphrase?: string
): Promise<Uint8Array> {
  const magic = encoder.encode(MAGIC_TEXT);
  const version = new Uint8Array([FORMAT_VERSION]);
  const salt = crypto.getRandomValues(new Uint8Array(SALT_LEN));
  const iv = crypto.getRandomValues(new Uint8Array(IV_LEN));

  const key = await deriveAesKey(passphrase?.trim() || DEFAULT_PASSPHRASE, salt);
  const plainBytes = encoder.encode(jsonText);
  const cipherBuffer = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: iv as BufferSource },
    key,
    plainBytes as BufferSource
  );
  const ciphertext = new Uint8Array(cipherBuffer);
  const prefix = concatBytes([magic, version, salt, iv]);
  const checksum = await computeChecksum(prefix, ciphertext);

  return concatBytes([prefix, checksum, ciphertext]);
}

async function decryptAndVerifyNdb(
  rawBytes: Uint8Array,
  passphrase?: string
): Promise<{ jsonText: string | null; error: string | null }> {
  if (rawBytes.byteLength < HEADER_LEN + 16) {
    return { jsonText: null, error: CORRUPT_ERROR };
  }

  const magicEnd = MAGIC_TEXT.length;
  const magicBytes = rawBytes.slice(0, magicEnd);
  const magicStr = decoder.decode(magicBytes);
  if (magicStr !== MAGIC_TEXT) {
    return { jsonText: null, error: CORRUPT_ERROR };
  }

  const version = rawBytes[magicEnd];
  if (version !== FORMAT_VERSION) {
    return { jsonText: null, error: CORRUPT_ERROR };
  }

  const saltStart = magicEnd + 1;
  const ivStart = saltStart + SALT_LEN;
  const checksumStart = ivStart + IV_LEN;
  const cipherStart = checksumStart + CHECKSUM_LEN;

  const salt = rawBytes.slice(saltStart, ivStart);
  const iv = rawBytes.slice(ivStart, checksumStart);
  const storedChecksum = rawBytes.slice(checksumStart, cipherStart);
  const ciphertext = rawBytes.slice(cipherStart);

  // Verify SHA-256 integrity checksum before decryption (catches any 1-byte modification)
  const prefix = rawBytes.slice(0, checksumStart);
  const expectedChecksum = await computeChecksum(prefix, ciphertext);
  if (!bytesEqual(storedChecksum, expectedChecksum)) {
    return { jsonText: null, error: CORRUPT_ERROR };
  }

  // Decrypt using AES-256-GCM (auth tag also guarantees tamper-proof integrity)
  try {
    const key = await deriveAesKey(passphrase?.trim() || DEFAULT_PASSPHRASE, salt);
    const plainBuffer = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: iv as BufferSource },
      key,
      ciphertext as BufferSource
    );
    return { jsonText: decoder.decode(plainBuffer), error: null };
  } catch {
    return { jsonText: null, error: CORRUPT_ERROR };
  }
}

export async function exportCompanyBackupNdb(
  companyName: string,
  passphrase?: string
): Promise<{ data: BackupSummary | null; error: string | null }> {
  const cfgErr = getSupabaseConfigError();
  if (cfgErr || !supabase) return { data: null, error: cfgErr };

  const snapshot: Record<string, unknown> = {
    meta: {
      app: 'Node Desk ERP',
      format: MAGIC_TEXT,
      version: FORMAT_VERSION,
      company: companyName,
      exported_at: new Date().toISOString(),
      currency: 'OMR',
      vat_jurisdiction: 'Sultanate of Oman (5%)',
      encrypted: true,
      cipher: 'AES-256-GCM',
    },
    tables: {} as Record<string, unknown[]>,
  };

  const counts: Record<string, number> = {};
  const tablesObj = snapshot.tables as Record<string, unknown[]>;

  try {
    const results = await Promise.all(
      BACKUP_TABLES.map(async (tbl) => {
        const { data, error } = await supabase!.from(tbl).select('*');
        if (error) throw error;
        return { tbl, rows: data || [] };
      })
    );

    results.forEach(({ tbl, rows }) => {
      tablesObj[tbl] = rows;
      counts[tbl] = rows.length;
    });
  } catch (err) {
    return {
      data: null,
      error: formatSupabaseError(err as { message?: string; code?: string }),
    };
  }

  const json = JSON.stringify(snapshot);
  const ndbBytes = await encryptPayloadToNdb(json, passphrase);
  const blob = new Blob([ndbBytes as BlobPart], { type: 'application/octet-stream' });

  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const slug = companyName.replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_|_$/g, '');
  const filename = `NodeDesk_${slug}_Backup_${stamp}.ndb`;

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);

  const totalRows = Object.values(counts).reduce((a, b) => a + b, 0);
  await logAuditEvent(companyName, {
    action: 'Created',
    entity_type: 'backup_ndb',
    entity_ref: filename,
    summary: `Exported encrypted .ndb backup (${totalRows} records, AES-256-GCM + SHA-256)`,
    after_data: counts,
  });

  return {
    data: {
      filename,
      sizeBytes: blob.size,
      createdAt: new Date().toLocaleString('en-US'),
      counts,
    },
    error: null,
  };
}

export async function restoreCompanyBackupNdb(
  file: File,
  activeCompanyName: string,
  isSubscriptionActive: boolean,
  passphrase?: string
): Promise<{ data: RestoreSummary | null; error: string | null }> {
  if (!isSubscriptionActive) {
    return {
      data: null,
      error:
        'SUBSCRIPTION_EXPIRED: Account is locked. Please renew your Amity Node subscription to restore backups.',
    };
  }

  if (!file.name.toLowerCase().endsWith('.ndb')) {
    return { data: null, error: CORRUPT_ERROR };
  }

  const cfgErr = getSupabaseConfigError();
  if (cfgErr || !supabase) return { data: null, error: cfgErr };

  let rawBytes: Uint8Array;
  try {
    rawBytes = new Uint8Array(await file.arrayBuffer());
  } catch {
    return { data: null, error: CORRUPT_ERROR };
  }

  const decrypted = await decryptAndVerifyNdb(rawBytes, passphrase);
  if (decrypted.error || !decrypted.jsonText) {
    return { data: null, error: CORRUPT_ERROR };
  }

  let parsed: {
    meta?: { app?: string; company?: string; exported_at?: string };
    tables?: Record<string, Array<Record<string, unknown>>>;
  };

  try {
    parsed = JSON.parse(decrypted.jsonText);
  } catch {
    return { data: null, error: CORRUPT_ERROR };
  }

  if (parsed?.meta?.app !== 'Node Desk ERP' || !parsed.tables || typeof parsed.tables !== 'object') {
    return { data: null, error: CORRUPT_ERROR };
  }

  const restoredTables: Record<string, number> = {};
  let totalRestored = 0;

  try {
    for (const tbl of RESTORE_ORDER) {
      const rows = parsed.tables[tbl];
      if (!Array.isArray(rows) || rows.length === 0) continue;

      const { error } = await supabase
        .from(tbl)
        .upsert(rows, { onConflict: 'id' });

      if (error) {
        return {
          data: null,
          error: formatSupabaseError(error),
        };
      }
      restoredTables[tbl] = rows.length;
      totalRestored += rows.length;
    }
  } catch (err) {
    return {
      data: null,
      error: formatSupabaseError(err as { message?: string; code?: string }),
    };
  }

  await logAuditEvent(activeCompanyName, {
    action: 'Modified',
    entity_type: 'restore_ndb',
    entity_ref: file.name,
    summary: `Restored encrypted .ndb backup "${file.name}" (${totalRestored} records verified)`,
    after_data: restoredTables,
  });

  return {
    data: {
      filename: file.name,
      sourceCompany: parsed.meta.company || activeCompanyName,
      exportedAt: parsed.meta.exported_at || 'Unknown',
      restoredTables,
      totalRestored,
    },
    error: null,
  };
}

export async function exportCompanyBackupCsv(
  companyName: string
): Promise<{ error: string | null; count: number }> {
  const cfgErr = getSupabaseConfigError();
  if (cfgErr || !supabase) return { error: cfgErr, count: 0 };

  const [ledgersRes, itemsRes, vouchersRes, invoicesRes] = await Promise.all([
    supabase.from('ledgers').select('name, group_name, nature, opening_balance, opening_drcr'),
    supabase
      .from('item_masters')
      .select('sku, name, stock_group, uom, sales_rate, purchase_cost, opening_qty, vat_rate'),
    supabase
      .from('vouchers')
      .select('voucher_no, voucher_type, voucher_date, party_name, project_name, total_debit, total_credit, vat_amount, status'),
    supabase
      .from('tax_invoices')
      .select('invoice_no, invoice_date, customer_name, subtotal_ex_vat, vat_amount, grand_total, paid_amount, status'),
  ]);

  const firstErr =
    ledgersRes.error || itemsRes.error || vouchersRes.error || invoicesRes.error;
  if (firstErr) return { error: formatSupabaseError(firstErr), count: 0 };

  const stamp = new Date().toISOString().slice(0, 10);

  if (ledgersRes.data) {
    exportRowsToCsv(
      `NodeDesk_Ledgers_${stamp}.csv`,
      ['Name', 'Group', 'Nature', 'Opening Balance', 'Dr/Cr'],
      ledgersRes.data.map((r) => [r.name, r.group_name, r.nature, r.opening_balance, r.opening_drcr])
    );
  }
  if (itemsRes.data) {
    exportRowsToCsv(
      `NodeDesk_Items_${stamp}.csv`,
      ['SKU', 'Name', 'Group', 'UOM', 'Sales Rate', 'Purchase Cost', 'Opening Qty', 'VAT %'],
      itemsRes.data.map((r) => [
        r.sku,
        r.name,
        r.stock_group,
        r.uom,
        r.sales_rate,
        r.purchase_cost,
        r.opening_qty,
        r.vat_rate,
      ])
    );
  }
  if (vouchersRes.data) {
    exportRowsToCsv(
      `NodeDesk_Vouchers_${stamp}.csv`,
      ['Voucher #', 'Type', 'Date', 'Party', 'Project', 'Total Debit', 'Total Credit', 'VAT', 'Status'],
      vouchersRes.data.map((r) => [
        r.voucher_no,
        r.voucher_type,
        r.voucher_date,
        r.party_name || '',
        r.project_name || '',
        r.total_debit,
        r.total_credit,
        r.vat_amount,
        r.status,
      ])
    );
  }
  if (invoicesRes.data) {
    exportRowsToCsv(
      `NodeDesk_TaxInvoices_${stamp}.csv`,
      ['Invoice #', 'Date', 'Customer', 'Subtotal ex-VAT', 'VAT 5%', 'Grand Total', 'Paid', 'Status'],
      invoicesRes.data.map((r) => [
        r.invoice_no,
        r.invoice_date,
        r.customer_name || '',
        r.subtotal_ex_vat,
        r.vat_amount,
        r.grand_total,
        r.paid_amount,
        r.status,
      ])
    );
  }

  const totalRows =
    (ledgersRes.data?.length || 0) +
    (itemsRes.data?.length || 0) +
    (vouchersRes.data?.length || 0) +
    (invoicesRes.data?.length || 0);

  await logAuditEvent(companyName, {
    action: 'Created',
    entity_type: 'backup_csv',
    entity_ref: `CSV_Bundle_${stamp}`,
    summary: `Exported CSV backup bundle (${totalRows} records across 4 core files)`,
  });

  return { error: null, count: totalRows };
}
