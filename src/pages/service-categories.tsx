import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Plus,
  Pencil,
  Trash2,
  ChevronDown,
  ChevronRight,
  Eye,
  Search,
  X,
  UtensilsCrossed,
  BookOpen,
  Dumbbell,
  Sparkles,
  Music,
  Palette,
  PartyPopper,
  House,
  Briefcase,
  HandCoins,
  Wrench,
  Laptop,
  HeartPulse,
  Shirt,
  Tag,
  Upload,
  Image as ImageIcon,
  MapPin,
  Store,
  CalendarClock,
} from 'lucide-react';
import { api, apiError, type ApiResponse, type PaginationMeta } from '@/lib/api';
import { cn } from '@/lib/utils';
import { PageHeader } from '@/components/layout/app-layout';
import { Badge, Card, Spinner } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Field, Input, Select } from '@/components/ui/input';
import { Modal } from '@/components/ui/modal';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { OnboardingPreview } from '@/components/onboarding-preview';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = Record<string, any>;

// 'menu' and 'booking' are feature markers rather than questions — they turn on the SP's
// item catalogue / slot booking and render as a link into that editor. Put them under
// Service Type. 'date' is an ordinary date question.
const FIELD_TYPES = ['text', 'number', 'date', 'dropdown', 'boolean', 'file', 'image', 'menu', 'booking', 'pincode'];

const CATEGORY_OPTIONS = [
  { value: 'basic_details', label: 'Basic Details' },
  { value: 'travel', label: 'Travel' },
  { value: 'payment', label: 'Payment' },
  { value: 'service_type', label: 'Service Type' },
  { value: 'delivery', label: 'Delivery' },
] as const;
const fieldCategoryLabel = (v?: string) => CATEGORY_OPTIONS.find((c) => c.value === v)?.label ?? v ?? '—';

/** Same rule as the app: a JSON array if it parses, else comma-separated. */
function optionsOf(raw?: string | null): string[] {
  if (!raw?.trim()) return [];
  try {
    const decoded = JSON.parse(raw);
    if (Array.isArray(decoded)) return decoded.map(String);
  } catch {
    // not JSON — fall through
  }
  return raw.split(',').map((s) => s.trim()).filter(Boolean);
}

/** Fields in the order a service provider meets them: by step, then by sortOrder. */
const orderedFields = (rows: Row[]) =>
  [...rows].sort((a, b) => {
    const ca = CATEGORY_OPTIONS.findIndex((c) => c.value === a.category);
    const cb = CATEGORY_OPTIONS.findIndex((c) => c.value === b.category);
    if (ca !== cb) return ca - cb;
    return (a.sortOrder ?? 0) - (b.sortOrder ?? 0);
  });

const list = (endpoint: string, params: Record<string, unknown>) =>
  api.get<ApiResponse<Row[]>>(endpoint, { params: { pageSize: 100, ...params } }).then((r) => r.data.data);

/** Every row of a list, page by page (the API caps a page at 100). */
async function listAll(endpoint: string): Promise<Row[]> {
  const out: Row[] = [];
  for (let page = 1; ; page++) {
    const res = await api.get<ApiResponse<Row[]> & { meta: PaginationMeta }>(endpoint, { params: { pageSize: 100, page } });
    out.push(...res.data.data);
    if (page >= res.data.meta.totalPages) return out;
  }
}

/** The Figma gives each category an icon; the data has none, so pick one from the name. */
const CATEGORY_ICONS: [RegExp, typeof Tag][] = [
  [/food|cook|bak|cater|tiffin/i, UtensilsCrossed],
  [/teach|tutor|educat|school|class/i, BookOpen],
  [/fitness|sport|gym|coach/i, Dumbbell],
  [/beaut|salon|makeup|spa/i, Sparkles],
  [/music|dance/i, Music],
  [/fashion|tailor|cloth|boutique/i, Shirt],
  [/design|decor|interior/i, Palette],
  [/party|event/i, PartyPopper],
  [/house|home|maid|clean/i, House],
  [/invest|financ|account|tax/i, HandCoins],
  [/repair|plumb|electric|carpent/i, Wrench],
  [/web|app|software|tech|develop/i, Laptop],
  [/wellness|yoga|health|therap/i, HeartPulse],
  [/profession|lawyer|doctor|consult/i, Briefcase],
];
const iconFor = (name: string) => CATEGORY_ICONS.find(([re]) => re.test(name))?.[1] ?? Tag;

