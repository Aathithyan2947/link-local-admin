import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, type ApiResponse, type PaginationMeta } from '@/lib/api';

// ── Types ──────────────────────────────────────────────────────
// Amounts are paise (integers); dates are ISO strings in UTC.

export type PaymentStatus = 'created' | 'processing' | 'paid' | 'failed' | 'expired' | 'refunded' | 'partially_refunded';
export type PaymentPurpose = 'order' | 'event' | 'group';
export type RefundStatus = 'pending' | 'processed' | 'failed';
export type PayoutStatus =
  | 'awaiting_account'
  | 'sending'
  | 'created'
  | 'processed'
  | 'failed'
  | 'cancelled'
  | 'reversed'
  | 'partially_reversed';
export type PayoutAccountStatus = 'requested' | 'needs_clarification' | 'under_review' | 'activated' | 'suspended';

interface Person {
  id: number;
  mobile: string | null;
  profile: { name: string | null } | null;
}

export interface PeriodTotals {
  count: number;
  amountPaise: number;
  refundedPaise: number;
}

export interface PaymentsSummary {
  mode: 'razorpay' | 'mock';
  payoutsMode: 'route' | 'off';
  today: PeriodTotals;
  last30Days: PeriodTotals;
  allTime: PeriodTotals;
  /** LinkLocal's part of the payouts that weren't cancelled or taken back. */
  platformFeesPaise: number;
  attention: { stuckPayments: number; failedRefunds: number; payoutIssues: number };
}

export interface PaymentRefund {
  id: number;
  intentId: number;
  gatewayRefundId: string | null;
  amountPaise: number;
  status: RefundStatus;
  reason: string | null;
  initiatedBy: 'system' | 'admin';
  adminId: number | null;
  /** Only on the detail. */
  adminName?: string | null;
  createdAt: string;
  processedAt: string | null;
}

export interface PaymentRow {
  id: number;
  userId: number;
  purpose: PaymentPurpose;
  entityId: number;
  /** "Booking #12 · Pooja Nair", or the event's or group's title. */
  label: string;
  amountPaise: number;
  refundedPaise: number;
  currency: string;
  status: PaymentStatus;
  method: string | null;
  gateway: string;
  gatewayOrderId: string | null;
  gatewayPaymentId: string | null;
  /** "Not applied: …" when the money came in but couldn't be used (and was refunded). */
  failureReason: string | null;
  paidAt: string | null;
  createdAt: string;
  updatedAt: string;
  user: Person;
  refunds: PaymentRefund[];
  transfer: {
    id: number;
    status: PayoutStatus;
    amountPaise: number;
    feePaise: number;
    onHold: boolean;
    lastError: string | null;
  } | null;
}

export interface PayoutAccountSummary {
  status: PayoutAccountStatus;
  bankAccountLast4?: string | null;
  ifsc?: string | null;
}

