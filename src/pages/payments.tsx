import { useEffect, useRef, useState, type ReactNode } from 'react';
import { getRouteApi, Link, useNavigate } from '@tanstack/react-router';
import { AlertTriangle, Info, Search } from 'lucide-react';
import { cn } from '@/lib/utils';
import {
  formatIstDate,
  formatIstTime,
  formatPaise,
  methodLabel,
  PAYMENT_STATUS,
  PAYOUT_STATUS,
  personName,
  PURPOSE_LABEL,
  statusMeta,
  TONE_TEXT,
  istDayEnd,
  istDayStart,
  usePayments,
  usePaymentsSummary,
  type PaymentPurpose,
  type PaymentRow,
  type PaymentsSearch,
  type PaymentStatus,
  type PaymentsSummary,
  type PeriodTotals,
} from '@/lib/payments';
import { PageHeader } from '@/components/layout/app-layout';
import { Badge, Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input, Select } from '@/components/ui/input';
import { DataTable, type Column } from '@/components/ui/data-table';

const routeApi = getRouteApi('/authenticated/payments');

const PAGE_SIZE = 20;

/** Money people paid through Razorpay for orders, events and groups, with refunds and payouts. */
export function PaymentsPage() {
  const search = routeApi.useSearch();
  const navigate = useNavigate({ from: '/payments' });
  const setSearch = (patch: Partial<PaymentsSearch>) =>
    navigate({ search: (prev) => ({ ...prev, page: undefined, ...patch }) });

  const summary = usePaymentsSummary();
  const { data, isFetching } = usePayments({
    page: search.page ?? 1,
    pageSize: PAGE_SIZE,
    status: search.status,
    purpose: search.purpose,
    q: search.q,
    from: search.from ? istDayStart(search.from) : undefined,
    to: search.to ? istDayEnd(search.to) : undefined,
  });

  const filtered = !!(search.status || search.purpose || search.q || search.from || search.to);
  const clear = () => navigate({ search: {} });

  const columns: Column<PaymentRow>[] = [
    {
      header: 'ID',
      className: 'pr-2',
      cell: (r) => (
        <Link
          to="/payments/$id"
          params={{ id: String(r.id) }}
          onClick={(e) => e.stopPropagation()}
          className="font-semibold text-gray-900 hover:text-brand-600"
        >
          #{r.id}
        </Link>
      ),
    },
    {
      header: 'Date',
      className: 'whitespace-nowrap px-3',
      cell: (r) => (
        <div>
          <div>{formatIstDate(r.paidAt ?? r.createdAt)}</div>
          <div className="text-xs text-gray-400">
            {formatIstTime(r.paidAt ?? r.createdAt)}
            {!r.paidAt && ' · started'}
          </div>
        </div>
      ),
    },
    {
      header: 'Payer',
      className: 'px-3',
      cell: (r) => (
        <div className="min-w-28">
          <Link
            to="/members/$id"
            params={{ id: String(r.user.id) }}
            onClick={(e) => e.stopPropagation()}
            className="font-medium text-gray-900 hover:text-brand-600 hover:underline"
          >
            {personName(r.user)}
          </Link>
          {r.user.mobile && <div className="text-xs text-gray-400">{r.user.mobile}</div>}
        </div>
      ),
    },
    {
      header: 'For',
      className: 'px-3',
      cell: (r) => <PurposeLabel purpose={r.purpose} label={r.label} />,
    },
    {
      header: 'Amount',
      className: 'text-right whitespace-nowrap px-3',
      cell: (r) => (
        <div>
          <div className="font-semibold text-gray-900">{formatPaise(r.amountPaise)}</div>
          {r.refundedPaise > 0 && <div className="text-xs text-amber-600">{formatPaise(r.refundedPaise)} refunded</div>}
        </div>
      ),
    },
    { header: 'Method', className: 'whitespace-nowrap px-3', cell: (r) => methodLabel(r.method) },
    {
      header: 'Status',
      className: 'whitespace-nowrap px-3',
      cell: (r) => {
        const s = statusMeta(PAYMENT_STATUS, r.status);
        return <Badge tone={s.tone}>{s.label}</Badge>;
      },
    },
    {
      header: 'Payout',
      className: 'pl-3',
      cell: (r) => {
        if (!r.transfer) return <span className="text-gray-300">—</span>;
        const s = statusMeta(PAYOUT_STATUS, r.transfer.status);
        return (
          <div className="min-w-24 max-w-36 text-xs" title={r.transfer.lastError ?? undefined}>
            <div className={cn('flex items-start gap-1 font-medium', TONE_TEXT[s.tone])}>
              {r.transfer.lastError && <AlertTriangle className="mt-px h-3.5 w-3.5 flex-none text-amber-500" />}
              {s.label}
            </div>
            {r.transfer.onHold && ['created', 'processed', 'awaiting_account'].includes(r.transfer.status) && (
              <div className="text-gray-400">On hold</div>
            )}
          </div>
        );
      },
    },
  ];

  return (
    <div>
      <PageHeader
        breadcrumb="Admin"
        title="Payments"
        subtitle="What people paid for orders, events and groups. Times are India time."
      />

      <ModeNotice summary={summary.data} />
      <AttentionStrip summary={summary.data} />
      <SummaryCards summary={summary.data} loading={summary.isLoading} />

      <div className="mb-4 flex flex-wrap items-end gap-3">
        <SearchBox
          value={search.q}
          onChange={(q) => setSearch({ q })}
          placeholder="Search ID, payer name or mobile, Razorpay ID…"
          label="Search payments"
        />
        <Select
          value={search.status ?? ''}
          onChange={(e) => setSearch({ status: (e.target.value || undefined) as PaymentStatus | undefined })}
          aria-label="Status"
          className="w-full min-w-0 sm:w-auto"
        >
          <option value="">All statuses</option>
          {(['paid', 'partially_refunded', 'refunded', 'failed', 'processing', 'created', 'expired'] as const).map((s) => (
            <option key={s} value={s}>{PAYMENT_STATUS[s].label}</option>
          ))}
        </Select>
        <Select
          value={search.purpose ?? ''}
          onChange={(e) => setSearch({ purpose: (e.target.value || undefined) as PaymentPurpose | undefined })}
          aria-label="For"
          className="w-full min-w-0 sm:w-auto"
        >
          <option value="">Orders, events, groups</option>
          {(Object.keys(PURPOSE_LABEL) as PaymentPurpose[]).map((p) => (
            <option key={p} value={p}>{PURPOSE_LABEL[p]}s</option>
          ))}
        </Select>
        <label className="w-full min-w-0 text-sm text-gray-500 sm:w-auto">
          From
          <Input
            type="date"
            value={search.from ?? ''}
            max={search.to}
            onChange={(e) => setSearch({ from: e.target.value || undefined })}
            className="mt-1 block w-full sm:w-40"
          />
        </label>
        <label className="w-full min-w-0 text-sm text-gray-500 sm:w-auto">
          To
          <Input
            type="date"
            value={search.to ?? ''}
            min={search.from}
            onChange={(e) => setSearch({ to: e.target.value || undefined })}
            className="mt-1 block w-full sm:w-40"
          />
        </label>
        {filtered && (
          <Button variant="outline" onClick={clear}>
            Clear
          </Button>
        )}
      </div>

      <DataTable
        columns={columns}
        rows={data?.data ?? []}
        meta={data?.meta}
        loading={isFetching && !data}
        onPageChange={(page) => setSearch({ page })}
        onRowClick={(r) => navigate({ to: '/payments/$id', params: { id: String(r.id) } })}
        rowKey={(r) => r.id}
        itemLabel="payments"
        emptyMessage={
          filtered
            ? 'No payments match these filters.'
            : summary.data?.mode === 'mock'
              ? 'No payments yet. Test-mode payments aren’t listed here.'
              : 'No payments yet.'
        }
      />
      {!search.status && (
        <p className="mt-3 text-xs text-gray-400">
          Checkouts that were started but never paid (Started, Expired) are hidden unless you pick them under status.
        </p>
      )}
    </div>
  );
}

