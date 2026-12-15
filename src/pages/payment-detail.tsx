import { useState, type FormEvent, type ReactNode } from 'react';
import { getRouteApi, Link } from '@tanstack/react-router';
import { AlertTriangle, ArrowLeft, ArrowRight, ExternalLink, Undo2 } from 'lucide-react';
import { apiError } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { cn } from '@/lib/utils';
import {
  canRefund,
  formatIstDateTime,
  formatPaise,
  methodLabel,
  PAYMENT_STATUS,
  PAYOUT_ACCOUNT_STATUS,
  PAYOUT_STATUS,
  personName,
  PURPOSE_LABEL,
  razorpayUrl,
  REFUND_STATUS,
  refundablePaise,
  statusMeta,
  usePayment,
  usePaymentsSummary,
  useRefundPayment,
  type PaymentDetail,
  type PaymentsSummary,
} from '@/lib/payments';
import { Badge, Card, Spinner } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/input';
import { Modal } from '@/components/ui/modal';
import { Toast } from '@/components/ui/toast';

const routeApi = getRouteApi('/authenticated/payments/$id');

function Section({ title, children, className }: { title: string; children: ReactNode; className?: string }) {
  return (
    <Card className={cn('p-5', className)}>
      <h3 className="mb-3 text-sm font-semibold uppercase tracking-wide text-gray-500">{title}</h3>
      {children}
    </Card>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 py-1.5 text-sm">
      <span className="flex-none text-gray-500">{label}</span>
      <span className="min-w-0 text-right font-medium text-gray-900">{children}</span>
    </div>
  );
}

/** One payment: who paid what for what, its refunds, and the provider's payout from it. */
export function PaymentDetailPage() {
  const { id } = routeApi.useParams();
  const { admin } = useAuth();
  const isSuper = admin?.role === 'super_admin';
  const { data, isLoading, isError } = usePayment(Number(id));
  const summary = usePaymentsSummary();
  const [refunding, setRefunding] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  return (
    <div>
      <button
        onClick={() => window.history.back()}
        className="mb-3 inline-flex items-center gap-1 text-sm text-gray-500 hover:text-brand-600"
      >
        <ArrowLeft className="h-4 w-4" /> Back
      </button>
      {isLoading ? (
        <Spinner />
      ) : isError || !data ? (
        <Card className="py-16 text-center text-gray-400">Payment not found</Card>
      ) : (
        <>
          <Header payment={data} canRefundIt={isSuper && canRefund(data)} onRefund={() => setRefunding(true)} />
          <FailureNote payment={data} />

          <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_380px]">
            <div className="min-w-0 space-y-5">
              <Timeline payment={data} />
              <Refunds payment={data} />
            </div>
            <div className="min-w-0 space-y-5">
              <PayoutCard payment={data} />
              <GatewayCard payment={data} mode={summary.data?.mode} />
            </div>
          </div>

          {refunding && <RefundDialog payment={data} onClose={() => setRefunding(false)} onDone={setToast} />}
        </>
      )}
      <Toast message={toast} onClose={() => setToast(null)} />
    </div>
  );
}

function Header({ payment: p, canRefundIt, onRefund }: { payment: PaymentDetail; canRefundIt: boolean; onRefund: () => void }) {
  const status = statusMeta(PAYMENT_STATUS, p.status);
  const left = refundablePaise(p);
  return (
    <Card className="mb-5 p-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="text-sm text-gray-500">Payment #{p.id}</div>
          <div className="mt-1 flex flex-wrap items-center gap-3">
            <span className="text-3xl font-bold text-gray-900">{formatPaise(p.amountPaise)}</span>
            <Badge tone={status.tone}>{status.label}</Badge>
          </div>
          {p.refundedPaise > 0 && (
            <div className="mt-1 text-sm text-amber-600">
              {formatPaise(p.refundedPaise)} refunded{left > 0 && ` · ${formatPaise(left)} left`}
            </div>
          )}
          <div className="mt-3 flex flex-wrap items-center gap-2 text-sm text-gray-800">
            <span className="inline-flex rounded-md bg-gray-100 px-1.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-gray-500">
              {PURPOSE_LABEL[p.purpose] ?? p.purpose}
            </span>
            <span className="font-medium">{p.label}</span>
          </div>
        </div>
        <div className="flex flex-col items-start gap-3 sm:items-end">
          <div className="text-sm sm:text-right">
            <div className="text-gray-500">Paid by</div>
            <Link
              to="/members/$id"
              params={{ id: String(p.user.id) }}
              className="font-semibold text-gray-900 hover:text-brand-600 hover:underline"
            >
              {personName(p.user)}
            </Link>
            <div className="text-xs text-gray-500">{[p.user.mobile, p.user.email].filter(Boolean).join(' · ')}</div>
          </div>
          {canRefundIt && (
            <Button variant="outline" size="sm" onClick={onRefund}>
              <Undo2 className="h-4 w-4" /> Refund
            </Button>
          )}
        </div>
      </div>
    </Card>
  );
}