/** A payee's share of one payment (a Razorpay Route transfer). */
export interface PayoutTransfer {
  id: number;
  intentId: number;
  payeeUserId: number;
  grossPaise: number;
  /** LinkLocal's part. */
  feePaise: number;
  /** The payee's share. */
  amountPaise: number;
  status: PayoutStatus;
  gatewayTransferId: string | null;
  onHold: boolean;
  releaseAt: string | null;
  releasedAt: string | null;
  reversedPaise: number;
  lastError: string | null;
  processedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PaymentDetail extends Omit<PaymentRow, 'user' | 'transfer'> {
  user: Person & { email: string | null };
  transfer: (PayoutTransfer & { payee: Person & { payoutAccount: PayoutAccountSummary | null } }) | null;
}

export interface PayoutRow extends PayoutTransfer {
  label: string;
  intent: {
    id: number;
    purpose: PaymentPurpose;
    entityId: number;
    gatewayPaymentId: string | null;
    status: PaymentStatus;
    paidAt: string | null;
  };
  payee: Person & { payoutAccount: { status: PayoutAccountStatus } | null };
}

export interface PayoutTotal {
  status: PayoutStatus;
  count: number;
  amountPaise: number;
  feePaise: number;
  reversedPaise: number;
}

export interface PayoutAccount {
  id: number;
  userId: number;
  gatewayAccountId: string | null;
  status: PayoutAccountStatus;
  legalName: string | null;
  businessType: string | null;
  panLast4: string | null;
  bankAccountLast4: string | null;
  ifsc: string | null;
  beneficiaryName: string | null;
  requirements: { field: string; reason: string; description?: string }[] | null;
  lastError: string | null;
  activatedAt: string | null;
  createdAt: string;
  updatedAt: string;
  user: Person;
}

export interface PaymentsParams {
  page: number;
  pageSize?: number;
  status?: PaymentStatus;
  purpose?: PaymentPurpose;
  q?: string;
  /** ISO date-times; `to` is exclusive. */
  from?: string;
  to?: string;
}

export interface PayoutsParams {
  page: number;
  pageSize?: number;
  status?: PayoutStatus;
  q?: string;
  payeeUserId?: number;
}

export interface PayoutAccountsParams {
  page: number;
  pageSize?: number;
  status?: PayoutAccountStatus;
  q?: string;
}

type Paginated<T> = ApiResponse<T[]> & { meta: PaginationMeta };

// ── API ────────────────────────────────────────────────────────

export const paymentsApi = {
  summary: async () => (await api.get<ApiResponse<PaymentsSummary>>('/admin/payments/summary')).data.data,
  list: async (params: PaymentsParams) => (await api.get<Paginated<PaymentRow>>('/admin/payments', { params })).data,
  get: async (id: number) => (await api.get<ApiResponse<PaymentDetail>>(`/admin/payments/${id}`)).data.data,
  /** `amount` is in rupees; leave it out to refund everything left. Super admins only. */
  refund: async (id: number, body: { amount?: number; reason: string }) =>
    (await api.post<ApiResponse<PaymentRefund>>(`/admin/payments/${id}/refund`, body)).data.data,
};

export const payoutsApi = {
  list: async (params: PayoutsParams) =>
    (await api.get<Paginated<PayoutRow> & { totals: PayoutTotal[] }>('/admin/payouts', { params })).data,
  accounts: async (params: PayoutAccountsParams) =>
    (await api.get<Paginated<PayoutAccount>>('/admin/payouts/accounts', { params })).data,
  refreshAccount: async (id: number) =>
    (await api.post<ApiResponse<PayoutAccount>>(`/admin/payouts/accounts/${id}/refresh`)).data.data,
  /** Super admins only. */
  release: async (id: number) => (await api.post<ApiResponse<PayoutTransfer>>(`/admin/payouts/${id}/release`)).data.data,
  /** Super admins only; failed or awaiting_account payouts. */
  retry: async (id: number) => (await api.post<ApiResponse<PayoutTransfer>>(`/admin/payouts/${id}/retry`)).data.data,
};

// ── Query keys + hooks ─────────────────────────────────────────

export const paymentKeys = {
  all: ['payments'] as const,
  summary: () => [...paymentKeys.all, 'summary'] as const,
  list: (params: PaymentsParams) => [...paymentKeys.all, 'list', params] as const,
  detail: (id: number) => [...paymentKeys.all, 'detail', id] as const,
};

export const payoutKeys = {
  all: ['payouts'] as const,
  list: (params: PayoutsParams) => [...payoutKeys.all, 'list', params] as const,
  accounts: (params: PayoutAccountsParams) => [...payoutKeys.all, 'accounts', params] as const,
};

export const usePaymentsSummary = () => useQuery({ queryKey: paymentKeys.summary(), queryFn: paymentsApi.summary });

export const usePayments = (params: PaymentsParams) =>
  useQuery({ queryKey: paymentKeys.list(params), queryFn: () => paymentsApi.list(params), placeholderData: keepPreviousData });

export const usePayment = (id: number) =>
  useQuery({ queryKey: paymentKeys.detail(id), queryFn: () => paymentsApi.get(id), enabled: Number.isInteger(id) && id > 0 });

export const usePayouts = (params: PayoutsParams) =>
  useQuery({ queryKey: payoutKeys.list(params), queryFn: () => payoutsApi.list(params), placeholderData: keepPreviousData });

export const usePayoutAccounts = (params: PayoutAccountsParams) =>
  useQuery({ queryKey: payoutKeys.accounts(params), queryFn: () => payoutsApi.accounts(params), placeholderData: keepPreviousData });

/** A refund changes the payment, the summary and (when the payee's share is taken back) the payout. */
export function useRefundPayment(id: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { amount?: number; reason: string }) => paymentsApi.refund(id, body),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: paymentKeys.all });
      qc.invalidateQueries({ queryKey: payoutKeys.all });
    },
  });
}

