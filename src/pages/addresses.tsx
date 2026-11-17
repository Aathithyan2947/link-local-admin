import { useEffect, useRef, useState, type FormEvent } from 'react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Search, Upload, SlidersHorizontal, ArrowUp, ArrowDown, Trash2, Plus, Check, X, Pencil } from 'lucide-react';
import { api, apiError, type ApiResponse, type PaginationMeta } from '@/lib/api';
import { LOCALITY_LIMITS, localityError, normalizeLocality, pincodeError } from '@/lib/locality-rules';
import { cn } from '@/lib/utils';
import { PageHeader } from '@/components/layout/app-layout';
import { Badge, Card, Spinner } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input, Select, Field } from '@/components/ui/input';
import { Modal } from '@/components/ui/modal';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { DataTable, type Column } from '@/components/ui/data-table';
import { ComplexAutocomplete, type PlaceAddress } from '@/components/complex-autocomplete';
import { ImportLocalitiesDialog } from '@/components/import-localities-dialog';

export function AddressesPage() {
  const [tab, setTab] = useState<'list' | 'format'>('list');
  return (
    <div>
      <PageHeader
        breadcrumb="Admin › Masters & Controls › Address Master"
        title="Address Master"
        subtitle="Curated directory of complexes & localities — the source of truth for the app's search autocomplete & 2 km nearby autofill. Residents' flat / plot numbers are never stored here."
      />
      <div className="mb-5 inline-flex rounded-xl bg-gray-100 p-1">
        {([['list', 'Localities'], ['format', 'Form Format']] as const).map(([k, label]) => (
          <button
            key={k}
            onClick={() => setTab(k)}
            className={cn(
              'rounded-lg px-4 py-2 text-sm font-semibold transition-colors',
              tab === k ? 'bg-white text-brand-600 shadow-sm' : 'text-gray-500',
            )}
          >
            {label}
          </button>
        ))}
      </div>
      {tab === 'list' ? <MasterList /> : <FormFormatEditor />}
    </div>
  );
}

// ── Localities (Address Master) tab ──────────────────────────
interface MasterRow {
  id: number;
  complex: string | null;
  lane1: string | null;
  lane2: string | null;
  area: string | null;
  suburb: string | null;
  pincode: string | null;
  latitude: number | null;
  longitude: number | null;
  status: 'pending' | 'approved' | 'rejected';
  source: string;
  city: string;
  state: string | null;
  createdAt: string;
}

type MasterForm = {
  id?: number;
  cityId?: number;
  complex?: string;
  lane1?: string;
  lane2?: string;
  area?: string;
  suburb?: string;
  pincode?: string;
  latitude?: string;
  longitude?: string;
};

const STATUS_TONE: Record<MasterRow['status'], 'success' | 'warning' | 'danger'> = {
  approved: 'success',
  pending: 'warning',
  rejected: 'danger',
};

const STATUS_LABEL: Record<MasterRow['status'], string> = {
  approved: 'Approved',
  pending: 'Pending',
  rejected: 'Rejected',
};

/** A locality's name for dialogs: the building, else the most specific part it has. */
const nameOf = (r: MasterRow) => r.complex || r.area || r.lane2 || r.lane1 || r.suburb || r.city;

/** The rest of the address under the building name, in one line. */
const addressLine = (r: MasterRow) =>
  [r.lane1, r.lane2, r.area, r.suburb, r.city].filter((v) => v && v.trim()).join(', ');

/** "10 May, 2026, 10:34AM" (Figma). */
function createdOn(value: string) {
  const d = new Date(value);
  const month = d.toLocaleString('en-IN', { month: 'short' });
  const h = d.getHours() % 12 || 12;
  const m = String(d.getMinutes()).padStart(2, '0');
  return `${d.getDate()} ${month}, ${d.getFullYear()}, ${h}:${m}${d.getHours() < 12 ? 'AM' : 'PM'}`;
}

type BulkAction = 'approve' | 'reject' | 'delete';
const BULK_DONE: Record<BulkAction, string> = { approve: 'approved', reject: 'rejected', delete: 'deleted' };

