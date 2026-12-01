import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, apiError, type ApiResponse } from '@/lib/api';
import { formatDateTime } from '@/lib/utils';
import { PageHeader } from '@/components/layout/app-layout';
import { Badge } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/input';
import { Modal } from '@/components/ui/modal';
import { DataTable } from '@/components/ui/data-table';

interface Setting {
  points: number | null;
  changedAt: string | null;
  changedBy: string | null;
}

interface Settings {
  /** Every city without its own points. */
  default: Setting & { points: number };
  /** Each active city; `points` null when it uses the default. */
  cities: (Setting & { cityId: number; cityName: string })[];
}

/** One row of the table: the default (cityId null) or a city. */
interface Row extends Setting {
  cityId: number | null;
  name: string;
}

const MAX_POINTS = 10_000;

function changed(r: Setting) {
  if (!r.changedAt) return '—';
  return `${formatDateTime(r.changedAt)}${r.changedBy ? ` · ${r.changedBy}` : ''}`;
}

/**
 * What a member earns when a friend joins with their code and is verified (decided 2026-11-30):
 * one number for all cities, which a city can override. The member's own city decides, and a
 * referral keeps what it earned when it was credited.
 */
export function ReferralPointsPage() {
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({
    queryKey: ['referral-points'],
    queryFn: async () => (await api.get<ApiResponse<Settings>>('/admin/referral-points')).data.data,
  });
  const [editing, setEditing] = useState<Row | null>(null);
  const [value, setValue] = useState('');
  const [err, setErr] = useState<string | null>(null);

  const save = useMutation({
    mutationFn: async (body: { cityId: number | null; points: number | null }) =>
      (await api.put<ApiResponse<Settings>>('/admin/referral-points', body)).data.data,
    onSuccess: (next) => {
      qc.setQueryData(['referral-points'], next);
      setEditing(null);
    },
    onError: (e) => setErr(apiError(e)),
  });

  const open = (r: Row) => {
    setEditing(r);
    setValue(String(r.points ?? data?.default.points ?? ''));
    setErr(null);
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const points = Number(value);
    if (value.trim() === '' || !Number.isInteger(points) || points < 0 || points > MAX_POINTS) {
      setErr('Points must be a whole number from 0 to 10,000');
      return;
    }
    save.mutate({ cityId: editing!.cityId, points });
  };

  const rows: Row[] = data
    ? [
        { cityId: null, name: 'All cities (default)', ...data.default },
        ...data.cities.map((c) => ({ cityId: c.cityId, name: c.cityName, points: c.points, changedAt: c.changedAt, changedBy: c.changedBy })),
      ]
    : [];

  return (
    <div>
      <PageHeader
        breadcrumb="Admin › Masters & Controls"
        title="Referral Points"
        subtitle="Points a member earns when a friend joins with their code and is verified. Set one number for all cities, or a city's own."
      />
      {/* "Use default" fails outside the modal, so its error shows here. */}
      {err && !editing && (
        <div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-600">{err}</div>
      )}
      <DataTable
        loading={isLoading}
        rows={rows}
        rowKey={(r) => r.cityId ?? 'default'}
        rowClassName={(r) => (r.cityId == null ? 'bg-brand-50/40' : undefined)}
        columns={[
          { header: 'City', cell: (r) => <span className="font-medium text-gray-900">{r.name}</span> },
          {
            header: 'Points per referral',
            cell: (r) =>
              r.points != null ? (
                <span className="font-semibold text-gray-900">{r.points}</span>
              ) : (
                <Badge>Default ({data?.default.points})</Badge>
              ),
          },
          { header: 'Last changed', cell: (r) => <span className="text-gray-500">{changed(r)}</span> },
          {
            header: '',
            cell: (r) => (
              <div className="flex justify-end gap-2">
                {r.cityId != null && r.points != null && (
                  <Button
                    size="sm"
                    variant="ghost"
                    loading={save.isPending && save.variables?.cityId === r.cityId && save.variables.points == null}
                    onClick={() => {
                      setErr(null);
                      save.mutate({ cityId: r.cityId, points: null });
                    }}
                  >
                    Use default
                  </Button>
                )}
                <Button size="sm" variant="outline" onClick={() => open(r)}>
                  Edit
                </Button>
              </div>
            ),
          },
        ]}
      />
      <p className="mt-3 text-sm text-gray-500">
        A change applies to referrals credited from now on. Points already earned stay as they were.
      </p>

      <Modal open={!!editing} onClose={() => setEditing(null)} title={editing ? `Referral points · ${editing.name}` : ''}>
        {/* The page's own message, not the browser's: the same wording as the server's. */}
        <form noValidate onSubmit={submit} className="space-y-4">
          <Field label="Points per referral" required>
            <Input type="number" min={0} max={MAX_POINTS} step={1} value={value} autoFocus onChange={(e) => setValue(e.target.value)} />
          </Field>
          {editing?.cityId != null && editing.points == null && (
            <p className="text-sm text-gray-500">This city uses the default ({data?.default.points}) until you save its own number.</p>
          )}
          {err && <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-600">{err}</div>}
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={() => setEditing(null)}>Cancel</Button>
            <Button type="submit" loading={save.isPending}>Save</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