/**
 * Service Providers Category (BUG-111, Figma): categories as an accordion of their services on
 * the left; the picked service's onboarding questions as numbered cards on the right.
 */
export function ServiceCategoriesPage() {
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState<Set<number>>(new Set());
  const [selectedId, setSelectedId] = useState<number | null>(null);
  // Delete confirmation (modern modal, not the native confirm)
  const [pendingDelete, setPendingDelete] = useState<{ kind: 'cat' | 'sub'; row: Row } | null>(null);
  const [delError, setDelError] = useState<string | null>(null);

  const cats = useQuery({ queryKey: ['svc-cats'], queryFn: () => list('/masters/service-categories', {}) });
  // Every service, inactive ones too (the categories list only carries the active ones).
  const subs = useQuery({ queryKey: ['svc-subs-all'], queryFn: () => listAll('/masters/service-subcategories') });
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ['svc-cats'] });
    qc.invalidateQueries({ queryKey: ['svc-subs-all'] });
    qc.invalidateQueries({ queryKey: ['all-subs'] });
  };

  const subsOf = useMemo(() => {
    const by = new Map<number, Row[]>();
    for (const s of subs.data ?? []) by.set(s.categoryId, [...(by.get(s.categoryId) ?? []), s]);
    return by;
  }, [subs.data]);
  const selected = (subs.data ?? []).find((s) => s.id === selectedId) ?? null;
  const selectedCategory = (cats.data ?? []).find((c) => c.id === selected?.categoryId);

  // Opens on the first category's first service, as in the Figma, rather than an empty pane.
  useEffect(() => {
    if (selectedId != null || !cats.data?.length || !subs.data) return;
    const first = cats.data.find((c) => subsOf.get(c.id)?.length) ?? cats.data[0];
    setOpen(new Set([first.id]));
    setSelectedId(subsOf.get(first.id)?.[0]?.id ?? null);
  }, [cats.data, subs.data, subsOf, selectedId]);

  // Search matches a category's name or any of its services; a service match opens its category.
  const term = search.trim().toLowerCase();
  const shown = (cats.data ?? [])
    .map((c) => {
      const all = subsOf.get(c.id) ?? [];
      if (!term || c.name.toLowerCase().includes(term)) return { cat: c, services: all, viaService: false };
      const hits = all.filter((s) => s.name.toLowerCase().includes(term));
      return hits.length ? { cat: c, services: hits, viaService: true } : null;
    })
    .filter((x): x is { cat: Row; services: Row[]; viaService: boolean } => x != null);

  function toggle(id: number) {
    setOpen((cur) => {
      const next = new Set(cur);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  // ── Category modal ──
  const [catModal, setCatModal] = useState(false);
  const [catForm, setCatForm] = useState<Row>({});
  const [catErr, setCatErr] = useState<string | null>(null);
  const saveCat = useMutation({
    mutationFn: (f: Row) => {
      const body = { name: f.name, isActive: f.isActive ?? true };
      return f.id ? api.patch(`/masters/service-categories/${f.id}`, body) : api.post<ApiResponse<Row>>('/masters/service-categories', body);
    },
    onSuccess: (res, f) => {
      refresh();
      setCatModal(false);
      if (!f.id) setOpen((cur) => new Set(cur).add((res.data as ApiResponse<Row>).data.id));
    },
    onError: (e) => setCatErr(apiError(e)),
  });
  const delCat = useMutation({
    mutationFn: (id: number) => api.delete(`/masters/service-categories/${id}`),
    onSuccess: () => { refresh(); setPendingDelete(null); },
    onError: (e) => setDelError(apiError(e)),
  });

  // ── Service (sub-category) modal ──
  const [subModal, setSubModal] = useState(false);
  const [subForm, setSubForm] = useState<Row>({});
  const [subErr, setSubErr] = useState<string | null>(null);
  const saveSub = useMutation({
    mutationFn: (f: Row) =>
      f.id
        ? api.patch(`/masters/service-subcategories/${f.id}`, { name: f.name, isActive: f.isActive })
        : api.post<ApiResponse<Row>>('/masters/service-subcategories', { categoryId: f.categoryId, name: f.name, isActive: f.isActive ?? true }),
    onSuccess: (res, f) => {
      refresh();
      setSubModal(false);
      if (!f.id) setSelectedId((res.data as ApiResponse<Row>).data.id);
    },
    onError: (e) => setSubErr(apiError(e)),
  });
  const delSub = useMutation({
    mutationFn: (id: number) => api.delete(`/masters/service-subcategories/${id}`),
    onSuccess: (_res, id) => {
      refresh();
      setPendingDelete(null);
      if (id === selectedId) setSelectedId(null);
    },
    onError: (e) => setDelError(apiError(e)),
  });

  const delPending = pendingDelete?.kind === 'cat' ? delCat.isPending : delSub.isPending;
  function confirmDelete() {
    if (!pendingDelete) return;
    setDelError(null);
    (pendingDelete.kind === 'cat' ? delCat : delSub).mutate(pendingDelete.row.id);
  }

  const openCatCreate = () => { setCatForm({ isActive: true }); setCatErr(null); setCatModal(true); };
  const openCatEdit = (c: Row) => { setCatForm({ id: c.id, name: c.name, isActive: c.isActive }); setCatErr(null); setCatModal(true); };
  const openSubCreate = (categoryId: number) => { setSubForm({ categoryId, isActive: true }); setSubErr(null); setSubModal(true); };
  const openSubEdit = (s: Row) => { setSubForm({ id: s.id, name: s.name, isActive: s.isActive }); setSubErr(null); setSubModal(true); };

  return (
    <div>
      <PageHeader
        breadcrumb="Admin › Masters & Controls › Service Providers Category"
        title="Service Providers Category"
        subtitle="Add and manage subcategories and their details"
      />

      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[320px_1fr]">
        {/* Categories, each opening to its services */}
        <Card className="overflow-hidden">
          <div className="p-4 pb-3">
            <h3 className="mb-3 font-semibold text-gray-900">Select Category</h3>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search categories & services..."
                className="pl-9 pr-9"
              />
              {search && (
                <button
                  onClick={() => setSearch('')}
                  aria-label="Clear search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-gray-400 hover:text-gray-700"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
          </div>
          {cats.isLoading || subs.isLoading ? <Spinner /> : (
            <div className="border-t border-gray-100">
              {shown.map(({ cat: c, services, viaService }) => {
                const Icon = iconFor(c.name);
                const expanded = viaService || open.has(c.id);
                return (
                  <div key={c.id} className="border-b border-gray-100">
                    <div
                      className={cn(
                        'group flex cursor-pointer items-center gap-3 px-4 py-3 text-sm',
                        expanded ? 'bg-brand-50 text-brand-700' : 'text-gray-800 hover:bg-gray-50',
                      )}
                      onClick={() => toggle(c.id)}
                      role="button"
                      aria-expanded={expanded}
                    >
                      <Icon className="h-5 w-5 shrink-0" />
                      <span className="flex-1 font-medium">{c.name}</span>
                      {c.isActive === false && <Badge>Off</Badge>}
                      <span className={cn('flex items-center gap-0.5', expanded ? '' : 'invisible group-hover:visible')}>
                        <button
                          onClick={(e) => { e.stopPropagation(); openCatEdit(c); }}
                          aria-label={`Edit ${c.name}`}
                          className="rounded p-1 text-gray-400 hover:bg-white hover:text-brand-600"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          onClick={(e) => { e.stopPropagation(); setPendingDelete({ kind: 'cat', row: c }); }}
                          aria-label={`Delete ${c.name}`}
                          className="rounded p-1 text-gray-400 hover:bg-white hover:text-red-600"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </span>
                      <ChevronDown className={cn('h-4 w-4 shrink-0 transition-transform', expanded && 'rotate-180')} />
                    </div>
                    {expanded && (
                      <div className="pb-3">
                        {services.map((s) => {
                          const active = s.id === selectedId;
                          return (
                            <button
                              key={s.id}
                              onClick={() => setSelectedId(s.id)}
                              className={cn(
                                'flex w-full items-center gap-3 py-2 pl-10 pr-4 text-left text-sm',
                                active ? 'bg-brand-50 text-brand-600' : 'text-gray-700 hover:bg-gray-50',
                                s.isActive === false && !active && 'text-gray-400',
                              )}
                            >
                              <span className={cn('h-1.5 w-1.5 shrink-0 rounded-full', active ? 'bg-brand-600' : 'bg-gray-800')} />
                              <span className="flex-1">{s.name}</span>
                              {s.isActive === false && <Badge>Off</Badge>}
                              <ChevronRight className="h-3.5 w-3.5 text-gray-400" />
                            </button>
                          );
                        })}
                        {!services.length && <p className="py-2 pl-10 text-xs text-gray-400">No services yet</p>}
                        <div className="px-10 pt-2">
                          <Button size="sm" variant="outline" className="w-full" onClick={() => openSubCreate(c.id)}>
                            <Plus className="h-4 w-4" /> New
                          </Button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
              {!shown.length && (
                <p className="px-4 py-8 text-center text-sm text-gray-400">
                  {term ? 'No category or service matches' : 'No categories yet'}
                </p>
              )}
            </div>
          )}
          <div className="p-4">
            <Button variant="outline" className="w-full" onClick={openCatCreate}>
              <Plus className="h-4 w-4" /> Add New
            </Button>
          </div>
        </Card>

        {/* The picked service's questions */}
        {selected ? (
          <QuestionsPane
            key={selected.id}
            service={selected}
            categoryName={selectedCategory?.name ?? selected.category?.name ?? ''}
            onEdit={() => openSubEdit(selected)}
            onDelete={() => setPendingDelete({ kind: 'sub', row: selected })}
          />
        ) : (
          <Card className="p-4">
            <p className="py-16 text-center text-sm text-gray-400">Pick a service on the left to set up its questions</p>
          </Card>
        )}
      </div>

      {/* Category modal */}
      <Modal open={catModal} onClose={() => setCatModal(false)} title={`${catForm.id ? 'Edit' : 'Add'} category`}>
        <form onSubmit={(e) => { e.preventDefault(); saveCat.mutate(catForm); }} className="space-y-4">
          <Field label="Category name"><Input value={catForm.name ?? ''} required onChange={(e) => setCatForm((s) => ({ ...s, name: e.target.value }))} /></Field>
          <label className="flex items-center gap-2 text-sm font-medium text-gray-700">
            <input type="checkbox" checked={catForm.isActive ?? true} onChange={(e) => setCatForm((s) => ({ ...s, isActive: e.target.checked }))} className="h-4 w-4 rounded border-gray-300 text-brand-500" /> Active
          </label>
          {catErr && <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-600">{catErr}</div>}
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={() => setCatModal(false)}>Cancel</Button>
            <Button type="submit" loading={saveCat.isPending}>{catForm.id ? 'Save' : 'Create'}</Button>
          </div>
        </form>
      </Modal>

      {/* Service modal */}
      <Modal open={subModal} onClose={() => setSubModal(false)} title={`${subForm.id ? 'Edit' : 'Add'} service`}>
        <form onSubmit={(e) => { e.preventDefault(); saveSub.mutate(subForm); }} className="space-y-4">
          <Field label="Service name"><Input value={subForm.name ?? ''} required onChange={(e) => setSubForm((s) => ({ ...s, name: e.target.value }))} /></Field>
          <p className="rounded-xl border border-gray-100 bg-gray-50 px-3 py-2 text-xs text-gray-500">
            Menu and booking are questions too: add one of type <code className="mx-1">menu</code> or
            <code className="mx-1">booking</code> under Service Type, so a service's whole onboarding lives in one place.
          </p>
          <label className="flex items-center gap-2 text-sm font-medium text-gray-700">
            <input type="checkbox" checked={subForm.isActive ?? true} onChange={(e) => setSubForm((s) => ({ ...s, isActive: e.target.checked }))} className="h-4 w-4 rounded border-gray-300 text-brand-500" /> Active
          </label>
          {subErr && <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-600">{subErr}</div>}
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={() => setSubModal(false)}>Cancel</Button>
            <Button type="submit" loading={saveSub.isPending}>{subForm.id ? 'Save' : 'Create'}</Button>
          </div>
        </form>
      </Modal>

      {pendingDelete && (
        <ConfirmDialog
          open
          destructive
          title={pendingDelete.kind === 'cat' ? 'Delete category' : 'Delete service'}
          confirmLabel="Delete"
          loading={delPending}
          error={delError}
          message={
            <>
              Delete{' '}
              <span className="font-semibold text-gray-900">“{pendingDelete.row.name}”</span>?{' '}
              {pendingDelete.kind === 'cat'
                ? 'A category can only be deleted once it has no services.'
                : 'Its questions, and providers’ answers to them, are removed too.'}{' '}
              This can’t be undone.
            </>
          }
          onConfirm={confirmDelete}
          onClose={() => { setPendingDelete(null); setDelError(null); }}
        />
      )}
    </div>
  );
}

// ── The picked service: its questions as numbered cards ──
function QuestionsPane({
  service,
  categoryName,
  onEdit,
  onDelete,
}: {
  service: Row;
  categoryName: string;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const qc = useQueryClient();
  const subId = service.id;
  const key = ['subcat-fields', subId];
  const fields = useQuery({ queryKey: key, queryFn: () => list('/masters/subcategory-fields', { subcategoryId: subId }) });
  // The Menu / Booking badges come from the service list, so it reloads with the questions.
  const reload = () => {
    qc.invalidateQueries({ queryKey: key });
    qc.invalidateQueries({ queryKey: ['svc-subs-all'] });
  };
  const ordered = orderedFields(fields.data ?? []);
  const [editing, setEditing] = useState<Row | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [pendingFieldDelete, setPendingFieldDelete] = useState<Row | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const reorder = useMutation({
    mutationFn: (rows: Row[]) =>
      api.patch('/masters/subcategory-fields/reorder', { items: rows.map((f, i) => ({ id: f.id, sortOrder: i })) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: key }),
  });
  const del = useMutation({
    mutationFn: (id: number) => api.delete(`/masters/subcategory-fields/${id}`),
    onSuccess: reload,
  });
  // A card's own "+ Add" and chip ✕ edit its options in place.
  const setOptions = useMutation({
    mutationFn: ({ id, options }: { id: number; options: string[] }) =>
      api.patch(`/masters/subcategory-fields/${id}`, { fieldOptions: options.join(', ') }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: key }); setErr(null); },
    onError: (e) => setErr(apiError(e)),
  });

  // ── Prefill: copy questions from another service ──
  const [copyFrom, setCopyFrom] = useState('');
  const allSubs = useQuery({ queryKey: ['all-subs'], queryFn: () => listAll('/masters/service-subcategories') });
  const copySources = (allSubs.data ?? []).filter((s) => s.id !== subId);
  const copy = useMutation({
    mutationFn: (fromId: number) =>
      api.post<ApiResponse<{ copied: number; skipped: number }>>('/masters/subcategory-fields/copy', {
        fromSubcategoryId: fromId,
        toSubcategoryId: subId,
      }),
    onSuccess: (res) => {
      const { copied, skipped } = res.data.data;
      setNotice(`Copied ${copied} question${copied === 1 ? '' : 's'}${skipped ? `, skipped ${skipped} already present` : ''}.`);
      setCopyFrom('');
      reload();
    },
    onError: (e) => setErr(apiError(e)),
  });

  const markers = (service.fields ?? []) as Row[];

  return (
    <div>
      <Card className="p-5">
        <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="flex flex-wrap items-center gap-1.5 text-base font-semibold text-gray-900">
              {categoryName && <><span>{categoryName}</span><ChevronRight className="h-4 w-4 text-gray-400" /></>}
              <span>{service.name}</span>
              {service.isActive === false && <Badge>Inactive</Badge>}
              {markers.some((f) => f.fieldType === 'menu') && <Badge tone="success">Menu</Badge>}
              {markers.some((f) => f.fieldType === 'booking') && <Badge tone="warning">Booking</Badge>}
            </h3>
            <p className="mt-0.5 text-sm text-gray-500">The questions providers answer when they set up this service</p>
          </div>
          <div className="flex items-center gap-1">
            <Button size="sm" variant="outline" onClick={() => setPreviewOpen(true)}>
              <Eye className="h-4 w-4" /> Preview
            </Button>
            <button onClick={onEdit} aria-label={`Edit ${service.name}`} title="Edit service" className="rounded-lg p-2 text-brand-600 hover:bg-brand-50">
              <Pencil className="h-4 w-4" />
            </button>
            <button onClick={onDelete} aria-label={`Delete ${service.name}`} title="Delete service" className="rounded-lg p-2 text-red-500 hover:bg-red-50">
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
        </div>

        {copySources.length > 0 && (
          <div className="mb-4 flex items-center gap-2 rounded-xl border border-gray-100 bg-gray-50/60 p-2">
            <Select value={copyFrom} onChange={(e) => setCopyFrom(e.target.value)} className="min-w-0 flex-1">
              <option value="">Prefill questions from another service…</option>
              {copySources.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.category?.name ? `${s.category.name} › ${s.name}` : s.name}
                </option>
              ))}
            </Select>
            <Button type="button" variant="outline" disabled={!copyFrom} loading={copy.isPending} onClick={() => copy.mutate(Number(copyFrom))} className="shrink-0">
              Prefill
            </Button>
          </div>
        )}
        {notice && <div className="mb-3 rounded-xl border border-brand-200 bg-brand-50 px-3 py-2 text-sm text-brand-700">{notice}</div>}
        {err && <div className="mb-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-600">{err}</div>}

        {fields.isLoading ? <Spinner /> : ordered.length === 0 ? (
          <p className="border-t border-gray-100 py-12 text-center text-sm text-gray-400">
            No questions yet. Add one, or prefill from a similar service.
          </p>
        ) : (
          <div className="grid grid-cols-1 border-t border-gray-100 md:grid-cols-2">
            {ordered.map((f, i) => (
              <QuestionCard
                key={f.id}
                field={f}
                number={i + 1}
                all={ordered}
                saving={setOptions.isPending && setOptions.variables?.id === f.id}
                onOptions={(options) => setOptions.mutate({ id: f.id, options })}
                onEdit={() => setEditing(f)}
                onDelete={() => setPendingFieldDelete(f)}
              />
            ))}
          </div>
        )}
      </Card>

      <div className="mt-4 flex justify-end">
        <Button onClick={() => setEditing({ fieldType: 'text', isRequired: false, category: 'basic_details' })}>
          <Plus className="h-4 w-4" /> Add New Options
        </Button>
      </div>

      {editing && (
        <QuestionModal
          subId={subId}
          fields={fields.data ?? []}
          initial={editing}
          onClose={() => setEditing(null)}
          onSaved={() => { reload(); setEditing(null); }}
        />
      )}

      <Modal open={previewOpen} onClose={() => setPreviewOpen(false)} title={`Preview — ${service.name}`}>
        <p className="mb-4 text-sm text-gray-500">
          How a service provider fills this in on their phone. Steps, order and conditional
          fields all come from what's configured here.
        </p>
        <OnboardingPreview fields={fields.data ?? []} onReorder={(rows) => reorder.mutate(rows)} saving={reorder.isPending} />
      </Modal>

      {pendingFieldDelete && (
        <ConfirmDialog
          open
          destructive
          title="Delete question"
          confirmLabel="Delete"
          loading={del.isPending}
          error={del.error ? apiError(del.error) : undefined}
          message={
            <>
              Remove <span className="font-semibold text-gray-900">“{pendingFieldDelete.fieldName}”</span> from{' '}
              {service.name}? Providers' answers to it are removed too.
            </>
          }
          onConfirm={() => del.mutate(pendingFieldDelete.id, { onSuccess: () => setPendingFieldDelete(null) })}
          onClose={() => { del.reset(); setPendingFieldDelete(null); }}
        />
      )}
    </div>
  );
}

/** What kind of answer a question takes, under its title (Figma: "Select all that applies"). */
const HINTS: Record<string, string> = {
  text: 'Short answer',
  number: 'A number',
  date: 'A date',
  dropdown: 'Pick one',
  boolean: 'Yes or no',
  file: 'File upload',
  image: 'Photo upload',
  pincode: 'Areas they serve',
  menu: 'Turns on their item menu',
  booking: 'Turns on slot booking',
};

/** One numbered question, drawn roughly as the provider sees it, with edit and delete. */
function QuestionCard({
  field: f,
  number,
  all,
  saving,
  onOptions,
  onEdit,
  onDelete,
}: {
  field: Row;
  number: number;
  all: Row[];
  saving: boolean;
  onOptions: (options: string[]) => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const options = optionsOf(f.fieldOptions);
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState('');
  const wide = f.fieldType === 'dropdown' && options.length > 3;
  const parent = f.dependsOnFieldId ? all.find((x) => x.id === f.dependsOnFieldId) : null;
  const box = 'rounded-lg border border-gray-200 px-3 py-2 text-xs text-gray-400';

  function addOption(e: FormEvent) {
    e.preventDefault();
    // Several at once, comma-separated; ignores ones already there.
    const fresh = draft.split(',').map((s) => s.trim()).filter((s) => s && !options.some((o) => o.toLowerCase() === s.toLowerCase()));
    if (fresh.length) onOptions([...options, ...fresh]);
    setDraft('');
    setAdding(false);
  }

  let body;
  switch (f.fieldType) {
    case 'dropdown':
      body = (
        <div className="flex flex-wrap items-center gap-2">
          {options.map((o) => (
            <span key={o} className="group/chip inline-flex items-center gap-1 rounded-lg border border-gray-200 px-3 py-1.5 text-xs text-gray-800">
              {o}
              <button
                onClick={() => onOptions(options.filter((x) => x !== o))}
                aria-label={`Remove option ${o}`}
                disabled={saving}
                className="invisible text-gray-400 hover:text-red-600 group-hover/chip:visible"
              >
                <X className="h-3 w-3" />
              </button>
            </span>
          ))}
          {adding ? (
            <form onSubmit={addOption} className="flex items-center gap-1">
              <Input
                autoFocus
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onBlur={() => !draft.trim() && setAdding(false)}
                placeholder="New option"
                aria-label={`New option for ${f.fieldName}`}
                className="h-8 w-40 text-xs"
              />
              <Button type="submit" size="sm" loading={saving}>Add</Button>
            </form>
          ) : (
            <button
              onClick={() => setAdding(true)}
              className="rounded-lg border border-gray-200 px-3 py-1.5 text-xs font-medium text-brand-600 hover:bg-brand-50"
            >
              + Add
            </button>
          )}
        </div>
      );
      break;
    case 'boolean':
      body = (
        <div className="space-y-2 text-xs text-gray-800">
          {['Yes', 'No'].map((o) => (
            <div key={o} className="flex items-center gap-2"><span className="h-4 w-4 rounded-full border border-gray-300" />{o}</div>
          ))}
        </div>
      );
      break;
    case 'file':
      body = <span className={cn(box, 'inline-flex items-center gap-1.5')}><Upload className="h-3.5 w-3.5" /> Upload {f.fieldName}</span>;
      break;
    case 'image':
      body = <span className={cn(box, 'inline-flex items-center gap-1.5')}><ImageIcon className="h-3.5 w-3.5" /> Upload photo</span>;
      break;
    case 'pincode':
      body = <span className={cn(box, 'inline-flex items-center gap-1.5')}><MapPin className="h-3.5 w-3.5" /> + Add area</span>;
      break;
    case 'menu':
      body = <span className={cn(box, 'inline-flex items-center gap-1.5 text-brand-600')}><Store className="h-3.5 w-3.5" /> Manage items</span>;
      break;
    case 'booking':
      body = <span className={cn(box, 'inline-flex items-center gap-1.5 text-brand-600')}><CalendarClock className="h-3.5 w-3.5" /> Set availability</span>;
      break;
    default:
      body = <div className={cn(box, 'w-48')}>{f.fieldType === 'date' ? 'dd/mm/yyyy' : 'Enter here'}</div>;
  }

  return (
    <div
      className={cn(
        'flex flex-col gap-3 border-b border-gray-100 p-4 md:odd:border-r',
        wide && 'md:col-span-2 md:odd:border-r-0',
      )}
      data-testid="question-card"
    >
      <div>
        <div className="flex items-start gap-2">
          <h4 className="flex-1 text-sm font-semibold text-gray-900">
            {number}. {f.fieldName}
            {f.isRequired && <span className="ml-0.5 text-red-500">*</span>}
          </h4>
          <Badge>{fieldCategoryLabel(f.category)}</Badge>
        </div>
        <p className="mt-0.5 text-xs text-gray-500">
          {HINTS[f.fieldType] ?? f.fieldType}
          {parent && <> · only if “{parent.fieldName}” is {f.dependsOnValue || 'answered'}</>}
        </p>
      </div>
      {body}
      <div className="mt-auto flex justify-end gap-1">
        <button onClick={onEdit} aria-label={`Edit ${f.fieldName}`} className="rounded p-1.5 text-brand-600 hover:bg-brand-50">
          <Pencil className="h-4 w-4" />
        </button>
        <button onClick={onDelete} aria-label={`Delete ${f.fieldName}`} className="rounded p-1.5 text-red-500 hover:bg-red-50">
          <Trash2 className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}

/** Add or edit one question. */
function QuestionModal({
  subId,
  fields,
  initial,
  onClose,
  onSaved,
}: {
  subId: number;
  fields: Row[];
  initial: Row;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [form, setForm] = useState<Row>(() =>
    initial.id
      ? {
          id: initial.id,
          fieldName: initial.fieldName,
          fieldType: initial.fieldType,
          fieldOptions: optionsOf(initial.fieldOptions).join(', '),
          category: initial.category,
          isRequired: initial.isRequired,
          sortOrder: initial.sortOrder,
          dependsOnFieldId: initial.dependsOnFieldId,
          dependsOnValue: initial.dependsOnValue,
        }
      : initial,
  );
  const [err, setErr] = useState<string | null>(null);
  const save = useMutation({
    mutationFn: (f: Row) => {
      const body: Row = {
        fieldName: f.fieldName,
        fieldType: f.fieldType || 'text',
        category: f.category || 'basic_details',
        isRequired: f.isRequired ?? false,
        sortOrder: f.sortOrder !== '' && f.sortOrder != null ? Number(f.sortOrder) : 0,
        dependsOnFieldId: f.dependsOnFieldId ?? null,
        dependsOnValue: f.dependsOnFieldId ? (f.dependsOnValue ?? null) : null,
      };
      if (f.fieldType === 'dropdown' && f.fieldOptions) body.fieldOptions = f.fieldOptions;
      return f.id
        ? api.patch(`/masters/subcategory-fields/${f.id}`, body)
        : api.post('/masters/subcategory-fields', { subcategoryId: subId, ...body });
    },
    onSuccess: onSaved,
    onError: (e) => setErr(apiError(e)),
  });

  const target = fields.find((f) => f.id === form.dependsOnFieldId);
  const targetOptions = target?.fieldType === 'boolean' ? ['true', 'false'] : target ? optionsOf(target.fieldOptions) : [];

  return (
    <Modal open onClose={onClose} title={form.id ? 'Edit question' : 'Add question'}>
      <form onSubmit={(e: FormEvent) => { e.preventDefault(); save.mutate(form); }} className="space-y-3">
        <div className="grid grid-cols-2 gap-3">
          <Field label="Question"><Input value={form.fieldName ?? ''} required onChange={(e) => setForm((s) => ({ ...s, fieldName: e.target.value }))} /></Field>
          <Field label="Answer type">
            <Select value={form.fieldType ?? 'text'} onChange={(e) => setForm((s) => ({ ...s, fieldType: e.target.value }))} className="w-full">
              {FIELD_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
            </Select>
          </Field>
        </div>
        {form.fieldType === 'dropdown' && (
          <Field label="Options (comma-separated)"><Input value={form.fieldOptions ?? ''} placeholder="e.g. Small, Medium, Large" onChange={(e) => setForm((s) => ({ ...s, fieldOptions: e.target.value }))} /></Field>
        )}
        <div className="grid grid-cols-2 gap-3">
          <Field label="Step">
            <Select value={form.category ?? 'basic_details'} onChange={(e) => setForm((s) => ({ ...s, category: e.target.value }))} className="w-full">
              {CATEGORY_OPTIONS.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
            </Select>
          </Field>
          <Field label="Sort order"><Input type="number" value={form.sortOrder ?? ''} onChange={(e) => setForm((s) => ({ ...s, sortOrder: e.target.value }))} /></Field>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Show only if">
            <Select
              value={form.dependsOnFieldId ?? ''}
              onChange={(e) => setForm((s) => ({ ...s, dependsOnFieldId: e.target.value ? Number(e.target.value) : null, dependsOnValue: null }))}
              className="w-full"
            >
              <option value="">Always shown</option>
              {fields.filter((f) => f.id !== form.id).map((f) => (
                <option key={f.id} value={f.id}>{f.fieldName}</option>
              ))}
            </Select>
          </Field>
          {form.dependsOnFieldId && (
            <Field label="...equals">
              {targetOptions.length > 0 ? (
                <Select value={form.dependsOnValue ?? ''} onChange={(e) => setForm((s) => ({ ...s, dependsOnValue: e.target.value }))} className="w-full">
                  <option value="">Select</option>
                  {targetOptions.map((o) => <option key={o} value={o}>{o}</option>)}
                </Select>
              ) : (
                <Input value={form.dependsOnValue ?? ''} onChange={(e) => setForm((s) => ({ ...s, dependsOnValue: e.target.value }))} />
              )}
            </Field>
          )}
        </div>
        <label className="flex items-center gap-2 text-sm font-medium text-gray-700">
          <input type="checkbox" checked={form.isRequired ?? false} onChange={(e) => setForm((s) => ({ ...s, isRequired: e.target.checked }))} className="h-4 w-4 rounded border-gray-300 text-brand-500" /> Required
        </label>
        {err && <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-600">{err}</div>}
        <div className="flex justify-end gap-2 pt-1">
          <Button type="button" variant="ghost" onClick={onClose}>Cancel</Button>
          <Button type="submit" loading={save.isPending}>{form.id ? 'Save question' : 'Add question'}</Button>
        </div>
      </form>
    </Modal>
  );
}
