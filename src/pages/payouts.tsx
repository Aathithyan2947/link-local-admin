import { useState } from 'react';
import { getRouteApi, Link, useNavigate } from '@tanstack/react-router';
import { AlertTriangle, RefreshCw, X } from 'lucide-react';
import { apiError } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { cn } from '@/lib/utils';
import {
  canRelease,
  canRetry,
  formatIstDate,
  formatIstDayMonth,
  formatPaise,
  PAYMENT_STATUS,
  PAYOUT_ACCOUNT_STATUS,
  PAYOUT_STATUS,
  personName,
  statusMeta,
  TONE_TEXT,
  usePaymentsSummary,
  usePayoutAccounts,
  usePayoutAction,
  usePayouts,
  useRefreshPayoutAccount,
  type PayoutAccount,
  type PayoutAccountStatus,
  type PayoutRow,
  type PayoutsSearch,
  type PayoutStatus,
  type PayoutTotal,
} from '@/lib/payments';
import { PageHeader } from '@/components/layout/app-layout';
import { Badge, Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Select } from '@/components/ui/input';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { DataTable, type Column } from '@/components/ui/data-table';
import { Toast } from '@/components/ui/toast';
import { ModeNotice, PurposeLabel, SearchBox } from './payments';

const routeApi = getRouteApi('/authenticated/payouts');

const PAGE_SIZE = 20;

/** Providers' shares of payments (Razorpay Route transfers), and the accounts they're paid into. */
export function PayoutsPage() {
  const search = routeApi.useSearch();
  const navigate = useNavigate({ from: '/payouts' });
  const summary = usePaymentsSummary();
  const tab = search.tab ?? 'payouts';

  return (
    <div>
      <PageHeader
        breadcrumb="Admin"
        title="Payouts"
        subtitle="Providers’ shares of payments, sent to their bank through Razorpay Route, and the accounts they’re paid into."
      />
      <ModeNotice summary={summary.data} payoutsOnly />
      <div className="mb-4 inline-flex max-w-full flex-wrap rounded-xl bg-gray-100 p-1">
        {(['payouts', 'accounts'] as const).map((t) => (
          <button
            key={t}
            onClick={() => navigate({ search: t === 'accounts' ? { tab: 'accounts' } : {} })}
            className={cn(
              'rounded-lg px-4 py-2 text-sm font-semibold transition-colors',
              tab === t ? 'bg-white text-brand-600 shadow-sm' : 'text-gray-500',
            )}
          >
            {t === 'payouts' ? 'Payouts' : 'Payout accounts'}
          </button>
        ))}
      </div>
      {tab === 'accounts' ? <AccountsTab /> : <TransfersTab payoutsOff={summary.data?.payoutsMode === 'off'} />}
    </div>
  );
}

// ── Payouts (transfers) ────────────────────────────────────────

/** "Held until 22 Dec", "Released 15 Dec", … for the Hold column. */
function holdInfo(r: PayoutRow): { text: string; className?: string } {
  if (r.status === 'reversed' || r.status === 'cancelled') return { text: '—', className: 'text-gray-300' };
  if (r.releasedAt) return { text: `Released ${formatIstDayMonth(r.releasedAt)}` };
  if (!r.onHold) return { text: 'No hold', className: 'text-gray-400' };
  if (!r.releaseAt) return { text: 'Held', className: 'text-amber-600' };
  if (new Date(r.releaseAt) > new Date()) return { text: `Held until ${formatIstDayMonth(r.releaseAt)}`, className: 'text-amber-600' };
  // Past its date: a sent transfer is due a release; an unsent one goes without a hold.
  return r.gatewayTransferId ? { text: 'Release due', className: 'text-amber-600' } : { text: 'Released' };
}

/** Held, in a state the server releases, and not already past the hold for an unsent payout. */
const releasable = (r: PayoutRow) =>
  canRelease(r) && !r.releasedAt && !(!r.gatewayTransferId && r.releaseAt && new Date(r.releaseAt) <= new Date());

type PendingAction = { action: 'release' | 'retry'; row: PayoutRow };