// Every field in the admin "Add locality" form is mandatory. The per-city Form Format only
// governs the resident-facing address form in the app — it does NOT apply to this curated
// master, where a complete locality record is always required.
const REQUIRED_TEXT_FIELDS: { key: keyof MasterForm; label: string; max: number }[] = [
  { key: 'complex', label: 'Complex / Building name', max: LOCALITY_LIMITS.complex },
  { key: 'lane1', label: 'Lane 1', max: LOCALITY_LIMITS.text },
  { key: 'lane2', label: 'Lane 2', max: LOCALITY_LIMITS.text },
  { key: 'area', label: 'Area', max: LOCALITY_LIMITS.text },
  { key: 'suburb', label: 'Suburb', max: LOCALITY_LIMITS.text },
];

/** Each locality field's problem (or null), by the same rules the backend applies. */
function fieldErrors(form: MasterForm): Partial<Record<keyof MasterForm, string | null>> {
  const out: Partial<Record<keyof MasterForm, string | null>> = {};
  for (const { key, label, max } of REQUIRED_TEXT_FIELDS) out[key] = localityError(label, form[key] as string, max);
  out.pincode = pincodeError(form.pincode);
  return out;
}

function MasterList() {
  const qc = useQueryClient();
  const [page, setPage] = useState(1);
  const [q, setQ] = useState('');
  // Applied filters; the Filter panel edits a draft and applies it on "Apply".
  const [status, setStatus] = useState('all');
  const [cityFilter, setCityFilter] = useState<number | undefined>();
  const [notice, setNotice] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState<MasterForm>({});
  const [formError, setFormError] = useState<string | null>(null);
  // Field errors show once a field has content, or for every field after a Save attempt.
  const [triedSave, setTriedSave] = useState(false);
  const [rejectTarget, setRejectTarget] = useState<MasterRow | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<MasterRow | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  // Ticked rows on this page, for the bulk bar (BUG-110). A new page or filter starts empty.
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [bulkConfirm, setBulkConfirm] = useState<'reject' | 'delete' | null>(null);
  useEffect(() => setSelected(new Set()), [page, q, status, cityFilter]);

  const { data, isFetching } = useQuery({
    queryKey: ['address-master', page, q, status, cityFilter],
    queryFn: async () =>
      (
        await api.get<ApiResponse<MasterRow[]> & { meta: PaginationMeta }>('/addresses/admin/master', {
          params: { page, pageSize: 10, q: q || undefined, status, cityId: cityFilter },
        })
      ).data,
    placeholderData: keepPreviousData,
  });

  // Deleting the last rows of the last page leaves it empty: step back to one that has rows.
  useEffect(() => {
    if (data && !data.data.length && page > 1) setPage(Math.max(1, data.meta.totalPages));
  }, [data, page]);

  const { data: cities } = useQuery({
    queryKey: ['cities-all'],
    queryFn: async () =>
      (await api.get<ApiResponse<City[]>>('/masters/cities', { params: { pageSize: 100 } })).data.data,
  });

  const review = useMutation({
    mutationFn: ({ id, status }: { id: number; status: 'approved' | 'rejected' }) =>
      api.patch(`/addresses/admin/master/${id}/review`, { status }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['address-master'] }),
  });

  const remove = useMutation({
    mutationFn: (id: number) => api.delete(`/addresses/admin/master/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['address-master'] }),
  });

  const bulk = useMutation({
    mutationFn: ({ ids, action }: { ids: number[]; action: BulkAction }) =>
      api.post<ApiResponse<{ count: number }>>('/addresses/admin/master/bulk', { ids, action }),
    onSuccess: (res, { action }) => {
      const n = res.data.data.count;
      setNotice(`${n} ${n === 1 ? 'locality' : 'localities'} ${BULK_DONE[action]}.`);
      setSelected(new Set());
      qc.invalidateQueries({ queryKey: ['address-master'] });
    },
    onError: (err) => setNotice(apiError(err)),
  });

  const save = useMutation({
    mutationFn: (payload: MasterForm) => {
      const tidy = (v?: string) => (v ? normalizeLocality(v) : undefined) || undefined;
      const body = {
        cityId: payload.cityId,
        complex: tidy(payload.complex),
        lane1: tidy(payload.lane1),
        lane2: tidy(payload.lane2),
        area: tidy(payload.area),
        suburb: tidy(payload.suburb),
        pincode: payload.pincode?.replace(/\s/g, '') || undefined,
        latitude: Number(payload.latitude),
        longitude: Number(payload.longitude),
      };
      return payload.id
        ? api.patch(`/addresses/admin/master/${payload.id}`, body)
        : api.post('/addresses/admin/master', body);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['address-master'] });
      setModalOpen(false);
      setForm({});
    },
    onError: (err) => setFormError(apiError(err)),
  });


  function openCreate() {
    setForm({ cityId: cities?.[0]?.id });
    setFormError(null);
    setTriedSave(false);
    setModalOpen(true);
  }
  function openEdit(r: MasterRow) {
    setForm({
      id: r.id,
      cityId: cities?.find((c) => c.name === r.city)?.id,
      complex: r.complex ?? '',
      lane1: r.lane1 ?? '',
      lane2: r.lane2 ?? '',
      area: r.area ?? '',
      suburb: r.suburb ?? '',
      pincode: r.pincode ?? '',
      latitude: r.latitude != null ? String(r.latitude) : '',
      longitude: r.longitude != null ? String(r.longitude) : '',
    });
    setFormError(null);
    setTriedSave(false);
    setModalOpen(true);
  }
  /**
   * Fills the form from a picked Google place: its name and coordinates, plus whichever of
   * lane 1 / area / suburb / pincode Google knows and that pass the master's rules. Fields
   * Google can't fill keep what the admin typed.
   */
  function applyPlace(name: string, place: PlaceAddress | null) {
    setForm((s) => {
      const next: MasterForm = { ...s, complex: normalizeLocality(name).slice(0, LOCALITY_LIMITS.complex) };
      if (!place) return next;
      next.latitude = place.latitude.toFixed(7);
      next.longitude = place.longitude.toFixed(7);
      const text = (key: 'lane1' | 'area' | 'suburb', label: string, v: string | null) => {
        if (v && !localityError(label, v, LOCALITY_LIMITS.text)) next[key] = normalizeLocality(v);
      };
      text('lane1', 'Lane 1', place.lane1);
      text('area', 'Area', place.area);
      text('suburb', 'Suburb', place.suburb);
      const pin = place.pincode?.replace(/\s/g, '');
      if (pin && !pincodeError(pin)) next.pincode = pin;
      return next;
    });
    setFormError(place ? null : "Couldn't look up that place's location — enter latitude / longitude by hand.");
  }

  const errors = fieldErrors(form);
  /** A field's problem, once it has content or after a Save attempt — not while still empty. */
  const shownError = (key: keyof MasterForm) => (triedSave || form[key] ? (errors[key] ?? null) : null);

  function submit(e: FormEvent) {
    e.preventDefault();
    if (!form.cityId) {
      setFormError('City is required');
      return;
    }
    // Every locality field is required, and held to the shared length/character rules;
    // the fields themselves show what's wrong.
    setTriedSave(true);
    if (Object.values(fieldErrors(form)).some(Boolean)) {
      setFormError('Fix the highlighted fields to save this locality.');
      return;
    }
    // Latitude / Longitude are always mandatory and must be valid coordinates.
    if (!form.latitude?.trim()) {
      setFormError('Latitude is required');
      return;
    }
    const lat = Number(form.latitude);
    if (!Number.isFinite(lat) || lat < -90 || lat > 90) {
      setFormError('Latitude must be a number between -90 and 90');
      return;
    }
    if (!form.longitude?.trim()) {
      setFormError('Longitude is required');
      return;
    }
    const lng = Number(form.longitude);
    if (!Number.isFinite(lng) || lng < -180 || lng > 180) {
      setFormError('Longitude must be a number between -180 and 180');
      return;
    }
    setFormError(null);
    save.mutate(form);
  }

  const rows = data?.data ?? [];
  const allTicked = rows.length > 0 && rows.every((r) => selected.has(r.id));
  function toggle(id: number) {
    setSelected((cur) => {
      const next = new Set(cur);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }
  const iconBtn = 'rounded-lg p-1.5 transition-colors';

  const columns: Column<MasterRow>[] = [
    {
      header: (
        <input
          type="checkbox"
          aria-label="Select all on this page"
          checked={allTicked}
          onChange={() => setSelected(allTicked ? new Set() : new Set(rows.map((r) => r.id)))}
          className="h-4 w-4 accent-brand-600"
        />
      ),
      className: 'w-10',
      cell: (r) => (
        <input
          type="checkbox"
          aria-label={`Select ${nameOf(r)}`}
          checked={selected.has(r.id)}
          onChange={() => toggle(r.id)}
          className="h-4 w-4 accent-brand-600"
        />
      ),
    },
    { header: '#', cell: (_r, i) => (page - 1) * 10 + i + 1, className: 'w-12 text-gray-400' },
    {
      header: 'Address',
      cell: (r) => (
        <div className="min-w-64">
          <div className="font-medium text-gray-900">{r.complex?.trim() || '—'}</div>
          <div className="text-xs text-gray-500">{addressLine(r)}</div>
        </div>
      ),
    },
    { header: 'Pin Code', cell: (r) => r.pincode?.trim() || '—' },
    { header: 'Status', cell: (r) => <Badge tone={STATUS_TONE[r.status]}>{STATUS_LABEL[r.status]}</Badge> },
    { header: 'Created on', className: 'whitespace-nowrap', cell: (r) => createdOn(r.createdAt) },
    {
      header: 'Action',
      className: 'w-44',
      cell: (r) => (
        <div className="flex items-center gap-1">
          {r.status !== 'approved' && (
            <button
              onClick={() => review.mutate({ id: r.id, status: 'approved' })}
              className={cn(iconBtn, 'text-brand-600 hover:bg-brand-50')}
              title="Approve"
              aria-label={`Approve ${nameOf(r)}`}
            >
              <Check className="h-4 w-4" />
            </button>
          )}
          {r.status !== 'rejected' && (
            <button
              onClick={() => setRejectTarget(r)}
              className={cn(iconBtn, 'text-amber-600 hover:bg-amber-50')}
              title="Reject"
              aria-label={`Reject ${nameOf(r)}`}
            >
              <X className="h-4 w-4" />
            </button>
          )}
          <button
            onClick={() => openEdit(r)}
            className={cn(iconBtn, 'text-brand-600 hover:bg-brand-50')}
            title="Edit"
            aria-label={`Edit ${nameOf(r)}`}
          >
            <Pencil className="h-4 w-4" />
          </button>
          <button
            onClick={() => setDeleteTarget(r)}
            className={cn(iconBtn, 'text-red-500 hover:bg-red-50')}
            title="Delete"
            aria-label={`Delete ${nameOf(r)}`}
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
      ),
    },
  ];

  return (
    <div>
      {notice && (
        <div className="mb-4 flex items-center justify-between rounded-xl border border-brand-200 bg-brand-50 px-4 py-2.5 text-sm text-brand-700">
          <span>{notice}</span>
          <button onClick={() => setNotice(null)} className="text-brand-500 hover:text-brand-700">✕</button>
        </div>
      )}
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-64">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
          <Input value={q} onChange={(e) => { setPage(1); setQ(e.target.value); }} placeholder="Search building, lane, area, suburb, city, pincode..." className="pl-10" />
        </div>
        <Select
          aria-label="Status"
          value={status}
          onChange={(e) => { setPage(1); setStatus(e.target.value); }}
          className="w-44"
        >
          {STATUS_OPTIONS.map(([v, label]) => (
            <option key={v} value={v}>{label}</option>
          ))}
        </Select>
        <FilterMenu
          cityId={cityFilter}
          cities={cities ?? []}
          onApply={(cityId) => {
            setPage(1);
            setCityFilter(cityId);
          }}
        />
        <Button variant="outline" onClick={openCreate}>
          <Plus className="h-4 w-4" /> Add Locality
        </Button>
        <Button onClick={() => setImportOpen(true)}>
          <Upload className="h-4 w-4" /> Upload Excel Sheet
        </Button>
      </div>
      {selected.size > 0 && (
        <div
          role="region"
          aria-label="Bulk actions"
          className="mb-3 flex flex-wrap items-center gap-2 rounded-xl border border-brand-200 bg-brand-50 px-4 py-2 text-sm"
        >
          <span className="mr-2 font-semibold text-brand-700">{selected.size} selected</span>
          <Button
            size="sm"
            loading={bulk.isPending && bulk.variables?.action === 'approve'}
            onClick={() => bulk.mutate({ ids: [...selected], action: 'approve' })}
          >
            <Check className="h-4 w-4" /> Approve
          </Button>
          <Button size="sm" variant="outline" onClick={() => setBulkConfirm('reject')}>
            <X className="h-4 w-4" /> Reject
          </Button>
          <Button size="sm" variant="outline" className="text-red-600" onClick={() => setBulkConfirm('delete')}>
            <Trash2 className="h-4 w-4" /> Delete
          </Button>
          <button onClick={() => setSelected(new Set())} className="ml-auto text-gray-500 hover:text-gray-700">
            Clear selection
          </button>
        </div>
      )}
      <ImportLocalitiesDialog
        open={importOpen}
        onClose={() => setImportOpen(false)}
        onImported={() => qc.invalidateQueries({ queryKey: ['address-master'] })}
      />
      <DataTable
        columns={columns}
        rows={rows}
        meta={data?.meta}
        loading={isFetching && !data}
        onPageChange={setPage}
        rowKey={(r) => r.id}
        rowClassName={(r) => (selected.has(r.id) ? 'bg-brand-50/40' : undefined)}
        emptyMessage="No localities found"
        itemLabel="Addresses"
        numberedPages
      />

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={`${form.id ? 'Edit' : 'Add'} locality`}>
        <form onSubmit={submit} className="space-y-4">
          <Field label="City" required>
            <Select
              value={form.cityId ?? ''}
              onChange={(e) => setForm((s) => ({ ...s, cityId: Number(e.target.value) }))}
              className="w-full"
            >
              <option value="">Select...</option>
              {(cities ?? []).map((c) => (
                <option key={c.id} value={c.id}>{c.name}{c.state ? `, ${c.state}` : ''}</option>
              ))}
            </Select>
          </Field>
          <Field label="Complex / Building name" required error={shownError('complex')}>
            <ComplexAutocomplete<MasterRow>
              value={form.complex ?? ''}
              onChange={(v) => setForm((s) => ({ ...s, complex: v }))}
              cityId={form.cityId}
              excludeId={form.id}
              maxLength={LOCALITY_LIMITS.complex}
              onPickPlace={applyPlace}
              onPickMaster={openEdit}
            />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Lane 1" required error={shownError('lane1')}><Input value={form.lane1 ?? ''} maxLength={LOCALITY_LIMITS.text} onChange={(e) => setForm((s) => ({ ...s, lane1: e.target.value }))} /></Field>
            <Field label="Lane 2" required error={shownError('lane2')}><Input value={form.lane2 ?? ''} maxLength={LOCALITY_LIMITS.text} onChange={(e) => setForm((s) => ({ ...s, lane2: e.target.value }))} /></Field>
            <Field label="Area" required error={shownError('area')}><Input value={form.area ?? ''} maxLength={LOCALITY_LIMITS.text} onChange={(e) => setForm((s) => ({ ...s, area: e.target.value }))} /></Field>
            <Field label="Suburb" required error={shownError('suburb')}><Input value={form.suburb ?? ''} maxLength={LOCALITY_LIMITS.text} onChange={(e) => setForm((s) => ({ ...s, suburb: e.target.value }))} /></Field>
            <Field label="Pincode" required error={shownError('pincode')}><Input value={form.pincode ?? ''} inputMode="numeric" maxLength={6} onChange={(e) => setForm((s) => ({ ...s, pincode: e.target.value.replace(/\D/g, '') }))} /></Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Latitude" required><Input value={form.latitude ?? ''} onChange={(e) => setForm((s) => ({ ...s, latitude: e.target.value }))} placeholder="e.g. 19.2700000" /></Field>
            <Field label="Longitude" required><Input value={form.longitude ?? ''} onChange={(e) => setForm((s) => ({ ...s, longitude: e.target.value }))} placeholder="e.g. 72.9690000" /></Field>
          </div>
          <p className="text-xs text-gray-400">Search the complex to autofill its address and coordinates, or type everything by hand. The complex/building name powers search autofill; latitude / longitude power the app's 2&nbsp;km nearby-autofill. Residents' flat / plot numbers are never stored here.</p>
          {formError && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-600">{formError}</div>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={() => setModalOpen(false)}>Cancel</Button>
            {/* Clickable at first so a Save attempt can reveal what's missing; then held until fixed. */}
            <Button
              type="submit"
              loading={save.isPending}
              disabled={triedSave && Object.values(errors).some(Boolean)}
            >
              {form.id ? 'Save changes' : 'Create'}
            </Button>
          </div>
        </form>
      </Modal>

      {rejectTarget && (
        <ConfirmDialog
          open
          destructive
          title="Reject locality"
          confirmLabel="Reject"
          loading={review.isPending}
          message={
            <>
              Reject{' '}
              <span className="font-semibold text-gray-900">
                “{rejectTarget.complex || rejectTarget.area || rejectTarget.lane2 || rejectTarget.lane1 || rejectTarget.suburb || rejectTarget.city}”
              </span>
              ? It will no longer be suggested to users in the app. Members who already live there keep
              their address, and their verification isn't affected.
            </>
          }
          onConfirm={() =>
            review.mutate(
              { id: rejectTarget.id, status: 'rejected' },
              { onSettled: () => setRejectTarget(null) },
            )
          }
          onClose={() => setRejectTarget(null)}
        />
      )}

      {deleteTarget && (
        <ConfirmDialog
          open
          destructive
          title="Delete locality"
          confirmLabel="Delete"
          loading={remove.isPending}
          error={remove.error ? apiError(remove.error) : undefined}
          message={
            <>
              Delete <span className="font-semibold text-gray-900">“{nameOf(deleteTarget)}”</span> from the
              Address Master? It stops being suggested in the app. Members who live there keep their address.
              If someone enters it again, it comes back as Pending.
            </>
          }
          onConfirm={() =>
            remove.mutate(deleteTarget.id, {
              onSuccess: () => {
                setNotice(`“${nameOf(deleteTarget)}” deleted.`);
                setDeleteTarget(null);
              },
            })
          }
          onClose={() => {
            remove.reset();
            setDeleteTarget(null);
          }}
        />
      )}

      {bulkConfirm && (
        <ConfirmDialog
          open
          destructive
          title={bulkConfirm === 'delete' ? 'Delete localities' : 'Reject localities'}
          confirmLabel={`${bulkConfirm === 'delete' ? 'Delete' : 'Reject'} ${selected.size}`}
          loading={bulk.isPending}
          message={
            bulkConfirm === 'delete' ? (
              <>
                Delete{' '}
                <span className="font-semibold text-gray-900">
                  {selected.size} selected {selected.size === 1 ? 'locality' : 'localities'}
                </span>{' '}
                from the Address Master? They stop being suggested in the app. Members who live there keep
                their address. Any that are entered again come back as Pending.
              </>
            ) : (
              <>
                Reject{' '}
                <span className="font-semibold text-gray-900">
                  {selected.size} selected {selected.size === 1 ? 'locality' : 'localities'}
                </span>
                ? They will no longer be suggested to users in the app. Members who already live there keep
                their address, and their verification isn't affected.
              </>
            )
          }
          onConfirm={() =>
            bulk.mutate({ ids: [...selected], action: bulkConfirm }, { onSettled: () => setBulkConfirm(null) })
          }
          onClose={() => setBulkConfirm(null)}
        />
      )}
    </div>
  );
}

const STATUS_OPTIONS = [
  ['all', 'All Status'],
  ['pending', 'Pending Approval'],
  ['approved', 'Approved'],
  ['rejected', 'Rejected'],
] as const;

/**
 * The Filter button and its panel (city; status sits in the toolbar, as in the Figma). Edits a
 * draft so the list only reloads on Apply; Clear resets it. Closes on Apply, an outside click or Esc.
 */
function FilterMenu({
  cityId,
  cities,
  onApply,
}: {
  cityId?: number;
  cities: City[];
  onApply: (cityId?: number) => void;
}) {
  const [open, setOpen] = useState(false);
  const [draftCity, setDraftCity] = useState<number | undefined>(cityId);
  const boxRef = useRef<HTMLDivElement>(null);
  const activeCount = cityId ? 1 : 0;

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!boxRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  function toggle() {
    // Each opening starts from what's applied, not from an abandoned draft.
    setDraftCity(cityId);
    setOpen((o) => !o);
  }

  return (
    <div ref={boxRef} className="relative">
      <Button variant="outline" onClick={toggle} aria-expanded={open} aria-haspopup="dialog">
        <SlidersHorizontal className="h-4 w-4" /> Filter
        {activeCount > 0 && (
          <span className="ml-0.5 rounded-full bg-brand-600 px-1.5 text-xs font-semibold text-white">{activeCount}</span>
        )}
      </Button>
      {open && (
        <div
          role="dialog"
          aria-label="Filter localities"
          className="absolute right-0 top-full z-30 mt-2 w-72 space-y-4 rounded-2xl border border-gray-200 bg-white p-4 shadow-lg"
        >
          <Field label="City">
            <Select
              value={draftCity ?? ''}
              onChange={(e) => setDraftCity(e.target.value ? Number(e.target.value) : undefined)}
              className="w-full"
            >
              <option value="">All Cities</option>
              {cities.map((c) => (
                <option key={c.id} value={c.id}>{c.name}{c.state ? `, ${c.state}` : ''}</option>
              ))}
            </Select>
          </Field>
          <div className="flex justify-end gap-2">
            <Button
              variant="ghost"
              onClick={() => {
                setDraftCity(undefined);
                onApply(undefined);
                setOpen(false);
              }}
            >
              Clear
            </Button>
            <Button
              onClick={() => {
                onApply(draftCity);
                setOpen(false);
              }}
            >
              Apply
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

// ── Form Format tab ──────────────────────────────────────────
interface FieldConfig {
  fieldKey: string;
  label: string;
  isRequired: boolean;
  isVisible: boolean;
  sortOrder: number;
}

const FIELD_CATALOG: Record<string, string> = {
  flat_wing: 'Flat No. / Wing / House / Plot',
  house_no: 'House No.',
  building: 'Building / Apartment name',
  lane1: 'Lane 1',
  lane2: 'Lane 2',
  street: 'Street',
  sector: 'Sector',
  area: 'Area',
  suburb: 'Suburb',
  district: 'District',
  landmark: 'Landmark',
  pincode: 'Pincode',
  state: 'State',
};

interface City { id: number; name: string; state: string | null }

function FormFormatEditor() {
  const [cityId, setCityId] = useState<number | null>(null);
  const [fields, setFields] = useState<FieldConfig[]>([]);
  const [saved, setSaved] = useState(false);

  const { data: cities } = useQuery({
    queryKey: ['cities-all'],
    queryFn: async () =>
      (await api.get<ApiResponse<City[]>>('/masters/cities', { params: { pageSize: 100 } })).data.data,
  });

  useEffect(() => {
    if (cityId == null && cities && cities.length) setCityId(cities[0].id);
  }, [cities, cityId]);

  const { isFetching } = useQuery({
    queryKey: ['city-fields', cityId],
    queryFn: async () => {
      const res = await api.get<ApiResponse<FieldConfig[]>>(`/addresses/admin/city-fields/${cityId}`);
      setFields(res.data.data);
      return res.data.data;
    },
    enabled: cityId != null,
  });

  const save = useMutation({
    mutationFn: () =>
      api.put(`/addresses/admin/city-fields/${cityId}`, {
        fields: fields.map((f, i) => ({ ...f, sortOrder: i + 1 })),
      }),
    onSuccess: () => {
      setSaved(true);
      setTimeout(() => setSaved(false), 2500);
    },
  });

  const update = (i: number, patch: Partial<FieldConfig>) =>
    setFields((fs) => fs.map((f, idx) => (idx === i ? { ...f, ...patch } : f)));
  const move = (i: number, dir: -1 | 1) =>
    setFields((fs) => {
      const j = i + dir;
      if (j < 0 || j >= fs.length) return fs;
      const next = [...fs];
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });
  const remove = (i: number) => setFields((fs) => fs.filter((_, idx) => idx !== i));
  const addField = (key: string) =>
    setFields((fs) => [...fs, { fieldKey: key, label: FIELD_CATALOG[key] ?? key, isRequired: false, isVisible: true, sortOrder: fs.length + 1 }]);

  const available = Object.keys(FIELD_CATALOG).filter((k) => !fields.some((f) => f.fieldKey === k));

  return (
    <Card className="p-6">
      <div className="mb-5 flex flex-wrap items-end gap-4">
        <Field label="City">
          <Select value={cityId ?? ''} onChange={(e) => setCityId(Number(e.target.value))} className="min-w-56">
            {(cities ?? []).map((c) => (
              <option key={c.id} value={c.id}>{c.name}{c.state ? `, ${c.state}` : ''}</option>
            ))}
          </Select>
        </Field>
        <p className="text-sm text-gray-500">
          Configure which fields the app's address form shows for this city, and which are required.
        </p>
      </div>

      {isFetching && fields.length === 0 ? (
        <Spinner />
      ) : (
        <>
          <div className="overflow-hidden rounded-xl border border-gray-100">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-gray-100 bg-gray-50/60 text-xs uppercase tracking-wide text-gray-500">
                  <th className="px-4 py-3 text-left font-semibold">Order</th>
                  <th className="px-4 py-3 text-left font-semibold">Field</th>
                  <th className="px-4 py-3 text-left font-semibold">Label (shown to user)</th>
                  <th className="px-4 py-3 text-center font-semibold">Visible</th>
                  <th className="px-4 py-3 text-center font-semibold">Required</th>
                  <th className="px-4 py-3" />
                </tr>
              </thead>
              <tbody>
                {fields.map((f, i) => (
                  <tr key={f.fieldKey} className="border-b border-gray-50 last:border-0">
                    <td className="px-4 py-2">
                      <div className="flex gap-1">
                        <button onClick={() => move(i, -1)} disabled={i === 0} className="rounded p-1 text-gray-400 hover:bg-gray-100 disabled:opacity-30"><ArrowUp className="h-4 w-4" /></button>
                        <button onClick={() => move(i, 1)} disabled={i === fields.length - 1} className="rounded p-1 text-gray-400 hover:bg-gray-100 disabled:opacity-30"><ArrowDown className="h-4 w-4" /></button>
                      </div>
                    </td>
                    <td className="px-4 py-2 font-mono text-xs text-gray-500">{f.fieldKey}</td>
                    <td className="px-4 py-2">
                      <Input value={f.label} onChange={(e) => update(i, { label: e.target.value })} className="h-9" />
                    </td>
                    <td className="px-4 py-2 text-center">
                      <input type="checkbox" checked={f.isVisible} onChange={(e) => update(i, { isVisible: e.target.checked })} className="h-4 w-4 rounded border-gray-300 text-brand-500" />
                    </td>
                    <td className="px-4 py-2 text-center">
                      <input type="checkbox" checked={f.isRequired} onChange={(e) => update(i, { isRequired: e.target.checked })} className="h-4 w-4 rounded border-gray-300 text-brand-500" />
                    </td>
                    <td className="px-4 py-2 text-right">
                      <button onClick={() => remove(i)} className="rounded p-1.5 text-gray-400 hover:bg-gray-100 hover:text-red-600"><Trash2 className="h-4 w-4" /></button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="mt-4 flex items-center justify-between gap-3">
            {available.length > 0 ? (
              <Select value="" onChange={(e) => e.target.value && addField(e.target.value)} className="max-w-xs">
                <option value="">+ Add a field…</option>
                {available.map((k) => (<option key={k} value={k}>{FIELD_CATALOG[k]}</option>))}
              </Select>
            ) : <span />}
            <div className="flex items-center gap-3">
              {saved && <span className="text-sm font-medium text-brand-600">Saved ✓</span>}
              <Button onClick={() => save.mutate()} loading={save.isPending} disabled={cityId == null}>
                <Plus className="hidden" /> Save form format
              </Button>
            </div>
          </div>
        </>
      )}
    </Card>
  );
}
