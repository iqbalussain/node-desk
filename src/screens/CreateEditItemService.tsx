import React, { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { AppShell } from '../components/AppShell';
import { useAppState } from '../context/AppContext';
import { localInventoryStore } from '../data/inventoryDefaults';
import {
  createGodown,
  createStockGroup,
  createUom,
  deleteItemMaster,
  fetchGodowns,
  fetchStockGroups,
  fetchUoms,
  saveItemMaster,
  type GodownRecord,
  type ItemMasterRecord,
  type StockGroupRecord,
  type UomRecord,
} from '../services/mastersService';

type ItemType = 'goods' | 'service';
type TaxTreatment = 'standard' | 'zero' | 'exempt';
type QuickModalKind = 'group' | 'uom' | 'godown' | null;

const fmtOMR = (n: number) =>
  n.toLocaleString('en-US', { minimumFractionDigits: 3, maximumFractionDigits: 3 });

export const CreateEditItemService: React.FC = () => {
  const { activeCompany } = useAppState();
  const navigate = useNavigate();
  const location = useLocation();
  const editItem = (location.state as { editItem?: ItemMasterRecord } | null)?.editItem;
  const isEditMode = Boolean(editItem);

  const [stockGroups, setStockGroups] = useState<StockGroupRecord[]>(() =>
    localInventoryStore.getGroups()
  );
  const [godowns, setGodowns] = useState<GodownRecord[]>(() => localInventoryStore.getGodowns());
  const [uoms, setUoms] = useState<UomRecord[]>(() => localInventoryStore.getUoms());

  const [itemType, setItemType] = useState<ItemType>(editItem?.item_type ?? 'goods');
  const [name, setName] = useState(editItem?.name ?? '');
  const [sku, setSku] = useState(editItem?.sku ?? '');
  const [stockGroup, setStockGroup] = useState(
    editItem?.stock_group ?? 'Structural Steel & Rebar'
  );
  const [uom, setUom] = useState(editItem?.uom ?? 'Ton');
  const [godown, setGodown] = useState(editItem?.default_godown_name ?? 'Ghala Main Yard');
  const [taxable, setTaxable] = useState(editItem?.is_taxable ?? true);
  const [treatment, setTreatment] = useState<TaxTreatment>(editItem?.tax_treatment ?? 'standard');

  // Optional / Advanced fields (blank/0 allowed; collapsed by default on creation)
  const [showOptional, setShowOptional] = useState(isEditMode);
  const [salesRate, setSalesRate] = useState(
    editItem && editItem.sales_rate > 0 ? editItem.sales_rate.toFixed(3) : ''
  );
  const [purchaseCost, setPurchaseCost] = useState(
    editItem && editItem.purchase_cost > 0 ? editItem.purchase_cost.toFixed(3) : ''
  );
  const [salesLedger, setSalesLedger] = useState(
    editItem?.sales_ledger_name ?? '4010 · Construction Material Sales'
  );
  const [purchaseLedger, setPurchaseLedger] = useState(
    editItem?.purchase_ledger_name ?? '5010 · Direct Material Purchases'
  );
  const [openQty, setOpenQty] = useState(editItem?.opening_qty ?? 0);
  const [openRate, setOpenRate] = useState(editItem?.opening_rate ?? 0);
  const [reorderLevel, setReorderLevel] = useState(editItem?.reorder_level ?? 0);

  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [toast, setToast] = useState<{ tone: 'success' | 'warning' | 'error'; text: string } | null>(
    null
  );
  const [dataSource, setDataSource] = useState<'supabase' | 'local'>('local');

  // Quick-create modal state for Item Group / UOM / Godown
  const [quickModal, setQuickModal] = useState<QuickModalKind>(null);
  const [quickPrimary, setQuickPrimary] = useState('');
  const [quickSecondary, setQuickSecondary] = useState('');
  const [quickDecimals, setQuickDecimals] = useState('3');
  const [quickSaving, setQuickSaving] = useState(false);

  useEffect(() => {
    let active = true;
    (async () => {
      const [gRes, gdRes, uRes] = await Promise.all([
        fetchStockGroups(activeCompany),
        fetchGodowns(activeCompany),
        fetchUoms(activeCompany),
      ]);
      if (!active) return;

      if (gRes.source === 'supabase' && gRes.data && gRes.data.length > 0) {
        setStockGroups(gRes.data);
        setDataSource('supabase');
      }
      if (gdRes.source === 'supabase' && gdRes.data && gdRes.data.length > 0) {
        setGodowns(gdRes.data);
        setDataSource('supabase');
      }
      if (uRes.source === 'supabase' && uRes.data && uRes.data.length > 0) {
        setUoms(uRes.data);
        setDataSource('supabase');
      }
    })();
    return () => {
      active = false;
    };
  }, [activeCompany]);

  const openValue = useMemo(() => fmtOMR(openQty * openRate), [openQty, openRate]);

  const handleToggleTaxable = () => {
    setTaxable((prev) => {
      const next = !prev;
      if (!next) setTreatment('exempt');
      else setTreatment('standard');
      return next;
    });
  };

  const openQuickModal = (kind: QuickModalKind) => {
    setQuickModal(kind);
    setQuickPrimary('');
    setQuickSecondary('');
    setQuickDecimals('3');
  };

  const handleQuickCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const label = quickPrimary.trim();
    if (!label || !quickModal) return;

    setQuickSaving(true);
    try {
      if (quickModal === 'group') {
        const res = await createStockGroup(activeCompany, label, quickSecondary);
        const created: StockGroupRecord = res.data ?? {
          id: `sg-${Date.now()}`,
          name: label,
          description: quickSecondary.trim() || null,
        };
        setStockGroups((prev) => {
          const next = prev.some((g) => g.name.toLowerCase() === created.name.toLowerCase())
            ? prev
            : [...prev, created];
          localInventoryStore.setGroups(next);
          return next;
        });
        setStockGroup(created.name);
        setToast(
          res.error
            ? { tone: 'warning', text: `Item Group "${created.name}" added locally. (${res.error})` }
            : { tone: 'success', text: `Item Group "${created.name}" saved.` }
        );
      } else if (quickModal === 'godown') {
        const res = await createGodown(activeCompany, label, quickSecondary);
        const created: GodownRecord = res.data ?? {
          id: `gd-${Date.now()}`,
          name: label,
          location: quickSecondary.trim() || null,
        };
        setGodowns((prev) => {
          const next = prev.some((g) => g.name.toLowerCase() === created.name.toLowerCase())
            ? prev
            : [...prev, created];
          localInventoryStore.setGodowns(next);
          return next;
        });
        setGodown(created.name);
        setToast(
          res.error
            ? { tone: 'warning', text: `Godown "${created.name}" added locally. (${res.error})` }
            : { tone: 'success', text: `Godown "${created.name}" saved.` }
        );
      } else if (quickModal === 'uom') {
        const dec = Math.max(0, Math.min(4, parseInt(quickDecimals, 10) || 0));
        const res = await createUom(activeCompany, label, quickSecondary, dec);
        const created: UomRecord = res.data ?? {
          id: `uom-${Date.now()}`,
          symbol: label,
          formal_name: quickSecondary.trim() || null,
          decimal_places: dec,
        };
        setUoms((prev) => {
          const next = prev.some((u) => u.symbol.toLowerCase() === created.symbol.toLowerCase())
            ? prev
            : [...prev, created];
          localInventoryStore.setUoms(next);
          return next;
        });
        setUom(created.symbol);
        setToast(
          res.error
            ? { tone: 'warning', text: `Unit "${created.symbol}" added locally. (${res.error})` }
            : { tone: 'success', text: `Unit of Measure "${created.symbol}" saved.` }
        );
      }
      setQuickModal(null);
    } finally {
      setQuickSaving(false);
    }
  };

  const persistItem = async (createAnother: boolean) => {
    if (!name.trim()) {
      setToast({ tone: 'error', text: 'Please enter an Item / Service Name.' });
      return;
    }

    // SKU is optional — auto-generate a clean code if left blank
    const resolvedSku =
      sku.trim() ||
      `${itemType === 'service' ? 'SRV' : 'ITM'}-${Date.now().toString().slice(-6)}`;

    setSaving(true);
    const payload: Omit<ItemMasterRecord, 'company_id' | 'opening_value'> = {
      id: editItem?.id,
      item_type: itemType,
      sku: resolvedSku,
      name: name.trim(),
      stock_group: stockGroup,
      uom,
      default_godown_name: itemType === 'goods' ? godown : 'Service / N/A',
      sales_rate: parseFloat(salesRate.replace(/,/g, '')) || 0,
      purchase_cost: parseFloat(purchaseCost.replace(/,/g, '')) || 0,
      sales_ledger_name: salesLedger,
      purchase_ledger_name: purchaseLedger,
      is_taxable: taxable,
      tax_treatment: treatment,
      vat_rate: treatment === 'standard' ? 5 : 0,
      opening_qty: itemType === 'goods' ? openQty : 0,
      opening_rate: itemType === 'goods' ? openRate : 0,
      reorder_level: reorderLevel,
    };

    const res = await saveItemMaster(activeCompany, payload);

    const localItems = localInventoryStore.getItems();
    const recordToStore: ItemMasterRecord = res.data ?? {
      ...payload,
      id: editItem?.id ?? `local-${Date.now()}`,
      transaction_count: editItem?.transaction_count ?? 0,
    };
    const existsIdx = localItems.findIndex(
      (i) =>
        (editItem?.id && i.id === editItem.id) ||
        i.sku.toLowerCase() === recordToStore.sku.toLowerCase()
    );
    const updatedLocal =
      existsIdx >= 0
        ? localItems.map((it, idx) => (idx === existsIdx ? recordToStore : it))
        : [recordToStore, ...localItems];
    localInventoryStore.setItems(updatedLocal);

    setSaving(false);

    if (res.error) {
      if (createAnother) {
        setToast({
          tone: 'warning',
          text: `Saved "${payload.name}" (${payload.sku}) locally. ${res.error}`,
        });
        setName('');
        setSku('');
        setSalesRate('');
        setPurchaseCost('');
      } else {
        navigate('/items-stock', {
          state: {
            flash: {
              tone: 'warning',
              text: `Saved "${payload.name}" (${payload.sku}) locally. ${res.error}`,
            },
          },
        });
      }
      return;
    }

    if (createAnother) {
      setToast({
        tone: 'success',
        text: `Saved "${payload.name}" (${payload.sku}). Ready for next item.`,
      });
      setName('');
      setSku('');
      setSalesRate('');
      setPurchaseCost('');
      setOpenQty(0);
      setOpenRate(0);
    } else {
      navigate('/items-stock', {
        state: {
          flash: {
            tone: 'success',
            text: `${isEditMode ? 'Updated' : 'Created'} "${payload.name}" (${payload.sku}).`,
          },
        },
      });
    }
  };

  const handleDeleteCurrent = async () => {
    if (!editItem?.id) return;
    setDeleting(true);

    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      editItem.id
    );
    if (isUuid) {
      const res = await deleteItemMaster(editItem.id);
      setDeleting(false);
      if (res.error) {
        setToast({ tone: 'error', text: res.error });
        return;
      }
    } else {
      const txCount = editItem.transaction_count ?? 0;
      if (txCount > 0) {
        setDeleting(false);
        setToast({
          tone: 'error',
          text: `Cannot delete "${editItem.name}" (${editItem.sku}): ${txCount} linked transaction${
            txCount === 1 ? '' : 's'
          } exist against this item.`,
        });
        return;
      }
      setDeleting(false);
    }

    const remaining = localInventoryStore.getItems().filter((i) => i.id !== editItem.id);
    localInventoryStore.setItems(remaining);
    navigate('/items-stock', {
      state: {
        flash: {
          tone: 'success',
          text: `Deleted item "${editItem.name}" (${editItem.sku}).`,
        },
      },
    });
  };

  return (
    <AppShell activeCategory="masters">
      <main className="flex-1 min-w-0 p-3 md:p-gutter-xl pb-36 lg:pb-28">
        <div className="max-w-4xl mx-auto flex flex-col gap-gutter-lg">
          {/* Page Header & Segmented Item Type Toggle */}
          <div className="flex flex-wrap items-center justify-between gap-gutter-md pb-gutter-md border-b border-hairline-border/80">
            <div className="flex items-center gap-gutter-md">
              <Link
                to="/items-stock"
                aria-label="Back to Items and Stock"
                className="w-9 h-9 rounded bg-light-surface/80 backdrop-blur-md border border-hairline-border flex items-center justify-center text-light-on-surface-variant hover:text-light-on-surface hover:bg-light-surface transition-all duration-200"
              >
                <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                  arrow_back
                </span>
              </Link>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="font-headline text-headline-lg text-light-on-surface">
                    {isEditMode ? 'Edit Item / Service' : 'Create Item / Service (Alt+C)'}
                  </h1>
                  <span
                    className={`font-label text-label-sm px-2.5 py-0.5 rounded-full ${
                      dataSource === 'supabase'
                        ? 'bg-success-container text-on-success-container'
                        : 'bg-light-surface-container text-light-on-surface-variant'
                    }`}
                  >
                    {dataSource === 'supabase' ? 'Cloud Live' : 'Local Workspace'}
                  </span>
                </div>
                <p className="font-body text-body-sm text-light-on-surface-variant">
                  Quick setup: enter Name, Stock Group, UOM, Godown, and Oman 5% VAT rule. Rates can
                  be entered directly on Invoices &amp; Purchase Bills.
                </p>
              </div>
            </div>

            <div
              className="relative inline-flex p-1 rounded-lg bg-light-surface-container border border-hairline-border/80 shadow-inner"
              role="tablist"
              aria-label="Item Type"
            >
              <button
                type="button"
                role="tab"
                aria-selected={itemType === 'goods'}
                onClick={() => setItemType('goods')}
                className={`px-4 py-1.5 rounded-md font-label text-label-md transition-all duration-200 ease-out inline-flex items-center gap-1.5 ${
                  itemType === 'goods'
                    ? 'bg-light-surface text-light-primary shadow-sm'
                    : 'text-light-on-surface-variant hover:text-light-on-surface'
                }`}
              >
                <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                  inventory_2
                </span>
                <span>Physical Goods (Stock)</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={itemType === 'service'}
                onClick={() => setItemType('service')}
                className={`px-4 py-1.5 rounded-md font-label text-label-md transition-all duration-200 ease-out inline-flex items-center gap-1.5 ${
                  itemType === 'service'
                    ? 'bg-light-surface text-light-primary shadow-sm'
                    : 'text-light-on-surface-variant hover:text-light-on-surface'
                }`}
              >
                <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                  engineering
                </span>
                <span>Service / Labour</span>
              </button>
            </div>
          </div>

          {toast && (
            <div
              className={`px-gutter-lg py-gutter-sm rounded border border-hairline-border flex items-center justify-between gap-3 ${
                toast.tone === 'success'
                  ? 'bg-success-container text-on-success-container'
                  : toast.tone === 'error'
                  ? 'bg-light-error-container text-light-on-error-container'
                  : 'bg-warning-container text-on-warning-container'
              }`}
            >
              <span className="font-label text-label-md">{toast.text}</span>
              <button type="button" onClick={() => setToast(null)} aria-label="Dismiss message">
                <span className="material-symbols-outlined text-[16px]">close</span>
              </button>
            </div>
          )}

          {/* Core Essentials Card */}
          <section className="bg-light-surface/85 backdrop-blur-xl border border-hairline-border/80 rounded-md p-gutter-lg shadow-[0_4px_20px_rgba(0,0,0,0.04)] flex flex-col gap-gutter-md">
            <div className="flex items-center justify-between border-b border-hairline-border/70 pb-gutter-sm">
              <div className="flex items-center gap-2">
                <span className="w-7 h-7 rounded bg-light-primary-container text-light-on-primary-container flex items-center justify-center">
                  <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                    category
                  </span>
                </span>
                <h2 className="font-title text-title-sm text-light-on-surface">
                  Item / Service Details
                </h2>
              </div>
              <span className="font-label text-label-sm text-light-on-surface-variant">
                Fast Entry
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
              <label className="sm:col-span-2 flex flex-col gap-1">
                <span className="font-label text-label-md text-light-on-surface">
                  Item / Service Name <span className="text-light-error">*</span>
                </span>
                <input
                  type="text"
                  autoFocus
                  placeholder="e.g. Deformed Steel Rebar 16mm (12m)"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="rounded border border-hairline-border bg-light-surface px-3 py-2 text-body-md text-light-on-surface focus:outline-none focus:ring-2 focus:ring-apple-blue"
                />
              </label>

              <label className="flex flex-col gap-1">
                <span className="font-label text-label-md text-light-on-surface">
                  Item Code / SKU{' '}
                  <span className="text-body-sm text-light-on-surface-variant">(Optional)</span>
                </span>
                <input
                  type="text"
                  placeholder="Auto-generated if blank"
                  value={sku}
                  onChange={(e) => setSku(e.target.value)}
                  className="rounded border border-hairline-border bg-light-surface px-3 py-2 font-mono text-mono-sm text-light-on-surface focus:outline-none focus:ring-2 focus:ring-apple-blue"
                />
              </label>

              <div className="flex flex-col gap-1">
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="item-stock-group"
                    className="font-label text-label-md text-light-on-surface"
                  >
                    Stock Group
                  </label>
                  <button
                    type="button"
                    onClick={() => openQuickModal('group')}
                    className="font-label text-label-sm text-light-primary hover:underline inline-flex items-center gap-0.5"
                  >
                    <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
                      add
                    </span>
                    New Group
                  </button>
                </div>
                <select
                  id="item-stock-group"
                  value={stockGroup}
                  onChange={(e) => setStockGroup(e.target.value)}
                  className="rounded border border-hairline-border bg-light-surface px-3 py-2 text-body-md text-light-on-surface focus:outline-none focus:ring-2 focus:ring-apple-blue"
                >
                  {stockGroups.map((g) => (
                    <option key={g.id} value={g.name}>
                      {g.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-col gap-1">
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="item-uom"
                    className="font-label text-label-md text-light-on-surface"
                  >
                    Unit of Measure (UOM)
                  </label>
                  <button
                    type="button"
                    onClick={() => openQuickModal('uom')}
                    className="font-label text-label-sm text-light-primary hover:underline inline-flex items-center gap-0.5"
                  >
                    <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
                      add
                    </span>
                    New UOM
                  </button>
                </div>
                <select
                  id="item-uom"
                  value={uom}
                  onChange={(e) => setUom(e.target.value)}
                  className="rounded border border-hairline-border bg-light-surface px-3 py-2 text-body-md text-light-on-surface focus:outline-none focus:ring-2 focus:ring-apple-blue"
                >
                  {uoms.map((u) => (
                    <option key={u.id} value={u.symbol}>
                      {u.symbol}
                      {u.formal_name ? ` (${u.formal_name})` : ''}
                    </option>
                  ))}
                </select>
              </div>

              {itemType === 'goods' && (
                <div className="flex flex-col gap-1">
                  <div className="flex items-center justify-between">
                    <label
                      htmlFor="item-godown"
                      className="font-label text-label-md text-light-on-surface"
                    >
                      Default Godown
                    </label>
                    <button
                      type="button"
                      onClick={() => openQuickModal('godown')}
                      className="font-label text-label-sm text-light-primary hover:underline inline-flex items-center gap-0.5"
                    >
                      <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
                        add
                      </span>
                      New Godown
                    </button>
                  </div>
                  <select
                    id="item-godown"
                    value={godown}
                    onChange={(e) => setGodown(e.target.value)}
                    className="rounded border border-hairline-border bg-light-surface px-3 py-2 text-body-md text-light-on-surface focus:outline-none focus:ring-2 focus:ring-apple-blue"
                  >
                    {godowns.map((gd) => (
                      <option key={gd.id} value={gd.name}>
                        {gd.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>
          </section>

          {/* Taxation & VAT Rules */}
          <section className="bg-light-surface/90 backdrop-blur-xl border-2 border-apple-blue/35 rounded-md p-gutter-lg shadow-[0_6px_24px_rgba(0,122,255,0.08)] flex flex-col gap-gutter-md">
            <div className="flex flex-wrap items-center justify-between gap-gutter-md border-b border-hairline-border/70 pb-gutter-sm">
              <div className="flex items-center gap-2">
                <span className="w-8 h-8 rounded bg-light-primary text-light-on-primary flex items-center justify-center">
                  <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                    percent
                  </span>
                </span>
                <div>
                  <h2 className="font-title text-title-sm text-light-on-surface">
                    Taxation &amp; VAT Rules (Oman VAT 5%)
                  </h2>
                  <p className="font-body text-body-sm text-light-on-surface-variant">
                    Controls default tax calculation on Quotations, Invoices, and Purchase Bills.
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-3">
                <span className="font-label text-label-md text-light-on-surface">Is Taxable?</span>
                <button
                  type="button"
                  role="switch"
                  aria-label="Is Taxable"
                  aria-checked={taxable}
                  onClick={handleToggleTaxable}
                  className={`relative inline-flex h-7 w-14 items-center rounded-full transition-colors duration-200 focus:outline-none focus:ring-2 focus:ring-apple-blue ${
                    taxable ? 'bg-emerald-green' : 'bg-light-surface-container-highest'
                  }`}
                >
                  <span
                    className={`inline-block h-5 w-5 rounded-full bg-light-surface shadow transition-transform duration-200 ${
                      taxable ? 'translate-x-8' : 'translate-x-1'
                    }`}
                  />
                </button>
                <span
                  className={`font-label text-label-sm px-2.5 py-0.5 rounded-full ${
                    taxable
                      ? 'bg-success-container text-on-success-container'
                      : 'bg-light-surface-container text-light-on-surface-variant'
                  }`}
                >
                  {taxable ? 'ON · Taxable' : 'OFF · Non-Taxable'}
                </span>
              </div>
            </div>

            <div className="inline-flex flex-wrap p-1 rounded-lg bg-light-surface-container border border-hairline-border/80 w-fit" role="radiogroup" aria-label="Tax Treatment">
              {(
                [
                  ['standard', 'Standard 5% VAT'],
                  ['zero', 'Zero-Rated 0%'],
                  ['exempt', 'Exempt / Non-Taxable'],
                ] as Array<[TaxTreatment, string]>
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    setTreatment(id);
                    setTaxable(id !== 'exempt');
                  }}
                  className={`px-3.5 py-1.5 rounded-md font-label text-label-md transition-all duration-200 ${
                    treatment === id
                      ? 'bg-light-surface text-light-primary shadow-sm'
                      : 'text-light-on-surface-variant hover:text-light-on-surface'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </section>

          {/* Optional Collapsible Section: Default Rates, Ledger Mapping & Opening Stock */}
          <section className="bg-light-surface/80 backdrop-blur-xl border border-hairline-border/80 rounded-md overflow-hidden">
            <button
              type="button"
              onClick={() => setShowOptional((v) => !v)}
              aria-expanded={showOptional}
              className="w-full px-gutter-lg py-gutter-md flex items-center justify-between hover:bg-light-surface-container-low transition-colors text-left"
            >
              <div className="flex items-center gap-2">
                <span className="material-symbols-outlined text-[18px] text-light-on-surface-variant">
                  tune
                </span>
                <div>
                  <h2 className="font-title text-title-sm text-light-on-surface">
                    Optional: Default Rates, Ledger Mapping &amp; Opening Stock
                  </h2>
                  <p className="font-body text-body-sm text-light-on-surface-variant">
                    Leave blank/0 to enter actual customer/vendor rates directly on each Invoice or
                    Purchase Bill.
                  </p>
                </div>
              </div>
              <span className="material-symbols-outlined text-[20px] text-light-on-surface-variant">
                {showOptional ? 'expand_less' : 'expand_more'}
              </span>
            </button>

            {showOptional && (
              <div className="p-gutter-lg border-t border-hairline-border flex flex-col gap-gutter-md">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
                  <label className="flex flex-col gap-1">
                    <span className="font-label text-label-sm text-light-on-surface-variant">
                      Default Sales Rate (OMR, Optional)
                    </span>
                    <input
                      type="text"
                      placeholder="0.000"
                      value={salesRate}
                      onChange={(e) => setSalesRate(e.target.value)}
                      className="rounded border border-hairline-border bg-light-surface px-3 py-2 font-mono text-mono-sm tabular-nums text-right"
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="font-label text-label-sm text-light-on-surface-variant">
                      Default Purchase Cost (OMR, Optional)
                    </span>
                    <input
                      type="text"
                      placeholder="0.000"
                      value={purchaseCost}
                      onChange={(e) => setPurchaseCost(e.target.value)}
                      className="rounded border border-hairline-border bg-light-surface px-3 py-2 font-mono text-mono-sm tabular-nums text-right"
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="font-label text-label-sm text-light-on-surface-variant">
                      Default Sales Ledger
                    </span>
                    <select
                      value={salesLedger}
                      onChange={(e) => setSalesLedger(e.target.value)}
                      className="rounded border border-hairline-border bg-light-surface px-3 py-2 text-body-sm"
                    >
                      <option>4010 · Construction Material Sales</option>
                      <option>4020 · Subcontract &amp; Engineering Services</option>
                      <option>4030 · Equipment Rental Income</option>
                    </select>
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="font-label text-label-sm text-light-on-surface-variant">
                      Default Purchase / Expense Ledger
                    </span>
                    <select
                      value={purchaseLedger}
                      onChange={(e) => setPurchaseLedger(e.target.value)}
                      className="rounded border border-hairline-border bg-light-surface px-3 py-2 text-body-sm"
                    >
                      <option>5010 · Direct Material Purchases</option>
                      <option>5020 · Site Subcontractor Labour</option>
                      <option>5110 · Consumables &amp; Site Overhead</option>
                    </select>
                  </label>
                </div>

                {itemType === 'goods' && (
                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-gutter-md pt-gutter-sm border-t border-hairline-border/70">
                    <label className="flex flex-col gap-1">
                      <span className="font-label text-label-sm text-light-on-surface-variant">
                        Opening Qty ({uom})
                      </span>
                      <input
                        type="number" inputMode="decimal"
                        step="0.001"
                        value={openQty}
                        onChange={(e) => setOpenQty(parseFloat(e.target.value) || 0)}
                        className="rounded border border-hairline-border bg-light-surface px-3 py-2 font-mono text-mono-sm tabular-nums text-right"
                      />
                    </label>
                    <label className="flex flex-col gap-1">
                      <span className="font-label text-label-sm text-light-on-surface-variant">
                        Opening Rate (OMR)
                      </span>
                      <input
                        type="number" inputMode="decimal"
                        step="0.001"
                        value={openRate}
                        onChange={(e) => setOpenRate(parseFloat(e.target.value) || 0)}
                        className="rounded border border-hairline-border bg-light-surface px-3 py-2 font-mono text-mono-sm tabular-nums text-right"
                      />
                    </label>
                    <label className="flex flex-col gap-1">
                      <span className="font-label text-label-sm text-light-on-surface-variant">
                        Reorder Level ({uom})
                      </span>
                      <input
                        type="number" inputMode="decimal"
                        step="1"
                        value={reorderLevel}
                        onChange={(e) => setReorderLevel(parseFloat(e.target.value) || 0)}
                        className="rounded border border-hairline-border bg-light-surface px-3 py-2 font-mono text-mono-sm tabular-nums text-right"
                      />
                    </label>
                    <label className="flex flex-col gap-1">
                      <span className="font-label text-label-sm text-light-on-surface-variant">
                        Opening Value (OMR)
                      </span>
                      <input
                        type="text"
                        readOnly
                        value={openValue}
                        className="rounded border border-hairline-border bg-light-surface-container-low px-3 py-2 font-mono text-mono-sm tabular-nums text-right font-semibold"
                      />
                    </label>
                  </div>
                )}
              </div>
            )}
          </section>

          {/* Footer Action Bar */}
          <footer className="bg-light-surface/85 backdrop-blur-xl border border-hairline-border/80 rounded-md px-gutter-lg py-gutter-md shadow-[0_4px_20px_rgba(0,0,0,0.04)] flex flex-wrap items-center justify-between gap-gutter-md">
            <div className="flex items-center gap-gutter-sm">
              <Link
                to="/items-stock"
                className="inline-flex items-center gap-1.5 px-gutter-md py-gutter-sm rounded bg-light-surface border border-hairline-border text-light-on-surface hover:bg-light-surface-container-low transition-colors"
              >
                <span className="font-label text-label-md">Cancel (Esc)</span>
              </Link>
              {isEditMode && (
                <button
                  type="button"
                  disabled={deleting}
                  onClick={handleDeleteCurrent}
                  className="inline-flex items-center gap-1.5 px-gutter-md py-gutter-sm rounded bg-light-error-container text-light-on-error-container border border-light-error/30 hover:opacity-90 transition-opacity disabled:opacity-60"
                >
                  <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                    delete
                  </span>
                  <span className="font-label text-label-md">
                    {deleting ? 'Checking...' : 'Delete Item'}
                  </span>
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-gutter-sm">
              {!isEditMode && (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => persistItem(true)}
                  className="inline-flex items-center gap-1.5 px-gutter-md py-gutter-sm rounded bg-light-surface border border-hairline-border text-light-on-surface hover:bg-light-surface-container-low transition-colors disabled:opacity-60"
                >
                  <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                    add_circle
                  </span>
                  <span className="font-label text-label-md">Save &amp; Create Another</span>
                </button>
              )}
              <button
                type="button"
                disabled={saving}
                onClick={() => persistItem(false)}
                className="inline-flex items-center gap-1.5 px-gutter-lg py-gutter-sm rounded bg-light-primary text-light-on-primary shadow-sm hover:opacity-95 transition-opacity disabled:opacity-60"
              >
                <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                  check_circle
                </span>
                <span className="font-label text-label-md">
                  {saving
                    ? 'Saving...'
                    : isEditMode
                    ? 'Update Item (Ctrl+A)'
                    : 'Save Item (Ctrl+A)'}
                </span>
              </button>
            </div>
          </footer>
        </div>

        {/* Quick-Create Modal for Stock Group, UOM, or Godown */}
        {quickModal && (
          <div
            className="fixed inset-0 z-50 bg-black/35 backdrop-blur-sm flex items-center justify-center p-4"
            role="dialog"
            aria-modal="true"
            aria-label={`Create ${quickModal}`}
          >
            <form
              onSubmit={handleQuickCreate}
              className="w-full max-w-md bg-light-surface border border-hairline-border rounded-lg shadow-2xl p-gutter-lg flex flex-col gap-gutter-md"
            >
              <div className="flex items-center justify-between border-b border-hairline-border pb-gutter-sm">
                <h2 className="font-headline text-headline-md text-light-on-surface">
                  {quickModal === 'group'
                    ? 'Create Stock Group'
                    : quickModal === 'godown'
                    ? 'Create Godown / Warehouse'
                    : 'Create Unit of Measure (UOM)'}
                </h2>
                <button
                  type="button"
                  onClick={() => setQuickModal(null)}
                  aria-label="Close modal"
                  className="text-light-on-surface-variant hover:text-light-on-surface"
                >
                  <span className="material-symbols-outlined text-[18px]">close</span>
                </button>
              </div>

              <label className="flex flex-col gap-1">
                <span className="font-label text-label-md text-light-on-surface">
                  {quickModal === 'group'
                    ? 'Group Name'
                    : quickModal === 'godown'
                    ? 'Godown / Warehouse Name'
                    : 'Unit Symbol (e.g. Kg, Sq.m, Roll)'}
                </span>
                <input
                  type="text"
                  required
                  autoFocus
                  value={quickPrimary}
                  onChange={(e) => setQuickPrimary(e.target.value)}
                  className="rounded border border-hairline-border bg-light-surface px-3 py-2 text-body-md text-light-on-surface focus:outline-none focus:ring-2 focus:ring-apple-blue"
                />
              </label>

              <label className="flex flex-col gap-1">
                <span className="font-label text-label-md text-light-on-surface">
                  {quickModal === 'group'
                    ? 'Description (Optional)'
                    : quickModal === 'godown'
                    ? 'Location / Address'
                    : 'Formal Name (Optional)'}
                </span>
                <input
                  type="text"
                  value={quickSecondary}
                  onChange={(e) => setQuickSecondary(e.target.value)}
                  className="rounded border border-hairline-border bg-light-surface px-3 py-2 text-body-md text-light-on-surface focus:outline-none focus:ring-2 focus:ring-apple-blue"
                />
              </label>

              {quickModal === 'uom' && (
                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-md text-light-on-surface">
                    Decimal Places
                  </span>
                  <input
                    type="number" inputMode="decimal"
                    min={0}
                    max={4}
                    value={quickDecimals}
                    onChange={(e) => setQuickDecimals(e.target.value)}
                    className="rounded border border-hairline-border bg-light-surface px-3 py-2 font-mono text-mono-sm text-light-on-surface focus:outline-none focus:ring-2 focus:ring-apple-blue"
                  />
                </label>
              )}

              <div className="flex items-center justify-end gap-gutter-sm pt-gutter-xs">
                <button
                  type="button"
                  onClick={() => setQuickModal(null)}
                  className="px-gutter-md py-gutter-sm rounded bg-light-surface border border-hairline-border font-label text-label-md text-light-on-surface"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={quickSaving}
                  className="px-gutter-lg py-gutter-sm rounded bg-light-primary text-light-on-primary font-label text-label-md shadow-sm hover:opacity-95 disabled:opacity-60"
                >
                  {quickSaving ? 'Saving...' : 'Create & Select'}
                </button>
              </div>
            </form>
          </div>
        )}
      </main>
    </AppShell>
  );
};