/** Why it failed, or why the money wasn't used ("Not applied: …"). */
function FailureNote({ payment: p }: { payment: PaymentDetail }) {
  if (!p.failureReason) return null;
  const notApplied = p.failureReason.startsWith('Not applied:');
  return (
    <div
      className={cn(
        'mb-5 flex items-start gap-3 rounded-xl border px-4 py-3 text-sm',
        notApplied ? 'border-amber-200 bg-amber-50 text-amber-800' : 'border-red-200 bg-red-50 text-red-700',
      )}
    >
      <AlertTriangle className={cn('mt-0.5 h-4 w-4 flex-none', notApplied ? 'text-amber-500' : 'text-red-500')} />
      <div>
        <div className="font-semibold">{notApplied ? p.failureReason : `Failed: ${p.failureReason}`}</div>
        {notApplied && (
          <div className="mt-0.5">The money came in but couldn’t be used for this, so it was refunded automatically.</div>
        )}
      </div>
    </div>
  );
}

const who = (r: { initiatedBy: 'system' | 'admin'; adminName?: string | null; adminId: number | null }) =>
  r.initiatedBy === 'system' ? 'System' : (r.adminName ?? (r.adminId ? `Admin #${r.adminId}` : 'Admin'));

function Timeline({ payment: p }: { payment: PaymentDetail }) {
  const events: { at: string; text: ReactNode; tone: 'gray' | 'green' | 'amber' | 'red' }[] = [
    { at: p.createdAt, text: 'Checkout started', tone: 'gray' },
  ];
  if (p.paidAt) events.push({ at: p.paidAt, text: `Paid ${formatPaise(p.amountPaise)}${p.method ? ` by ${methodLabel(p.method)}` : ''}`, tone: 'green' });
  else if (p.status === 'failed') events.push({ at: p.updatedAt, text: 'Payment failed', tone: 'red' });
  else if (p.status === 'expired') events.push({ at: p.updatedAt, text: 'Checkout expired without payment', tone: 'gray' });
  for (const r of p.refunds) {
    events.push({ at: r.createdAt, text: `Refund of ${formatPaise(r.amountPaise)} started by ${who(r)}`, tone: 'amber' });
    if (r.processedAt) events.push({ at: r.processedAt, text: `Refund of ${formatPaise(r.amountPaise)} processed`, tone: 'green' });
  }
  events.sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime());
  const dot = { gray: 'bg-gray-300', green: 'bg-brand-500', amber: 'bg-amber-400', red: 'bg-red-500' };

  return (
    <Section title="Timeline">
      <ol className="relative ml-1.5 border-l border-gray-200">
        {events.map((e, i) => (
          <li key={i} className="relative pb-4 pl-5 last:pb-0">
            <span className={cn('absolute -left-[5px] top-1.5 h-2.5 w-2.5 rounded-full ring-4 ring-white', dot[e.tone])} />
            <div className="text-sm font-medium text-gray-900">{e.text}</div>
            <div className="text-xs text-gray-500">{formatIstDateTime(e.at)}</div>
          </li>
        ))}
      </ol>
    </Section>
  );
}