/** "ORDER" above "Booking #12 · Pooja Nair": what a payment was for. */
export function PurposeLabel({ purpose, label }: { purpose: PaymentPurpose; label: string }) {
  return (
    <div className="min-w-32 max-w-56">
      <div className="text-[11px] font-semibold uppercase tracking-wide text-gray-400">{PURPOSE_LABEL[purpose] ?? purpose}</div>
      <div className="text-gray-800">{label}</div>
    </div>
  );
}

/**
 * A search input that reports its text once typing pauses, and follows the value when it changes
 * from outside (Clear, Back).
 */
export function SearchBox({
  value,
  onChange,
  placeholder,
  label,
}: {
  value?: string;
  onChange: (q: string | undefined) => void;
  placeholder: string;
  label: string;
}) {
  const [text, setText] = useState(value ?? '');
  const [seen, setSeen] = useState(value);
  if (value !== seen) {
    setSeen(value);
    if ((value ?? '') !== text.trim()) setText(value ?? '');
  }
  const report = useRef(onChange);
  report.current = onChange;
  useEffect(() => {
    const next = text.trim() || undefined;
    if (next === value) return;
    const t = setTimeout(() => report.current(next), 350);
    return () => clearTimeout(t);
  }, [text, value]);

  return (
    <div className="relative w-full min-w-0 sm:w-auto sm:min-w-56 sm:flex-1">
      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
      <Input value={text} onChange={(e) => setText(e.target.value)} placeholder={placeholder} className="pl-10" aria-label={label} />
    </div>
  );
}

