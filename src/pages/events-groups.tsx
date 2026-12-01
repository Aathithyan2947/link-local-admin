import { useState, type FormEvent, type ReactNode } from 'react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Search } from 'lucide-react';
import { api, apiError, type ApiResponse, type PaginationMeta } from '@/lib/api';
import { formatDate, formatDateTime } from '@/lib/utils';
import { PageHeader } from '@/components/layout/app-layout';
import { Field, Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/card';
import { DataTable, type Column } from '@/components/ui/data-table';
import { Modal } from '@/components/ui/modal';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = Record<string, any>;

function ListPage({
  title,
  endpoint,
  queryKey,
  columns,
  notice,
}: {
  title: string;
  endpoint: string;
  queryKey: string;
  columns: Column<Row>[];
  /** Shown above the table, e.g. what an action just did. */
  notice?: ReactNode;
}) {
  const [page, setPage] = useState(1);
  const [q, setQ] = useState('');
  const { data, isFetching } = useQuery({
    queryKey: [queryKey, page, q],
    queryFn: async () =>
      (
        await api.get<ApiResponse<Row[]> & { meta: PaginationMeta }>(endpoint, {
          params: { page, pageSize: 10, q: q || undefined },
        })
      ).data,
    placeholderData: keepPreviousData,
  });

  return (
    <div>
      <PageHeader breadcrumb="Admin" title={title} />
      <div className="mb-4 relative max-w-md">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
        <Input
          value={q}
          onChange={(e) => {
            setPage(1);
            setQ(e.target.value);
          }}
          placeholder={`Search ${title.toLowerCase()}...`}
          className="pl-10"
        />
      </div>
      {notice}
      <DataTable
        columns={columns}
        rows={data?.data ?? []}
        meta={data?.meta}
        loading={isFetching && !data}
        onPageChange={setPage}
        rowKey={(r) => r.id}
      />
    </div>
  );
}

/** "6:00 pm": an event's start time, a wall-clock value the API sends on 1970-01-01 UTC. */
function wallClock(startTime?: string | null): string {
  if (!startTime) return '';
  const [h, m] = startTime.slice(11, 16).split(':').map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`;
}

/** "Sat, 12 Dec 2026 at 6:00 pm" for a calendar date ("2026-12-12") and a time ("18:00"). */
function describeWhen(date: string, time: string): string {
  const day = new Date(`${date}T00:00:00Z`).toLocaleDateString('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
  return `${day.replace(/^(\w+) /, '$1, ')} at ${wallClock(`1970-01-01T${time}`)}`;
}

/**
 * Moves an event to a new date and time, also after people joined, when the host can't
 * (BUG-121). The server checks it's ahead and free in the series, tells attendees and the
 * host, and logs it.
 */
function ChangeDateModal({ event, onClose, onDone }: { event: Row | null; onClose: () => void; onDone: (msg: string) => void }) {
  const qc = useQueryClient();
  const [date, setDate] = useState('');
  const [time, setTime] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [openFor, setOpenFor] = useState<number | null>(null);
  if (event && openFor !== event.id) {
    setOpenFor(event.id);
    setDate(String(event.date ?? '').slice(0, 10));
    setTime(String(event.startTime ?? '').slice(11, 16));
    setErr(null);
  }
  const save = useMutation({
    mutationFn: async () =>
      (await api.patch<ApiResponse<{ changed: boolean }>>(`/admin/events/${event!.id}/schedule`, { date, startTime: time }))
        .data.data,
    onSuccess: (res) => {
      if (!res.changed) {
        setErr("That's already the event's date and time.");
        return;
      }
      qc.invalidateQueries({ queryKey: ['admin-events'] });
      onDone(`Moved "${event!.title}" to ${describeWhen(date, time)}. Attendees and the host have been notified.`);
      setOpenFor(null);
      onClose();
    },
    onError: (e) => setErr(apiError(e)),
  });

  return (
    <Modal open={!!event} onClose={() => { setOpenFor(null); onClose(); }} title="Change date & time">
      {event && (
        <form onSubmit={(e: FormEvent) => { e.preventDefault(); setErr(null); save.mutate(); }} className="space-y-4">
          <div className="rounded-xl bg-gray-50 px-4 py-3 text-sm text-gray-600">
            <div className="font-semibold text-gray-900">{event.title}</div>
            <div>Now: {formatDate(event.date)}{event.startTime ? `, ${wallClock(event.startTime)}` : ''}</div>
            <div className="mt-1">Everyone who joined or is waiting for approval, and the host, will be notified.</div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="New date" required>
              <Input type="date" value={date} required min={new Date().toLocaleDateString('en-CA')} onChange={(e) => setDate(e.target.value)} />
            </Field>
            <Field label="Start time" required>
              <Input type="time" value={time} required onChange={(e) => setTime(e.target.value)} />
            </Field>
          </div>
          {err && <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-600">{err}</div>}
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={() => { setOpenFor(null); onClose(); }}>Cancel</Button>
            <Button type="submit" loading={save.isPending}>Change date</Button>
          </div>
        </form>
      )}
    </Modal>
  );
}

export function EventsPage() {
  const [changing, setChanging] = useState<Row | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  return (
    <>
      <ListPage
        title="Events"
        endpoint="/admin/events"
        queryKey="admin-events"
        notice={
          notice && (
            <div className="mb-4 flex items-start justify-between gap-3 rounded-xl border border-brand-200 bg-brand-50 px-4 py-2.5 text-sm text-brand-700">
              <span>{notice}</span>
              <button type="button" onClick={() => setNotice(null)} className="font-semibold">Dismiss</button>
            </div>
          )
        }
        columns={[
          { header: 'Title', cell: (r) => <span className="font-medium text-gray-900">{r.title}</span> },
          { header: 'Host', cell: (r) => r.creator?.profile?.name ?? '—' },
          {
            header: 'Date',
            cell: (r) => (
              <div>
                <div>{formatDate(r.date)}</div>
                {r.startTime && <div className="text-xs text-gray-500">{wallClock(r.startTime)}</div>}
              </div>
            ),
          },
          // A series is a main event and the child events its host created (BUG-121).
          {
            header: 'Series',
            cell: (r) =>
              r.parentEvent ? (
                <span title={r.parentEvent.title} className="text-sm text-gray-600">Child of #{r.parentEvent.id}</span>
              ) : r._count?.clones ? (
                <Badge>{r._count.clones + 1} dates</Badge>
              ) : (
                '—'
              ),
          },
          { header: 'Mode', cell: (r) => r.mode },
          { header: 'Attendees', cell: (r) => r._count?.attendees ?? 0 },
          { header: 'Price', cell: (r) => (r.isPaid ? `₹${r.price ?? 0}` : <Badge tone="success">Free</Badge>) },
          {
            header: '',
            cell: (r) => (
              <Button size="sm" variant="outline" onClick={() => setChanging(r)}>Change date</Button>
            ),
          },
        ]}
      />
      <ChangeDateModal event={changing} onClose={() => setChanging(null)} onDone={setNotice} />
    </>
  );
}

export function GroupsPage() {
  return (
    <ListPage
      title="Groups"
      endpoint="/admin/groups"
      queryKey="admin-groups"
      columns={[
        { header: 'Title', cell: (r) => <span className="font-medium text-gray-900">{r.title}</span> },
        { header: 'Creator', cell: (r) => r.creator?.profile?.name ?? '—' },
        { header: 'Members', cell: (r) => r._count?.members ?? 0 },
        { header: 'Private', cell: (r) => (r.isPrivate ? 'Yes' : 'No') },
        { header: 'Created', cell: (r) => formatDate(r.createdAt) },
      ]}
    />
  );
}

export function ActivityLogsPage() {
  const [page, setPage] = useState(1);
  const [q, setQ] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');

  const { data, isFetching } = useQuery({
    queryKey: ['admin-logs', page, q, from, to],
    queryFn: async () =>
      (
        await api.get<ApiResponse<Row[]> & { meta: PaginationMeta }>('/admin/activity-logs', {
          params: { page, pageSize: 10, q: q || undefined, from: from || undefined, to: to || undefined },
        })
      ).data,
    placeholderData: keepPreviousData,
  });

  const reset = () => { setPage(1); setQ(''); setFrom(''); setTo(''); };

  const columns: Column<Row>[] = [
    { header: 'When', cell: (r) => formatDateTime(r.performedAt) },
    { header: 'Admin', cell: (r) => r.admin?.name ?? '—' },
    { header: 'Action', cell: (r) => <span className="font-mono text-xs">{r.action}</span> },
    { header: 'Entity', cell: (r) => [r.entityType, r.entityId].filter(Boolean).join(' #') || '—' },
  ];

  return (
    <div>
      <PageHeader breadcrumb="Admin" title="Activity Logs" subtitle="Every admin action, newest first." />
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <div className="relative min-w-56 flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
          <Input value={q} onChange={(e) => { setPage(1); setQ(e.target.value); }} placeholder="Search action, admin, entity..." className="pl-10" />
        </div>
        <label className="text-sm text-gray-500">From
          <Input type="date" value={from} onChange={(e) => { setPage(1); setFrom(e.target.value); }} className="mt-1 block" />
        </label>
        <label className="text-sm text-gray-500">To
          <Input type="date" value={to} onChange={(e) => { setPage(1); setTo(e.target.value); }} className="mt-1 block" />
        </label>
        {(q || from || to) && <Button variant="outline" onClick={reset}>Clear</Button>}
      </div>
      <DataTable
        columns={columns}
        rows={data?.data ?? []}
        meta={data?.meta}
        loading={isFetching && !data}
        onPageChange={setPage}
        rowKey={(r) => r.id}
        emptyMessage="No activity in this range"
      />
    </div>
  );
}