function Refunds({ payment: p }: { payment: PaymentDetail }) {
  return (
    <Section title={`Refunds${p.refunds.length ? ` (${p.refunds.length})` : ''}`}>
      {p.refunds.length === 0 ? (
        <p className="text-sm text-gray-400">No refunds.</p>
      ) : (
        <div className="-mx-5 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-gray-100 text-xs uppercase tracking-wide text-gray-500">
                <th className="px-5 py-2 font-semibold">Amount</th>
                <th className="px-3 py-2 font-semibold">Status</th>
                <th className="px-3 py-2 font-semibold">Reason</th>
                <th className="px-3 py-2 font-semibold">By</th>
                <th className="px-5 py-2 font-semibold">When</th>
              </tr>
            </thead>
            <tbody>
              {p.refunds.map((r) => {
                const s = statusMeta(REFUND_STATUS, r.status);
                return (
                  <tr key={r.id} className="border-b border-gray-50 align-top last:border-0">
                    <td className="whitespace-nowrap px-5 py-2.5 font-semibold text-gray-900">{formatPaise(r.amountPaise)}</td>
                    <td className="whitespace-nowrap px-3 py-2.5"><Badge tone={s.tone}>{s.label}</Badge></td>
                    <td className="min-w-48 px-3 py-2.5 text-gray-700">
                      {r.reason ?? '—'}
                      {r.gatewayRefundId && <div className="font-mono text-[11px] text-gray-400">{r.gatewayRefundId}</div>}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-gray-700">{who(r)}</td>
                    <td className="whitespace-nowrap px-5 py-2.5 text-gray-700">
                      {formatIstDateTime(r.createdAt)}
                      {r.processedAt && <div className="text-xs text-gray-400">Done {formatIstDateTime(r.processedAt)}</div>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </Section>
  );
}

function GatewayId({ label, id, url }: { label: string; id: string | null; url: string | null }) {
  return (
    <Row label={label}>
      {!id ? (
        '—'
      ) : url ? (
        <a href={url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 break-all font-mono text-xs text-brand-600 hover:underline">
          {id} <ExternalLink className="h-3 w-3 flex-none" />
        </a>
      ) : (
        <span className="break-all font-mono text-xs">{id}</span>
      )}
    </Row>
  );
}

function GatewayCard({ payment: p, mode }: { payment: PaymentDetail; mode?: PaymentsSummary['mode'] }) {
  const real = p.gateway === 'razorpay';
  return (
    <Section title="Razorpay">
      <GatewayId label="Order ID" id={p.gatewayOrderId} url={real ? razorpayUrl('orders', p.gatewayOrderId, mode) : null} />
      <GatewayId label="Payment ID" id={p.gatewayPaymentId} url={real ? razorpayUrl('payments', p.gatewayPaymentId, mode) : null} />
      <Row label="Method">{methodLabel(p.method)}</Row>
      {!real && <Row label="Gateway"><span className="capitalize">{p.gateway}</span></Row>}
    </Section>
  );
}

/** The payee's share of this payment (Razorpay Route). */
function PayoutCard({ payment: p }: { payment: PaymentDetail }) {
  const t = p.transfer;
  if (!t) return null;
  const status = statusMeta(PAYOUT_STATUS, t.status);
  const account = t.payee.payoutAccount;
  const accountStatus = account ? statusMeta(PAYOUT_ACCOUNT_STATUS, account.status) : null;
  const ended = t.status === 'reversed' || t.status === 'cancelled';
  return (
    <Section title="Payout">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <Link
            to="/members/$id"
            params={{ id: String(t.payee.id) }}
            className="font-semibold text-gray-900 hover:text-brand-600 hover:underline"
          >
            {personName(t.payee)}
          </Link>
          <div className="text-xs text-gray-500">
            {account ? (
              <>
                {account.bankAccountLast4 && <>Bank ••••{account.bankAccountLast4}</>}
                {account.ifsc && <> · {account.ifsc}</>}
              </>
            ) : (
              'No payout account yet'
            )}
          </div>
        </div>
        {accountStatus && <Badge tone={accountStatus.tone}>{accountStatus.label}</Badge>}
      </div>

      <div className="mt-4 rounded-xl bg-gray-50 px-4 py-2">
        <Row label="Paid">{formatPaise(t.grossPaise)}</Row>
        <Row label="LinkLocal fee">− {formatPaise(t.feePaise)}</Row>
        <div className="border-t border-gray-200" />
        <Row label="Payee’s share">{formatPaise(t.amountPaise)}</Row>
      </div>

      <div className="mt-3">
        <Row label="Status">
          <Badge tone={status.tone}>{status.label}</Badge>
        </Row>
        {!ended && (t.releasedAt || t.releaseAt) && (
          <Row label="Hold">
            {t.releasedAt ? `Released ${formatIstDateTime(t.releasedAt)}` : t.onHold ? `Until ${formatIstDateTime(t.releaseAt)}` : 'None'}
          </Row>
        )}
        {t.reversedPaise > 0 && <Row label="Taken back">{formatPaise(t.reversedPaise)}</Row>}
        {t.gatewayTransferId && (
          <Row label="Transfer ID">
            <span className="break-all font-mono text-xs">{t.gatewayTransferId}</span>
          </Row>
        )}
      </div>

      {t.lastError && (
        <div className="mt-3 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
          <AlertTriangle className="mt-0.5 h-4 w-4 flex-none text-amber-500" />
          <span className="min-w-0 break-words">{t.lastError}</span>
        </div>
      )}

      <Link
        to="/payouts"
        search={{ payeeUserId: t.payeeUserId }}
        className="mt-4 inline-flex items-center gap-1 text-sm font-medium text-brand-600 hover:underline"
      >
        All payouts to {personName(t.payee)} <ArrowRight className="h-3.5 w-3.5" />
      </Link>
    </Section>
  );
}

const REASON_MAX = 250;

/** Super admins: refund all that's left, or part of it, with a reason the payer sees. */
function RefundDialog({ payment: p, onClose, onDone }: { payment: PaymentDetail; onClose: () => void; onDone: (msg: string) => void }) {
  const left = refundablePaise(p);
  const [kind, setKind] = useState<'full' | 'part'>('full');
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [fieldErr, setFieldErr] = useState<{ amount?: string; reason?: string }>({});
  const [err, setErr] = useState<string | null>(null);
  const refund = useRefundPayment(p.id);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setErr(null);
    const errors: typeof fieldErr = {};
    const rupees = Number(amount);
    if (kind === 'part') {
      if (!amount.trim() || !Number.isFinite(rupees) || rupees <= 0) errors.amount = 'Enter the amount to refund.';
      else if (!/^\d+(\.\d{1,2})?$/.test(amount.trim())) errors.amount = 'Use rupees with at most 2 decimals, e.g. 150 or 99.50.';
      else if (Math.round(rupees * 100) > left) errors.amount = `You can refund up to ${formatPaise(left)}.`;
    }
    if (reason.trim().length < 3) errors.reason = 'Write a reason (at least 3 characters).';
    setFieldErr(errors);
    if (Object.keys(errors).length) return;
    refund.mutate(
      { amount: kind === 'part' ? rupees : undefined, reason: reason.trim() },
      {
        onSuccess: (row) => {
          onDone(`Refund of ${formatPaise(row.amountPaise)} started for payment #${p.id}.`);
          onClose();
        },
        onError: (e) => setErr(apiError(e)),
      },
    );
  };

  const partPaise = Math.round(Number(amount) * 100);
  const submitLabel =
    kind === 'full' ? `Refund ${formatPaise(left)}` : partPaise > 0 && partPaise <= left ? `Refund ${formatPaise(partPaise)}` : 'Refund';

  return (
    <Modal open onClose={refund.isPending ? () => undefined : onClose} title={`Refund payment #${p.id}`}>
      <form noValidate onSubmit={submit} className="space-y-4">
        <div className="text-sm text-gray-600">
          {personName(p.user)} paid {formatPaise(p.amountPaise)} for {p.label}.
        </div>
        <fieldset className="space-y-2">
          <legend className="sr-only">How much</legend>
          <label className={cn('flex cursor-pointer items-center gap-3 rounded-xl border px-4 py-3 text-sm', kind === 'full' ? 'border-brand-500 bg-brand-50/50' : 'border-gray-200')}>
            <input type="radio" name="kind" checked={kind === 'full'} onChange={() => setKind('full')} className="h-4 w-4 accent-brand-600" />
            <span className="font-medium text-gray-900">Full refund ({formatPaise(left)} left)</span>
          </label>
          <label className={cn('flex cursor-pointer items-center gap-3 rounded-xl border px-4 py-3 text-sm', kind === 'part' ? 'border-brand-500 bg-brand-50/50' : 'border-gray-200')}>
            <input type="radio" name="kind" checked={kind === 'part'} onChange={() => setKind('part')} className="h-4 w-4 accent-brand-600" />
            <span className="font-medium text-gray-900">Part of it</span>
          </label>
        </fieldset>

        {kind === 'part' && (
          <Field label={`Amount in rupees (up to ${formatPaise(left)})`} required error={fieldErr.amount}>
            <div className="relative">
              <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-sm text-gray-500">₹</span>
              <Input
                type="number"
                inputMode="decimal"
                min={0.01}
                max={left / 100}
                step={0.01}
                value={amount}
                autoFocus
                onChange={(e) => setAmount(e.target.value)}
                className="pl-8"
              />
            </div>
          </Field>
        )}

        <Field label="Reason" required error={fieldErr.reason}>
          <textarea
            value={reason}
            onChange={(e) => setReason(e.target.value.slice(0, REASON_MAX))}
            rows={3}
            placeholder="e.g. Provider cancelled the booking"
            className="w-full rounded-xl border border-gray-200 px-4 py-2.5 text-sm outline-none transition-colors placeholder:text-gray-400 focus:border-brand-500 focus:ring-2 focus:ring-brand-100"
          />
          <span className="mt-1 block text-right text-xs text-gray-400">
            {reason.length}/{REASON_MAX} · the payer sees this
          </span>
        </Field>

        <p className="text-sm text-gray-500">
          Refunds take 5–7 working days to reach the payer.
          {p.transfer && !['reversed', 'cancelled'].includes(p.transfer.status)
            ? ` ${personName(p.transfer.payee)}’s share is taken back too, in proportion to the refund.`
            : ' If part of it went to a provider, their share is taken back too.'}
        </p>

        {err && <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-600">{err}</div>}

        <div className="flex justify-end gap-2 pt-1">
          <Button type="button" variant="ghost" onClick={onClose} disabled={refund.isPending}>
            Cancel
          </Button>
          <Button type="submit" variant="danger" loading={refund.isPending}>
            {submitLabel}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