/** Test mode, and payouts that are only recorded. */
export function ModeNotice({ summary, payoutsOnly }: { summary?: PaymentsSummary; payoutsOnly?: boolean }) {
  if (!summary) return null;
  const lines: ReactNode[] = [];
  if (summary.mode === 'mock' && !payoutsOnly) lines.push('Test mode — payments are simulated, no money moves.');
  if (summary.payoutsMode === 'off') {
    lines.push(
      payoutsOnly ? (
        <>
          Payouts are recorded but not sent. Razorpay Route has to be enabled on the account, then{' '}
          <code className="rounded bg-white px-1 py-0.5 text-xs">PAYOUTS_MODE=route</code> on the server.
        </>
      ) : (
        'Payouts are only recorded: providers’ shares aren’t sent to them until Razorpay Route is turned on.'
      ),
    );
  }
  if (!lines.length) return null;
  return (
    <div className="mb-4 flex items-start gap-3 rounded-xl border border-gray-200 bg-gray-50 px-4 py-3 text-sm text-gray-600">
      <Info className="mt-0.5 h-4 w-4 flex-none text-gray-400" />
      <div className="space-y-1">
        {lines.map((l, i) => (
          <p key={i}>{l}</p>
        ))}
      </div>
    </div>
  );
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** Shown only when something needs a look: stuck payments, failed refunds, payout problems. */
function AttentionStrip({ summary }: { summary?: PaymentsSummary }) {
  if (!summary) return null;
  const { stuckPayments, failedRefunds, payoutIssues } = summary.attention;
  if (stuckPayments + failedRefunds + payoutIssues === 0) return null;
  const link = 'font-semibold underline decoration-amber-300 underline-offset-2 hover:decoration-amber-600';
  return (
    <div className="mb-4 flex flex-wrap items-center gap-x-5 gap-y-1 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
      <AlertTriangle className="h-4 w-4 flex-none text-amber-500" />
      {stuckPayments > 0 && (
        <Link to="/payments" search={{ status: 'processing' }} className={link}>
          {plural(stuckPayments, 'payment is', 'payments are')} stuck in processing
        </Link>
      )}
      {failedRefunds > 0 && (
        <span title="Check these refunds in the Razorpay dashboard">{plural(failedRefunds, 'refund', 'refunds')} failed</span>
      )}
      {payoutIssues > 0 && (
        // Failed payouts and ones with an error (e.g. a share that couldn't be taken back); the
        // list flags both, so it opens unfiltered.
        <Link to="/payouts" className={link}>
          {plural(payoutIssues, 'payout needs', 'payouts need')} attention
        </Link>
      )}
    </div>
  );
}

function SummaryCards({ summary, loading }: { summary?: PaymentsSummary; loading: boolean }) {
  if (!summary) {
    if (!loading) return null;
    return (
      <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <Card key={i} className="h-[116px] animate-pulse p-4 sm:p-5">
            <div className="h-3 w-20 rounded bg-gray-100" />
            <div className="mt-3 h-7 w-28 rounded bg-gray-100" />
          </Card>
        ))}
      </div>
    );
  }
  return (
    <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <PeriodCard label="Today" totals={summary.today} />
      <PeriodCard label="Last 30 days" totals={summary.last30Days} />
      <PeriodCard label="All time" totals={summary.allTime} />
      <Card className="min-w-0 p-4 sm:p-5">
        <div className="text-sm text-gray-500">LinkLocal fees</div>
        <div className="mt-1 text-xl font-bold text-gray-900 sm:text-2xl">{formatPaise(summary.platformFeesPaise)}</div>
        <div className="mt-1 text-xs text-gray-500" title="LinkLocal’s fee on payouts, leaving out ones cancelled or taken back">Our share of payouts</div>
      </Card>
    </div>
  );
}

function PeriodCard({ label, totals }: { label: string; totals: PeriodTotals }) {
  return (
    <Card className="min-w-0 p-4 sm:p-5">
      <div className="text-sm text-gray-500">{label}</div>
      <div className="mt-1 text-xl font-bold text-gray-900 sm:text-2xl">{formatPaise(totals.amountPaise)}</div>
      <div className="mt-1 flex flex-wrap gap-x-2 text-xs text-gray-500">
        <span>{plural(totals.count, 'payment', 'payments')}</span>
        {totals.refundedPaise > 0 && <span className="text-amber-600">· {formatPaise(totals.refundedPaise)} refunded</span>}
      </div>
    </Card>
  );
}
