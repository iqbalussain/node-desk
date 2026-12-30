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
  fetchItemMasters,
  fetchStockGroups,
  fetchUoms,
  type GodownRecord,
  type ItemMasterRecord,
  type StockGroupRecord,
  type UomRecord,
} from '../services/mastersService';

type InvTab = 'items' | 'groups' | 'godowns' | 'uoms' | 'summary';
type QuickModalKind = 'group' | 'godown' | 'uom' | null;

const fmtOMR = (n: number) =>
  n.toLocaleString('en-US', { minimumFractionDigits: 3, maximumFractionDigits: 3 });

export const ItemsStockGodowns: React.FC = () => {
  const { activeCompany } = useAppState();
  const navigate = useNavigate();
  const location = useLocation();
  const flash = (
    location.state as { flash?: { tone: 'success' | 'warning' | 'error'; text: string } } | null
  )?.flash;

  const [tab, setTab] = useState<InvTab>('items');
  const [searchQuery, setSearchQuery] = useState('');
  const [groupFilter, setGroupFilter] = useState('ALL');
  const [batchTracking, setBatchTracking] = useState(true);
  const [items, setItems] = useState<ItemMasterRecord[]>(() => localInventoryStore.getItems());
  const [groups, setGroups] = useState<StockGroupRecord[]>(() => localInventoryStore.getGroups());
  const [godowns, setGodowns] = useState<GodownRecord[]>(() => localInventoryStore.getGodowns());
  const [uoms, setUoms] = useState<UomRecord[]>(() => localInventoryStore.getUoms());
  const [dataSource, setDataSource] = useState<'supabase' | 'local'>('local');
  const [syncHint, setSyncHint] = useState<string | null>(null);
  const [toast, setToast] = useState<{
    tone: 'info' | 'success' | 'warning' | 'error';
    text: string;
  } | null>(flash ?? null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  // Quick-create modal state
  const [quickModal, setQuickModal] = useState<QuickModalKind>(null);
  const [quickPrimary, setQuickPrimary] = useState('');
  const [quickSecondary, setQuickSecondary] = useState('');
  const [quickDecimals, setQuickDecimals] = useState('3');
  const [quickSaving, setQuickSaving] = useState(false);

  useEffect(() => {
    let active = true;
    (async () => {
      const [itemsRes, groupsRes, godownsRes, uomsRes] = await Promise.all([
        fetchItemMasters(activeCompany),
        fetchStockGroups(activeCompany),
        fetchGodowns(activeCompany),
        fetchUoms(activeCompany),
      ]);
      if (!active) return;

      if (itemsRes.source === 'supabase' && itemsRes.data) {
        setItems(itemsRes.data);
        setDataSource('supabase');
        setSyncHint(null);
      } else if (itemsRes.error) {
        setDataSource('local');
        setSyncHint(itemsRes.error);
      }

      if (groupsRes.source === 'supabase' && groupsRes.data && groupsRes.data.length > 0) {
        setGroups(groupsRes.data);
      }
      if (godownsRes.source === 'supabase' && godownsRes.data && godownsRes.data.length > 0) {
        setGodowns(godownsRes.data);
      }
      if (uomsRes.source === 'supabase' && uomsRes.data && uomsRes.data.length > 0) {
        setUoms(uomsRes.data);
      }
    })();
    return () => {
      active = false;
    };
  }, [activeCompany]);

  const totalStockValue = useMemo(
    () => items.reduce((acc, it) => acc + it.opening_qty * it.opening_rate, 0),
    [items]
  );

  const lowStockCount = useMemo(
    () =>
      items.filter(
        (it) => it.item_type === 'goods' && it.opening_qty <= (it.reorder_level ?? 10)
      ).length,
    [items]
  );

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((it) => {
      const matchGroup = groupFilter === 'ALL' || it.stock_group === groupFilter;
      const matchSearch =
        !q ||
        it.name.toLowerCase().includes(q) ||
        it.sku.toLowerCase().includes(q) ||
        it.stock_group.toLowerCase().includes(q) ||
        it.default_godown_name.toLowerCase().includes(q) ||
        it.uom.toLowerCase().includes(q);
      return matchGroup && matchSearch;
    });
  }, [items, searchQuery, groupFilter]);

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
        setGroups((prev) => {
          const next = prev.some((g) => g.name.toLowerCase() === created.name.toLowerCase())
            ? prev
            : [...prev, created];
          localInventoryStore.setGroups(next);
          return next;
        });
        setTab('groups');
        setToast(
          res.error
            ? { tone: 'warning', text: `Item Group "${created.name}" created locally. (${res.error})` }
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
        setTab('godowns');
        setToast(
          res.error
            ? { tone: 'warning', text: `Godown "${created.name}" created locally. (${res.error})` }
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
        setTab('uoms');
        setToast(
          res.error
            ? { tone: 'warning', text: `Unit "${created.symbol}" created locally. (${res.error})` }
            : { tone: 'success', text: `Unit of Measure "${created.symbol}" saved.` }
        );
      }
      setQuickModal(null);
    } finally {
      setQuickSaving(false);
    }
  };

  const handleEditItem = (item: ItemMasterRecord) => {
    navigate('/item-master', { state: { editItem: item } });
  };

  const handleDeleteItem = async (item: ItemMasterRecord) => {
    const id = item.id ?? item.sku;
    setDeletingId(id);

    const isUuid =
      typeof item.id === 'string' &&
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(item.id);

    if (isUuid && item.id) {
      const res = await deleteItemMaster(item.id);
      setDeletingId(null);
      if (res.error) {
        setToast({ tone: 'error', text: res.error });
        return;
      }
      setItems((prev) => prev.filter((it) => it.id !== item.id));
      setToast({ tone: 'success', text: `Deleted "${item.name}" (${item.sku}).` });
      return;
    }

    // Local fallback transaction guard
    const txCount = item.transaction_count ?? 0;
    setDeletingId(null);
    if (txCount > 0) {
      setToast({
        tone: 'error',
        text: `Cannot delete "${item.name}" (${item.sku}): ${txCount} linked transaction${
          txCount === 1 ? '' : 's'
        } (Quotation, Delivery Order, or Tax Invoice) exist against this item.`,
      });
      return;
    }

    setItems((prev) => {
      const next = prev.filter((it) => (it.id ?? it.sku) !== id);
      localInventoryStore.setItems(next);
      return next;
    });
    setToast({ tone: 'success', text: `Deleted "${item.name}" (${item.sku}).` });
  };

  return (
    <AppShell activeCategory="masters">
      <main className="flex-1 min-w-0 p-3 md:p-gutter-xl pb-28">
        <div className="max-w-6xl mx-auto flex flex-col gap-gutter-lg">
          {/* Header & Action Bar */}
          <div className="flex flex-wrap items-center justify-between gap-gutter-md pb-gutter-md border-b border-hairline-border">
            <div className="flex flex-col gap-1">
              <div className="flex flex-wrap items-center gap-gutter-sm">
                <h1 className="font-headline text-headline-lg text-light-on-surface">
                  Items, Stock &amp; Godowns
                </h1>
                <span className="font-label text-label-sm px-2.5 py-0.5 rounded-full bg-light-primary-container text-light-on-primary-container tabular-nums">
                  Stock Value: OMR {fmtOMR(totalStockValue)}
                </span>
                <span className="font-label text-label-sm px-2.5 py-0.5 rounded-full bg-warning-container text-on-warning-container tabular-nums">
                  {lowStockCount} Low Stock Alert{lowStockCount === 1 ? '' : 's'}
                </span>
                <span className="font-label text-label-sm px-2.5 py-0.5 rounded-full bg-success-container text-on-success-container tabular-nums">
                  {godowns.length} Godowns
                </span>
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
                Real-time warehouse inventory valuation, reorder alerts, masters, and godown
                transfers.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-gutter-sm">
              <label className="inline-flex items-center gap-2 px-gutter-md py-1.5 rounded bg-light-surface border border-hairline-border cursor-pointer">
                <input
                  type="checkbox"
                  checked={batchTracking}
                  onChange={(e) => {
                    setBatchTracking(e.target.checked);
                    setToast({
                      tone: 'info',
                      text: `Batch / Expiry Tracking ${e.target.checked ? 'enabled' : 'disabled'}.`,
                    });
                  }}
                  className="rounded border-hairline-border text-light-primary focus:ring-apple-blue"
                />
                <span className="font-label text-label-md text-light-on-surface">
                  Batch / Expiry Tracking
                </span>
              </label>
              <button
                type="button"
                onClick={() =>
                  setToast({
                    tone: 'info',
                    text: 'Stock Transfer voucher ready: Ghala Main Yard → Al Khoudh Site Store.',
                  })
                }
                className="inline-flex items-center gap-1 px-gutter-md py-gutter-sm rounded bg-light-surface border border-hairline-border text-light-on-surface hover:bg-light-surface-container-low"
              >
                <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                  swap_horiz
                </span>
                <span className="font-label text-label-md">Stock Transfer</span>
              </button>
              <Link
                to="/item-master"
                className="inline-flex items-center gap-1 px-gutter-lg py-gutter-sm rounded bg-light-primary text-light-on-primary shadow-sm hover:opacity-95"
              >
                <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                  add
                </span>
                <span className="font-label text-label-md">+ New Item (Alt+C)</span>
              </Link>
            </div>
          </div>

          {syncHint && (
            <div className="px-gutter-lg py-gutter-sm rounded bg-warning-container/80 border border-hairline-border flex items-center justify-between gap-3">
              <span className="font-body text-body-sm text-on-warning-container">{syncHint}</span>
              <button
                type="button"
                onClick={() => setSyncHint(null)}
                aria-label="Dismiss sync notice"
                className="text-on-warning-container"
              >
                <span className="material-symbols-outlined text-[16px]">close</span>
              </button>
            </div>
          )}

          {toast && (
            <div
              className={`px-gutter-lg py-gutter-sm rounded border border-hairline-border flex items-center justify-between gap-3 ${
                toast.tone === 'success'
                  ? 'bg-success-container text-on-success-container'
                  : toast.tone === 'error'
                  ? 'bg-light-error-container text-light-on-error-container'
                  : toast.tone === 'warning'
                  ? 'bg-warning-container text-on-warning-container'
                  : 'bg-light-primary-container text-light-on-primary-container'
              }`}
            >
              <span className="font-label text-label-md">{toast.text}</span>
              <button type="button" onClick={() => setToast(null)} aria-label="Dismiss alert">
                <span className="material-symbols-outlined text-[16px]">close</span>
              </button>
            </div>
          )}

          {/* Top Segmented Toggle & Quick Master Creators */}
          <div className="flex flex-wrap items-center justify-between gap-gutter-md">
            <div
              role="tablist"
              aria-label="Inventory views"
              className="inline-flex flex-wrap p-1 rounded bg-light-surface-container border border-hairline-border gap-1"
            >
              {(
                [
                  ['items', `Stock Items (${items.length})`],
                  ['groups', `Stock Groups (${groups.length})`],
                  ['godowns', `Godowns (${godowns.length})`],
                  ['uoms', `Units / UOM (${uoms.length})`],
                  ['summary', 'Stock Summary'],
                ] as Array<[InvTab, string]>
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={tab === id}
                  onClick={() => setTab(id)}
                  className={`px-gutter-md py-1 rounded-sm font-label text-label-md transition-colors ${
                    tab === id
                      ? 'bg-light-surface text-light-on-surface shadow-sm'
                      : 'text-light-on-surface-variant hover:text-light-on-surface'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-gutter-xs">
              <button
                type="button"
                onClick={() => openQuickModal('group')}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded bg-light-surface border border-hairline-border font-label text-label-sm text-light-on-surface hover:bg-light-surface-container-low"
              >
                <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                  create_new_folder
                </span>
                + Item Group
              </button>
              <button
                type="button"
                onClick={() => openQuickModal('godown')}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded bg-light-surface border border-hairline-border font-label text-label-sm text-light-on-surface hover:bg-light-surface-container-low"
              >
                <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                  warehouse
                </span>
                + Godown
              </button>
              <button
                type="button"
                onClick={() => openQuickModal('uom')}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded bg-light-surface border border-hairline-border font-label text-label-sm text-light-on-surface hover:bg-light-surface-container-low"
              >
                <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                  straighten
                </span>
                + Unit (UOM)
              </button>
            </div>
          </div>

          {/* Stock Items Table Panel */}
          {tab === 'items' && (
            <div className="flex flex-col gap-gutter-sm">
              {/* Live Search & Stock Group Filter Bar */}
              <div className="bg-light-surface/85 backdrop-blur-xl border border-hairline-border/80 rounded-md p-gutter-sm flex flex-wrap items-center justify-between gap-gutter-sm">
                <div className="relative flex-1 min-w-0 sm:min-w-[240px] w-full sm:w-auto">
                  <span className="material-symbols-outlined text-[16px] text-light-on-surface-variant absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none">
                    search
                  </span>
                  <input
                    type="search"
                    aria-label="Search stock items"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search items by SKU, Name, Stock Group, Godown, or Unit..."
                    className="w-full rounded border border-hairline-border bg-light-surface pl-9 pr-3 py-1.5 text-body-sm text-light-on-surface focus:outline-none focus:ring-2 focus:ring-apple-blue"
                  />
                </div>
                <div className="flex items-center gap-gutter-sm">
                  <select
                    aria-label="Filter by stock group"
                    value={groupFilter}
                    onChange={(e) => setGroupFilter(e.target.value)}
                    className="rounded border border-hairline-border bg-light-surface px-3 py-1.5 font-label text-label-sm text-light-on-surface"
                  >
                    <option value="ALL">All Stock Groups ({items.length})</option>
                    {groups.map((g) => (
                      <option key={g.id} value={g.name}>
                        {g.name}
                      </option>
                    ))}
                  </select>
                  {(searchQuery || groupFilter !== 'ALL') && (
                    <button
                      type="button"
                      onClick={() => {
                        setSearchQuery('');
                        setGroupFilter('ALL');
                      }}
                      className="px-2.5 py-1.5 rounded bg-light-surface-container font-label text-label-sm text-light-on-surface-variant hover:text-light-on-surface"
                    >
                      Reset
                    </button>
                  )}
                  <span className="font-mono text-mono-sm text-light-on-surface-variant">
                    Showing {filteredItems.length} / {items.length}
                  </span>
                </div>
              </div>

              <section className="bg-light-surface/85 backdrop-blur-xl border border-hairline-border/80 rounded-md shadow-[0_1px_3px_rgba(0,0,0,0.04)] overflow-hidden">
                {/* Mobile Stacked Cards (< 768px) — Stitch Frosted Glass */}
                <div className="md:hidden p-2.5 flex flex-col gap-2 bg-light-surface-container-low/40">
                  {filteredItems.map((item) => {
                    const rowId = item.id ?? item.sku;
                    const value = item.opening_qty * item.opening_rate;
                    const reorder = item.reorder_level ?? 10;
                    const status: 'Healthy' | 'Critical' | 'Low Stock' =
                      item.item_type === 'service'
                        ? 'Healthy'
                        : item.opening_qty <= reorder * 0.5
                        ? 'Critical'
                        : item.opening_qty <= reorder
                        ? 'Low Stock'
                        : 'Healthy';

                    return (
                      <div key={rowId} className="p-3.5 bg-white/85 backdrop-blur-xl border border-white/90 rounded-2xl shadow-sm flex flex-col gap-2">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="font-title text-title-sm text-light-on-surface truncate">
                              {item.name}
                            </p>
                            <div className="flex items-center gap-2 flex-wrap mt-0.5">
                              <span className="font-mono text-mono-sm text-light-primary">
                                {item.sku}
                              </span>
                              <span className="font-label text-[11px] px-1.5 py-0.5 rounded bg-light-surface-container text-light-on-surface-variant">
                                {item.tax_treatment === 'exempt'
                                  ? 'Exempt'
                                  : item.tax_treatment === 'zero'
                                  ? '0% VAT'
                                  : '5% VAT'}
                              </span>
                            </div>
                          </div>
                          {status === 'Healthy' ? (
                            <span className="px-2 py-0.5 rounded-full bg-success-container text-on-success-container font-label text-[11px] shrink-0">
                              Healthy
                            </span>
                          ) : status === 'Critical' ? (
                            <span className="px-2 py-0.5 rounded-full bg-light-error-container text-light-on-error-container font-label text-[11px] shrink-0">
                              Low Stock
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded-full bg-warning-container text-on-warning-container font-label text-[11px] shrink-0">
                              Low Stock
                            </span>
                          )}
                        </div>
                        <div className="grid grid-cols-3 gap-2 pt-1.5 border-t border-hairline-border/50 text-[12px]">
                          <div>
                            <p className="font-label text-[10px] uppercase text-light-on-surface-variant">
                              Qty
                            </p>
                            <p className="font-mono tabular-nums font-medium text-light-on-surface">
                              {item.opening_qty.toLocaleString('en-US', { maximumFractionDigits: 3 })} {item.uom}
                            </p>
                          </div>
                          <div>
                            <p className="font-label text-[10px] uppercase text-light-on-surface-variant">
                              Rate (OMR)
                            </p>
                            <p className="font-mono tabular-nums font-medium text-light-on-surface">
                              {fmtOMR(item.opening_rate)}
                            </p>
                          </div>
                          <div className="text-right">
                            <p className="font-label text-[10px] uppercase text-light-on-surface-variant">
                              Value
                            </p>
                            <p className="font-mono tabular-nums font-semibold text-light-on-surface">
                              {fmtOMR(value)}
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center justify-between gap-2 pt-1">
                          <span className="font-body text-[11px] text-light-on-surface-variant truncate">
                            {item.stock_group} · {item.default_godown_name}
                          </span>
                          <div className="inline-flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleEditItem(item)}
                              className="inline-flex items-center gap-0.5 px-2.5 py-1 rounded bg-light-surface border border-hairline-border font-label text-[11px] text-light-on-surface"
                            >
                              <span className="material-symbols-outlined text-[13px]">edit</span>
                              Edit
                            </button>
                            <button
                              type="button"
                              disabled={deletingId === rowId}
                              onClick={() => handleDeleteItem(item)}
                              className="inline-flex items-center gap-0.5 px-2.5 py-1 rounded bg-light-surface border border-hairline-border font-label text-[11px] text-light-error disabled:opacity-50"
                            >
                              <span className="material-symbols-outlined text-[13px]">delete</span>
                              {deletingId === rowId ? '...' : 'Del'}
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                  {filteredItems.length === 0 && (
                    <div className="p-6 text-center text-body-sm text-light-on-surface-variant">
                      No stock items match "{searchQuery}" in{' '}
                      {groupFilter === 'ALL' ? 'any group' : groupFilter}.
                    </div>
                  )}
                </div>

                {/* Desktop Table (>= 768px) */}
                <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left border-collapse">
                <thead className="bg-light-surface-container-low border-b border-hairline-border">
                  <tr>
                    <th className="px-gutter-md py-gutter-sm font-label text-label-sm text-light-on-surface-variant">
                      Item Code
                    </th>
                    <th className="px-gutter-md py-gutter-sm font-label text-label-sm text-light-on-surface-variant">
                      Item Name
                    </th>
                    <th className="px-gutter-md py-gutter-sm font-label text-label-sm text-light-on-surface-variant">
                      Stock Group
                    </th>
                    <th className="px-gutter-md py-gutter-sm font-label text-label-sm text-light-on-surface-variant">
                      Unit
                    </th>
                    <th className="px-gutter-md py-gutter-sm font-label text-label-sm text-light-on-surface-variant">
                      Godown Location
                    </th>
                    <th className="px-gutter-md py-gutter-sm font-label text-label-sm text-light-on-surface-variant text-right">
                      Available Qty
                    </th>
                    <th className="px-gutter-md py-gutter-sm font-label text-label-sm text-light-on-surface-variant text-right">
                      Valuation Rate (OMR)
                    </th>
                    <th className="px-gutter-md py-gutter-sm font-label text-label-sm text-light-on-surface-variant text-right">
                      Total Value (OMR)
                    </th>
                    <th className="px-gutter-md py-gutter-sm font-label text-label-sm text-light-on-surface-variant text-right">
                      Status
                    </th>
                    <th className="px-gutter-md py-gutter-sm font-label text-label-sm text-light-on-surface-variant text-right">
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-hairline-border">
                  {filteredItems.map((item) => {
                    const rowId = item.id ?? item.sku;
                    const value = item.opening_qty * item.opening_rate;
                    const reorder = item.reorder_level ?? 10;
                    const status: 'Healthy' | 'Critical' | 'Low Stock' =
                      item.item_type === 'service'
                        ? 'Healthy'
                        : item.opening_qty <= reorder * 0.5
                        ? 'Critical'
                        : item.opening_qty <= reorder
                        ? 'Low Stock'
                        : 'Healthy';

                    return (
                      <tr key={rowId} className="hover:bg-light-surface-container-low">
                        <td className="px-gutter-md py-gutter-md font-mono text-mono-sm text-light-primary">
                          {item.sku}
                        </td>
                        <td className="px-gutter-md py-gutter-md font-title text-title-sm text-light-on-surface">
                          {item.name}
                        </td>
                        <td className="px-gutter-md py-gutter-md font-body text-body-sm text-light-on-surface-variant">
                          {item.stock_group}
                        </td>
                        <td className="px-gutter-md py-gutter-md font-body text-body-sm">
                          {item.uom}
                        </td>
                        <td className="px-gutter-md py-gutter-md font-body text-body-sm">
                          {item.default_godown_name}
                        </td>
                        <td
                          className={`px-gutter-md py-gutter-md font-mono text-mono-sm tabular-nums text-right ${
                            status === 'Critical'
                              ? 'text-light-error'
                              : status === 'Low Stock'
                              ? 'text-on-warning-container'
                              : ''
                          }`}
                        >
                          {item.opening_qty.toLocaleString('en-US', { maximumFractionDigits: 3 })}
                        </td>
                        <td className="px-gutter-md py-gutter-md font-mono text-mono-sm tabular-nums text-right">
                          {fmtOMR(item.opening_rate)}
                        </td>
                        <td className="px-gutter-md py-gutter-md font-mono text-mono-sm tabular-nums text-right font-medium">
                          {fmtOMR(value)}
                        </td>
                        <td className="px-gutter-md py-gutter-md text-right">
                          {status === 'Healthy' ? (
                            <span className="px-2 py-0.5 rounded-full bg-success-container text-on-success-container font-label text-label-sm">
                              Healthy
                            </span>
                          ) : status === 'Critical' ? (
                            <span className="px-2 py-0.5 rounded-full bg-light-error-container text-light-on-error-container font-label text-label-sm">
                              Low Stock
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded-full bg-warning-container text-on-warning-container font-label text-label-sm">
                              Low Stock
                            </span>
                          )}
                        </td>
                        <td className="px-gutter-md py-gutter-md text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleEditItem(item)}
                              title={`Edit ${item.name}`}
                              className="inline-flex items-center gap-0.5 px-2 py-1 rounded bg-light-surface border border-hairline-border font-label text-label-sm text-light-on-surface hover:bg-light-primary-container hover:text-light-on-primary-container transition-colors"
                            >
                              <span
                                className="material-symbols-outlined text-[14px]"
                                aria-hidden="true"
                              >
                                edit
                              </span>
                              Edit
                            </button>
                            <button
                              type="button"
                              disabled={deletingId === rowId}
                              onClick={() => handleDeleteItem(item)}
                              title="Delete item (allowed only if no transactions exist)"
                              className="inline-flex items-center gap-0.5 px-2 py-1 rounded bg-light-surface border border-hairline-border font-label text-label-sm text-light-error hover:bg-light-error-container hover:text-light-on-error-container transition-colors disabled:opacity-50"
                            >
                              <span
                                className="material-symbols-outlined text-[14px]"
                                aria-hidden="true"
                              >
                                delete
                              </span>
                              {deletingId === rowId ? '...' : 'Del'}
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                  {filteredItems.length === 0 && (
                    <tr>
                      <td
                        colSpan={10}
                        className="px-gutter-md py-gutter-lg text-center text-body-sm text-light-on-surface-variant"
                      >
                        No stock items match "{searchQuery}" in{' '}
                        {groupFilter === 'ALL' ? 'any group' : groupFilter}.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
                </div>
              </section>
            </div>
          )}

          {/* Stock Groups Panel */}
          {tab === 'groups' && (
            <section className="grid grid-cols-1 md:grid-cols-3 gap-gutter-md">
              {groups.map((grp) => {
                const grpItems = items.filter((it) => it.stock_group === grp.name);
                const grpValue = grpItems.reduce(
                  (acc, it) => acc + it.opening_qty * it.opening_rate,
                  0
                );
                return (
                  <article
                    key={grp.id}
                    className="bg-light-surface/85 backdrop-blur-xl border border-hairline-border/80 rounded-md p-gutter-lg flex flex-col gap-1"
                  >
                    <div className="flex items-center justify-between">
                      <h2 className="font-title text-title-sm text-light-on-surface">{grp.name}</h2>
                      <span className="font-label text-label-sm px-2 py-0.5 rounded-full bg-light-surface-container text-light-on-surface-variant">
                        {grpItems.length} item{grpItems.length === 1 ? '' : 's'}
                      </span>
                    </div>
                    {grp.description && (
                      <p className="font-body text-body-sm text-light-on-surface-variant">
                        {grp.description}
                      </p>
                    )}
                    <p className="font-mono text-mono-sm tabular-nums text-light-primary mt-1">
                      OMR {fmtOMR(grpValue)}
                    </p>
                  </article>
                );
              })}
            </section>
          )}

          {/* Godowns Panel */}
          {tab === 'godowns' && (
            <section className="grid grid-cols-1 md:grid-cols-3 gap-gutter-md">
              {godowns.map((gd) => {
                const gdItems = items.filter((it) => it.default_godown_name === gd.name);
                const gdValue = gdItems.reduce(
                  (acc, it) => acc + it.opening_qty * it.opening_rate,
                  0
                );
                return (
                  <article
                    key={gd.id}
                    className="bg-light-surface/85 backdrop-blur-xl border border-hairline-border/80 rounded-md p-gutter-lg flex flex-col gap-1"
                  >
                    <div className="flex items-center justify-between">
                      <h2 className="font-title text-title-sm text-light-on-surface">{gd.name}</h2>
                      {gd.is_default && (
                        <span className="font-label text-label-sm px-2 py-0.5 rounded-full bg-success-container text-on-success-container">
                          Default
                        </span>
                      )}
                    </div>
                    <p className="font-body text-body-sm text-light-on-surface-variant">
                      {gd.location || 'Oman Warehouse'} · {gdItems.length} SKU
                      {gdItems.length === 1 ? '' : 's'} · OMR {fmtOMR(gdValue)}
                    </p>
                  </article>
                );
              })}
            </section>
          )}

          {/* Units of Measure (UOM) Panel */}
          {tab === 'uoms' && (
            <section className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-gutter-md">
              {uoms.map((u) => (
                <article
                  key={u.id}
                  className="bg-light-surface/85 backdrop-blur-xl border border-hairline-border/80 rounded-md p-gutter-lg flex flex-col gap-1"
                >
                  <div className="flex items-center justify-between">
                    <h2 className="font-mono text-title-sm font-semibold text-light-primary">
                      {u.symbol}
                    </h2>
                    <span className="font-mono text-label-sm px-2 py-0.5 rounded-full bg-light-surface-container text-light-on-surface-variant">
                      {u.decimal_places} dec
                    </span>
                  </div>
                  <p className="font-body text-body-sm text-light-on-surface-variant">
                    {u.formal_name || u.symbol}
                  </p>
                </article>
              ))}
            </section>
          )}

          {/* Stock Summary Panel */}
          {tab === 'summary' && (
            <section className="bg-light-surface/85 backdrop-blur-xl border border-hairline-border/80 rounded-md p-gutter-lg">
              <h2 className="font-headline text-headline-md mb-2">
                Stock Valuation Summary (Weighted Average · OMR)
              </h2>
              <p className="font-body text-body-md text-light-on-surface-variant tabular-nums">
                Active SKUs: <strong className="text-light-on-surface">{items.length}</strong> ·
                Stock Groups: <strong className="text-light-on-surface">{groups.length}</strong> ·
                Godowns: <strong className="text-light-on-surface">{godowns.length}</strong> ·
                Closing Stock:{' '}
                <strong className="text-light-on-surface">OMR {fmtOMR(totalStockValue)}</strong>
              </p>
            </section>
          )}
        </div>

        {/* Quick-Create Modal for Stock Group, Godown, or UOM */}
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
                  placeholder={
                    quickModal === 'group'
                      ? 'e.g. Waterproofing & Insulation'
                      : quickModal === 'godown'
                      ? 'e.g. Rusayl Industrial Yard'
                      : 'e.g. Sq.m'
                  }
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
                  placeholder={
                    quickModal === 'group'
                      ? 'e.g. Bitumen rolls, primers & membranes'
                      : quickModal === 'godown'
                      ? 'e.g. Rusayl, Muscat'
                      : 'e.g. Square Meters'
                  }
                  className="rounded border border-hairline-border bg-light-surface px-3 py-2 text-body-md text-light-on-surface focus:outline-none focus:ring-2 focus:ring-apple-blue"
                />
              </label>

              {quickModal === 'uom' && (
                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-md text-light-on-surface">
                    Decimal Places
                  </span>
                  <input
                    type="number"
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
                  {quickSaving ? 'Saving...' : 'Create'}
                </button>
              </div>
            </form>
          </div>
        )}
      </main>
    </AppShell>
  );
};