function TransfersTab({ payoutsOff }: { payoutsOff: boolean }) {
  const search = routeApi.useSearch();
  const navigate = useNavigate({ from: '/payouts' });
  const setSearch = (patch: Partial<PayoutsSearch>) =>
    navigate({ search: (prev) => ({ ...prev, tab: undefined, page: undefined, ...patch }) });
  const { admin } = useAuth();
  const isSuper = admin?.role === 'super_admin';

  const { data, isFetching } = usePayouts({
    page: search.page ?? 1,
    pageSize: PAGE_SIZE,
    status: search.status,
    q: search.q,
    payeeUserId: search.payeeUserId,
  });

  const [pending, setPending] = useState<PendingAction | null>(null);
  const [actionErr, setActionErr] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const release = usePayoutAction('release');
  const retry = usePayoutAction('retry');
  const running = pending?.action === 'retry' ? retry : release;

  const confirm = () => {
    if (!pending) return;
    const { action, row } = pending;
    setActionErr(null);
    running.mutate(row.id, {
      onSuccess: (next) => {
        const s = statusMeta(PAYOUT_STATUS, next.status).label;
        setToast(
          action === 'release'
            ? `Payout #${row.id} released: ${formatPaise(row.amountPaise)} to ${personName(row.payee)} is no longer on hold.`
            : `Payout #${row.id} sent again. It’s now “${s}”.`,
        );
        setPending(null);
      },
      onError: (e) => setActionErr(apiError(e)),
    });
  };

  // The payee's name for the filter chip, from the rows when they're theirs.
  const payeeName = search.payeeUserId ? data?.data.find((r) => r.payeeUserId === search.payeeUserId)?.payee : undefined;
  const filtered = !!(search.status || search.q || search.payeeUserId);

  const columns: Column<PayoutRow>[] = [
    {
      header: 'ID',
      className: 'whitespace-nowrap pr-3',
      cell: (r) => (
        <div>
          <div className="font-semibold text-gray-900">#{r.id}</div>
          <div className="text-xs text-gray-400">{formatIstDate(r.createdAt)}</div>
        </div>
      ),
    },
    {
      header: 'Payee',
      className: 'px-3',
      cell: (r) => (
        <div className="min-w-24">
          <Link
            to="/members/$id"
            params={{ id: String(r.payee.id) }}
            className="font-medium text-gray-900 hover:text-brand-600 hover:underline"
          >
            {personName(r.payee)}
          </Link>
          {r.payee.mobile && <div className="text-xs text-gray-400">{r.payee.mobile}</div>}
          {r.payee.payoutAccount?.status !== 'activated' && (
            <div className="text-xs text-amber-600">
              {r.payee.payoutAccount ? `Account: ${statusMeta(PAYOUT_ACCOUNT_STATUS, r.payee.payoutAccount.status).label}` : 'No payout account'}
            </div>
          )}
        </div>
      ),
    },
    {
      header: 'For',
      className: 'px-3',
      cell: (r) => <PurposeLabel purpose={r.intent.purpose} label={r.label} />,
    },
    {
      header: 'Payment',
      className: 'whitespace-nowrap px-3',
      cell: (r) => {
        const s = statusMeta(PAYMENT_STATUS, r.intent.status);
        return (
          <div>
            <Link to="/payments/$id" params={{ id: String(r.intentId) }} className="font-medium text-brand-600 hover:underline">
              #{r.intentId}
            </Link>
            <div className={cn('text-xs', TONE_TEXT[s.tone])}>{s.label}</div>
          </div>
        );
      },
    },
    {
      header: 'Share',
      className: 'text-right whitespace-nowrap px-3',
      cell: (r) => (
        <div>
          <div className="font-semibold text-gray-900">{formatPaise(r.amountPaise)}</div>
          <div className="text-xs text-gray-400" title="Gross − LinkLocal fee">
            {formatPaise(r.grossPaise)} − {formatPaise(r.feePaise)} fee
          </div>
        </div>
      ),
    },
    {
      header: 'Status',
      className: 'whitespace-nowrap px-3',
      cell: (r) => {
        const s = statusMeta(PAYOUT_STATUS, r.status);
        return (
          <div>
            <div className="flex items-center gap-1.5">
              <Badge tone={s.tone}>{s.label}</Badge>
              {r.lastError && (
                <span title={r.lastError} aria-label={r.lastError} className="cursor-help">
                  <AlertTriangle className="h-4 w-4 text-amber-500" />
                </span>
              )}
            </div>
            {r.reversedPaise > 0 && r.status !== 'reversed' && (
              <div className="mt-0.5 text-xs text-gray-500">{formatPaise(r.reversedPaise)} taken back</div>
            )}
          </div>
        );
      },
    },
    {
      header: 'Hold',
      className: 'whitespace-nowrap px-3',
      cell: (r) => {
        const h = holdInfo(r);
        return <span className={cn('text-sm', h.className)}>{h.text}</span>;
      },
    },
  ];

  if (isSuper) {
    columns.push({
      header: '',
      className: 'text-right whitespace-nowrap pl-3',
      cell: (r) => (
        <div className="flex flex-col items-end gap-1.5">
          {releasable(r) && (
            <Button size="sm" variant="outline" onClick={() => { setActionErr(null); setPending({ action: 'release', row: r }); }}>
              Release now
            </Button>
          )}
          {canRetry(r) && (
            <Button
              size="sm"
              variant="outline"
              disabled={payoutsOff}
              title={payoutsOff ? 'Payouts are off on the server (PAYOUTS_MODE)' : undefined}
              onClick={() => { setActionErr(null); setPending({ action: 'retry', row: r }); }}
            >
              Retry
            </Button>
          )}
        </div>
      ),
    });
  }

  return (
    <div>
      {data?.totals && <TotalsStrip totals={data.totals} active={search.status} onPick={(status) => setSearch({ status })} filtered={filtered} />}

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <SearchBox
          value={search.q}
          onChange={(q) => setSearch({ q })}
          placeholder="Search payee name or mobile, Razorpay transfer ID…"
          label="Search payouts"
        />
        <Select
          value={search.status ?? ''}
          onChange={(e) => setSearch({ status: (e.target.value || undefined) as PayoutStatus | undefined })}
          aria-label="Status"
          className="w-full min-w-0 sm:w-auto"
        >
          <option value="">All statuses</option>
          {(Object.keys(PAYOUT_STATUS) as PayoutStatus[]).map((s) => (
            <option key={s} value={s}>{PAYOUT_STATUS[s].label}</option>
          ))}
        </Select>
        {search.payeeUserId && (
          <span className="inline-flex h-11 items-center gap-2 rounded-xl border border-brand-200 bg-brand-50 pl-4 pr-2 text-sm text-brand-700">
            Payee: {payeeName ? personName(payeeName) : `User #${search.payeeUserId}`}
            <button
              type="button"
              aria-label="Show all payees"
              onClick={() => setSearch({ payeeUserId: undefined })}
              className="rounded-md p-1 hover:bg-brand-100"
            >
              <X className="h-4 w-4" />
            </button>
          </span>
        )}
        {filtered && (
          <Button variant="outline" onClick={() => navigate({ search: {} })}>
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
        rowKey={(r) => r.id}
        rowClassName={(r) => (r.lastError || r.status === 'failed' ? 'bg-amber-50/40' : undefined)}
        itemLabel="payouts"
        emptyMessage={filtered ? 'No payouts match these filters.' : 'No payouts yet. They appear when a provider is paid through LinkLocal.'}
      />

      <ConfirmDialog
        open={!!pending}
        title={pending?.action === 'retry' ? `Retry payout #${pending.row.id}?` : `Release payout #${pending?.row.id ?? ''} now?`}
        message={pending ? <ActionMessage pending={pending} /> : null}
        confirmLabel={pending?.action === 'retry' ? 'Retry payout' : 'Release now'}
        loading={running.isPending}
        error={actionErr}
        onConfirm={confirm}
        onClose={() => { if (!running.isPending) setPending(null); }}
      />
      <Toast message={toast} onClose={() => setToast(null)} />
    </div>
  );
}

/** What Release or Retry does, in plain words (inline only: it sits in the dialog's <p>). */
function ActionMessage({ pending: { action, row } }: { pending: PendingAction }) {
  const who = personName(row.payee);
  const share = formatPaise(row.amountPaise);
  if (action === 'release') {
    return row.gatewayTransferId ? (
      <>
        {who}’s share of {share} is on hold until {formatIstDayMonth(row.releaseAt)}. Releasing ends the hold now, and Razorpay
        settles it to their bank on its next cycle. Do this only if no refund is expected: once it reaches their bank, taking
        it back for a refund can fail.
      </>
    ) : (
      <>
        {who}’s share of {share} hasn’t been sent yet. Releasing means it goes without a hold when it is sent.
      </>
    );
  }
  const account = row.payee.payoutAccount;
  return row.status === 'awaiting_account' ? (
    <>
      Tries to send {who}’s share of {share} now. It only goes through if their payout account is active (now:{' '}
      {account ? statusMeta(PAYOUT_ACCOUNT_STATUS, account.status).label : 'no account'}).
    </>
  ) : (
    <>
      Sends {who}’s share of {share} through Razorpay again.
      {row.lastError && <> Last time: “{row.lastError}”</>}
    </>
  );
}

/** Totals for all payouts by where the money is. Each one filters the list. */
function TotalsStrip({
  totals,
  active,
  onPick,
  filtered,
}: {
  totals: PayoutTotal[];
  active?: PayoutStatus;
  onPick: (status: PayoutStatus | undefined) => void;
  filtered: boolean;
}) {
  const of = (s: PayoutStatus) => totals.find((t) => t.status === s);
  const amount = (ss: PayoutStatus[]) => ss.reduce((sum, s) => sum + (of(s)?.amountPaise ?? 0), 0);
  const count = (ss: PayoutStatus[]) => ss.reduce((sum, s) => sum + (of(s)?.count ?? 0), 0);
  const partly = of('partially_reversed');
  const items: { label: string; value: string; sub: string; status: PayoutStatus; tone?: 'warning' | 'danger' }[] = [
    {
      label: 'Waiting for bank details',
      value: formatPaise(amount(['awaiting_account'])),
      sub: `${count(['awaiting_account'])} payouts`,
      status: 'awaiting_account',
      tone: count(['awaiting_account']) ? 'warning' : undefined,
    },
    { label: 'On its way', value: formatPaise(amount(['sending', 'created'])), sub: `${count(['sending', 'created'])} payouts`, status: 'created' },
    {
      label: 'Paid out',
      value: formatPaise(amount(['processed']) + (partly ? partly.amountPaise - partly.reversedPaise : 0)),
      sub: `${count(['processed', 'partially_reversed'])} payouts`,
      status: 'processed',
    },
    {
      label: 'Failed',
      value: String(count(['failed'])),
      sub: count(['failed']) ? formatPaise(amount(['failed'])) : 'None',
      status: 'failed',
      tone: count(['failed']) ? 'danger' : undefined,
    },
    {
      label: 'Taken back',
      value: formatPaise(totals.reduce((sum, t) => sum + t.reversedPaise, 0)),
      sub: `${count(['reversed', 'partially_reversed'])} payouts`,
      status: 'reversed',
    },
  ];
  return (
    <div className="mb-4">
      <div className="grid grid-cols-1 gap-3 min-[480px]:grid-cols-2 sm:grid-cols-3 xl:grid-cols-5">
        {items.map((it) => (
          <button
            key={it.label}
            type="button"
            onClick={() => onPick(active === it.status ? undefined : it.status)}
            aria-pressed={active === it.status}
            className="min-w-0 text-left"
          >
            <Card
              className={cn(
                'h-full p-4 transition-shadow hover:shadow-md',
                active === it.status && 'border-brand-500 ring-1 ring-brand-500',
              )}
            >
              <div className="text-xs text-gray-500">{it.label}</div>
              <div
                className={cn(
                  'mt-1 text-xl font-bold',
                  it.tone === 'danger' ? 'text-red-600' : it.tone === 'warning' ? 'text-amber-600' : 'text-gray-900',
                )}
              >
                {it.value}
              </div>
              <div className="text-xs text-gray-400">{it.sub}</div>
            </Card>
          </button>
        ))}
      </div>
      {filtered && <p className="mt-2 text-xs text-gray-400">Totals are for all payouts, not only the filtered list.</p>}
    </div>
  );
}

// ── Payout accounts ────────────────────────────────────────────

const BUSINESS_TYPE: Record<string, string> = { individual: 'Individual', proprietorship: 'Proprietorship' };

function AccountsTab() {
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState<PayoutAccountStatus | ''>('');
  const [q, setQ] = useState<string | undefined>();
  const { data, isFetching } = usePayoutAccounts({ page, pageSize: PAGE_SIZE, status: status || undefined, q });
  const refresh = useRefreshPayoutAccount();
  const [err, setErr] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const onRefresh = (a: PayoutAccount) => {
    setErr(null);
    refresh.mutate(a.id, {
      onSuccess: (next) =>
        setToast(`${personName(a.user)}’s account is “${statusMeta(PAYOUT_ACCOUNT_STATUS, next.status).label}” on Razorpay.`),
      onError: (e) => setErr(`Couldn’t refresh ${personName(a.user)}’s account: ${apiError(e)}`),
    });
  };

  const columns: Column<PayoutAccount>[] = [
    {
      header: 'Payee',
      cell: (a) => (
        <div className="min-w-32">
          <Link to="/members/$id" params={{ id: String(a.user.id) }} className="font-medium text-gray-900 hover:text-brand-600 hover:underline">
            {personName(a.user)}
          </Link>
          {a.user.mobile && <div className="text-xs text-gray-400">{a.user.mobile}</div>}
        </div>
      ),
    },
    {
      header: 'Legal name',
      cell: (a) => (
        <div className="min-w-32">
          <div className="text-gray-900">{a.legalName ?? '—'}</div>
          {a.beneficiaryName && a.beneficiaryName !== a.legalName && (
            <div className="text-xs text-gray-400">Bank name: {a.beneficiaryName}</div>
          )}
        </div>
      ),
    },
    { header: 'Type', cell: (a) => (a.businessType ? (BUSINESS_TYPE[a.businessType] ?? a.businessType) : '—') },
    {
      header: 'PAN',
      className: 'whitespace-nowrap',
      cell: (a) => (a.panLast4 ? <span className="font-mono text-xs">••••{a.panLast4}</span> : '—'),
    },
    {
      header: 'Bank',
      className: 'whitespace-nowrap',
      cell: (a) => (
        <div>
          <div className="font-mono text-xs">{a.bankAccountLast4 ? `••••${a.bankAccountLast4}` : '—'}</div>
          {a.ifsc && <div className="font-mono text-xs text-gray-400">{a.ifsc}</div>}
        </div>
      ),
    },
    {
      header: 'Status',
      cell: (a) => {
        const s = statusMeta(PAYOUT_ACCOUNT_STATUS, a.status);
        return (
          <div className="min-w-28 max-w-72">
            <Badge tone={s.tone}>{s.label}</Badge>
            {a.status === 'needs_clarification' && a.requirements?.length ? (
              <ul className="mt-1.5 list-disc space-y-0.5 pl-4 text-xs text-red-600">
                {a.requirements.map((r, i) => (
                  <li key={i}>{r.description || `${r.field.replace(/_/g, ' ')}: ${r.reason.replace(/_/g, ' ')}`}</li>
                ))}
              </ul>
            ) : null}
            {a.lastError && (
              <div className="mt-1 flex items-start gap-1 text-xs text-amber-700">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 flex-none text-amber-500" /> {a.lastError}
              </div>
            )}
          </div>
        );
      },
    },
    { header: 'Active since', className: 'whitespace-nowrap', cell: (a) => formatIstDate(a.activatedAt) },
    {
      header: '',
      className: 'text-right',
      cell: (a) =>
        a.gatewayAccountId ? (
          <Button
            size="sm"
            variant="ghost"
            loading={refresh.isPending && refresh.variables === a.id}
            disabled={refresh.isPending}
            onClick={() => onRefresh(a)}
            title="Ask Razorpay for this account’s latest status"
            className="whitespace-nowrap"
          >
            {!(refresh.isPending && refresh.variables === a.id) && <RefreshCw className="h-4 w-4" />}
            Refresh status
          </Button>
        ) : (
          <span className="text-xs text-gray-400" title="Not created on Razorpay yet">Not on Razorpay yet</span>
        ),
    },
  ];

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <SearchBox
          value={q}
          onChange={(next) => { setPage(1); setQ(next); }}
          placeholder="Search legal name, mobile, Razorpay account ID…"
          label="Search payout accounts"
        />
        <Select
          value={status}
          onChange={(e) => { setPage(1); setStatus(e.target.value as PayoutAccountStatus | ''); }}
          aria-label="Status"
          className="w-full min-w-0 sm:w-auto"
        >
          <option value="">All statuses</option>
          {(Object.keys(PAYOUT_ACCOUNT_STATUS) as PayoutAccountStatus[]).map((s) => (
            <option key={s} value={s}>{PAYOUT_ACCOUNT_STATUS[s].label}</option>
          ))}
        </Select>
      </div>
      {err && <div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-600">{err}</div>}
      <DataTable
        columns={columns}
        rows={data?.data ?? []}
        meta={data?.meta}
        loading={isFetching && !data}
        onPageChange={setPage}
        rowKey={(a) => a.id}
        itemLabel="accounts"
        emptyMessage={q || status ? 'No payout accounts match.' : 'No payout accounts yet. Providers add their bank details in the app.'}
      />
      <Toast message={toast} onClose={() => setToast(null)} />
    </div>
  );
}