/** Release or retry: the payout lists, and the payout status shown on payments. */
export function usePayoutAction(action: 'release' | 'retry') {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => payoutsApi[action](id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: payoutKeys.all });
      qc.invalidateQueries({ queryKey: paymentKeys.all });
    },
  });
}

export function useRefreshPayoutAccount() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => payoutsApi.refreshAccount(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: payoutKeys.all });
      qc.invalidateQueries({ queryKey: paymentKeys.all });
    },
  });
}

// ── Formatting ─────────────────────────────────────────────────

/** 123450 → "₹1,234.50"; whole rupees drop the ".00" (₹1,234). */
export function formatPaise(paise: number | null | undefined): string {
  if (paise == null) return '—';
  const whole = paise % 100 === 0;
  const rupees = Math.abs(paise) / 100;
  const text = rupees.toLocaleString('en-IN', { minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: whole ? 0 : 2 });
  return `${paise < 0 ? '−' : ''}₹${text}`;
}

const IST = 'Asia/Kolkata';

/** "15 Dec 2026, 3:10 pm" in India time. */
export function formatIstDateTime(value?: string | null): string {
  if (!value) return '—';
  return new Date(value).toLocaleString('en-IN', {
    timeZone: IST,
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

/** "15 Dec 2026" in India time. */
export function formatIstDate(value?: string | null): string {
  if (!value) return '—';
  return new Date(value).toLocaleDateString('en-IN', { timeZone: IST, day: 'numeric', month: 'short', year: 'numeric' });
}

/** "3:10 pm" in India time. */
export function formatIstTime(value?: string | null): string {
  if (!value) return '';
  return new Date(value).toLocaleTimeString('en-IN', { timeZone: IST, hour: 'numeric', minute: '2-digit' });
}

/** "22 Dec" in India time, for short labels like "Held until 22 Dec". */
export function formatIstDayMonth(value?: string | null): string {
  if (!value) return '—';
  return new Date(value).toLocaleDateString('en-IN', { timeZone: IST, day: 'numeric', month: 'short' });
}

/** A date input's "2026-12-15" as the start of that day in India time, as ISO. */
export function istDayStart(date: string): string {
  return new Date(`${date}T00:00:00+05:30`).toISOString();
}

/** A date input's "2026-12-15" as the start of the next day in India time (an exclusive end). */
export function istDayEnd(date: string): string {
  return new Date(new Date(`${date}T00:00:00+05:30`).getTime() + 24 * 3600 * 1000).toISOString();
}

// ── Labels and badge tones ─────────────────────────────────────

export type Tone = 'neutral' | 'success' | 'warning' | 'danger';
interface StatusMeta {
  label: string;
  tone: Tone;
}

/** Text colour for a tone, for small inline statuses that aren't badges. */
export const TONE_TEXT: Record<Tone, string> = {
  neutral: 'text-gray-500',
  success: 'text-brand-700',
  warning: 'text-amber-600',
  danger: 'text-red-600',
};

export const PAYMENT_STATUS: Record<PaymentStatus, StatusMeta> = {
  paid: { label: 'Paid', tone: 'success' },
  partially_refunded: { label: 'Partly refunded', tone: 'warning' },
  refunded: { label: 'Refunded', tone: 'neutral' },
  failed: { label: 'Failed', tone: 'danger' },
  processing: { label: 'Processing', tone: 'warning' },
  created: { label: 'Started', tone: 'neutral' },
  expired: { label: 'Expired', tone: 'neutral' },
};

export const PAYOUT_STATUS: Record<PayoutStatus, StatusMeta> = {
  awaiting_account: { label: 'Waiting for bank details', tone: 'warning' },
  sending: { label: 'Sending', tone: 'neutral' },
  created: { label: 'Sent', tone: 'success' },
  processed: { label: 'Paid out', tone: 'success' },
  failed: { label: 'Failed', tone: 'danger' },
  cancelled: { label: 'Not sent', tone: 'neutral' },
  reversed: { label: 'Taken back', tone: 'neutral' },
  partially_reversed: { label: 'Partly taken back', tone: 'warning' },
};

export const PAYOUT_ACCOUNT_STATUS: Record<PayoutAccountStatus, StatusMeta> = {
  activated: { label: 'Active', tone: 'success' },
  under_review: { label: 'Under review', tone: 'warning' },
  needs_clarification: { label: 'Needs correction', tone: 'danger' },
  requested: { label: 'Requested', tone: 'neutral' },
  suspended: { label: 'Suspended', tone: 'danger' },
};

export const REFUND_STATUS: Record<RefundStatus, StatusMeta> = {
  pending: { label: 'On its way', tone: 'warning' },
  processed: { label: 'Refunded', tone: 'success' },
  failed: { label: 'Failed', tone: 'danger' },
};

export const PURPOSE_LABEL: Record<PaymentPurpose, string> = {
  order: 'Order',
  event: 'Event',
  group: 'Group',
};

const METHOD_LABEL: Record<string, string> = {
  upi: 'UPI',
  card: 'Card',
  netbanking: 'Net banking',
  wallet: 'Wallet',
  emi: 'EMI',
  paylater: 'Pay later',
};

/** "upi" → "UPI"; unknown methods are shown as sent. */
export const methodLabel = (method: string | null) => (method ? (METHOD_LABEL[method] ?? method) : '—');

/** Unknown values (a status the server added later) fall back to the raw value. */
export const statusMeta = <K extends string>(map: Record<K, StatusMeta>, status: string): StatusMeta =>
  map[status as K] ?? { label: status.replace(/_/g, ' '), tone: 'neutral' };

/** What's left to refund on a payment. */
export const refundablePaise = (p: { amountPaise: number; refundedPaise: number }) => Math.max(0, p.amountPaise - p.refundedPaise);

export const canRefund = (p: { status: PaymentStatus; amountPaise: number; refundedPaise: number }) =>
  (p.status === 'paid' || p.status === 'partially_refunded') && refundablePaise(p) > 0;

/** Razorpay dashboard links, only for real Razorpay ids. */
export function razorpayUrl(kind: 'payments' | 'orders', id: string | null, mode?: PaymentsSummary['mode']): string | null {
  if (!id || mode === 'mock' || id.startsWith('free_') || id.includes('mock')) return null;
  return `https://dashboard.razorpay.com/app/${kind}/${id}`;
}

/** A payout's hold can be lifted now (super admins): it's held and in a state the server releases. */
export const canRelease = (p: Pick<PayoutTransfer, 'onHold' | 'status'>) =>
  p.onHold && ['created', 'processed', 'awaiting_account', 'failed'].includes(p.status);

export const canRetry = (p: Pick<PayoutTransfer, 'status'>) => p.status === 'failed' || p.status === 'awaiting_account';

export const personName = (p: Person | null | undefined) => p?.profile?.name || (p ? `User #${p.id}` : '—');

// ── URL search params (filters live in the URL, so Back returns to the same list) ──

export interface PaymentsSearch {
  page?: number;
  status?: PaymentStatus;
  purpose?: PaymentPurpose;
  q?: string;
  /** Date inputs' "2026-12-15", in India time. */
  from?: string;
  to?: string;
}

export interface PayoutsSearch {
  tab?: 'accounts';
  page?: number;
  status?: PayoutStatus;
  q?: string;
  payeeUserId?: number;
}

const positiveInt = (v: unknown) => {
  const n = Number(v);
  return Number.isInteger(n) && n > 0 ? n : undefined;
};
const oneOf = <K extends string>(v: unknown, map: Record<K, unknown>) =>
  typeof v === 'string' && v in map ? (v as K) : undefined;
const text = (v: unknown) => (typeof v === 'string' || typeof v === 'number' ? String(v).trim().slice(0, 80) || undefined : undefined);
const isoDay = (v: unknown) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : undefined);

export const validatePaymentsSearch = (s: Record<string, unknown>): PaymentsSearch => ({
  page: positiveInt(s.page),
  status: oneOf(s.status, PAYMENT_STATUS),
  purpose: oneOf(s.purpose, PURPOSE_LABEL),
  q: text(s.q),
  from: isoDay(s.from),
  to: isoDay(s.to),
});

export const validatePayoutsSearch = (s: Record<string, unknown>): PayoutsSearch => ({
  tab: s.tab === 'accounts' ? 'accounts' : undefined,
  page: positiveInt(s.page),
  status: oneOf(s.status, PAYOUT_STATUS),
  q: text(s.q),
  payeeUserId: positiveInt(s.payeeUserId),
});
