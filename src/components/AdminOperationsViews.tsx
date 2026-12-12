import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  Search,
  Send,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import { auth } from '../firebase.ts';
import {
  adminAdjustWalletTransaction,
  adminAssignTicket,
  adminBulkUpdateOrders,
  adminDeleteCatalogDoc,
  adminDeleteNotificationTemplate,
  adminDeleteQuickReply,
  adminDispatchScheduledNotification,
  adminPublishAnnouncement,
  adminReviewDepositTransaction,
  adminReviewReferralReward,
  adminSaveNotificationTemplate,
  adminSaveQuickReply,
  adminSaveSettingsDoc,
  adminScheduleNotification,
  adminSendGroupNotification,
  adminUpdateOrderTransaction,
  adminUpdateReportStatus,
  fetchTicketMessages,
  sendTicketMessage,
  updateTicketStatus,
} from '../services/firestoreService.ts';
import type {
  AdminUser,
  AnnouncementItem,
  DepositItem,
  LedgerEntry,
  NotificationTemplateItem,
  OrderItem,
  OrderStatus,
  QuickReplyItem,
  ReferralItem,
  ReferralRewardItem,
  ReferralSettings,
  RoleId,
  ScheduledNotificationItem,
  TicketItem,
  TicketMessageItem,
  UserProfile,
  UserReport,
  Wallet,
} from '../types/boostora.ts';
import {
  downloadSafeCsv,
  formatDateTime,
  formatEtb,
  makeId,
  normalizeDepositRef,
  sanitizeExternalUrl,
} from '../utils/format.ts';

interface AdminOpsProps {
  tab: 'orders' | 'payments' | 'wallets' | 'referrals' | 'comms' | 'support';
  adminUid: string;
  adminRole: RoleId;
  users: UserProfile[];
  wallets: Wallet[];
  orders: OrderItem[];
  deposits: DepositItem[];
  ledger: LedgerEntry[];
  referrals: ReferralItem[];
  rewards: ReferralRewardItem[];
  referralSettings: ReferralSettings | null;
  announcements: AnnouncementItem[];
  notificationTemplates: NotificationTemplateItem[];
  scheduledNotifications: ScheduledNotificationItem[];
  tickets: TicketItem[];
  quickReplies: QuickReplyItem[];
  reports: UserReport[];
  admins: AdminUser[];
  onRefresh: () => Promise<void>;
}

export const AdminOperationsViews: React.FC<AdminOpsProps> = ({
  tab,
  adminUid,
  adminRole,
  users,
  wallets,
  orders,
  deposits,
  ledger,
  referrals,
  rewards,
  referralSettings,
  announcements,
  notificationTemplates,
  scheduledNotifications,
  tickets,
  quickReplies,
  reports,
  admins,
  onRefresh,
}) => {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const canFinance = adminRole === 'super_admin' || adminRole === 'finance';
  const canOps = adminRole === 'super_admin' || adminRole === 'operations';
  const canSupport = adminRole === 'super_admin' || adminRole === 'support' || adminRole === 'operations';

  const walletByUid = useMemo(() => new Map(wallets.map((w) => [w.uid, w])), [wallets]);
  const userByUid = useMemo(() => new Map(users.map((u) => [u.uid, u])), [users]);
  const adminByUid = useMemo(() => new Map(admins.map((a) => [a.uid, a])), [admins]);

  const exportCsv = async (filename: string, headers: string[], rows: (string | number | boolean | null)[][]) => {
    const token = await auth.currentUser?.getIdToken();
    if (!token) return;
    await downloadSafeCsv(token, filename, headers, rows);
  };

  // --- Orders State ---
  const [selectedOrderIds, setSelectedOrderIds] = useState<string[]>([]);
  const [bulkOrderStatus, setBulkOrderStatus] = useState<OrderStatus | ''>('');
  const [bulkOrderAssignee, setBulkOrderAssignee] = useState('');
  const [bulkOrderReason, setBulkOrderReason] = useState('');

  const [activeOrder, setActiveOrder] = useState<OrderItem | null>(null);
  const [orderNextStatus, setOrderNextStatus] = useState<OrderStatus>('accepted');
  const [orderAssignedUid, setOrderAssignedUid] = useState('');
  const [orderReason, setOrderReason] = useState('');
  const [deliveryLink, setDeliveryLink] = useState('');
  const [deliveryNotes, setDeliveryNotes] = useState('');
  const [refundBirr, setRefundBirr] = useState('');

  // --- Deposit Review State ---
  const [paymentSubTab, setPaymentSubTab] = useState<'queue' | 'reconciliation'>('queue');
  const [reviewDeposit, setReviewDeposit] = useState<DepositItem | null>(null);
  const [depReason, setDepReason] = useState('');

  // --- Wallets & Ledger Explorer State ---
  const [walletSubTab, setWalletSubTab] = useState<'wallets' | 'ledger'>('wallets');
  const [walletTarget, setWalletTarget] = useState<Wallet | null>(null);
  const [adjBirr, setAdjBirr] = useState('');
  const [adjType, setAdjType] = useState<'admin_credit' | 'admin_debit' | 'reversal'>('admin_credit');
  const [adjReason, setAdjReason] = useState('');

  // --- Referrals Rules State ---
  const [refEnabled, setRefEnabled] = useState(referralSettings?.enabled ?? true);
  const [refRewardBirr, setRefRewardBirr] = useState(String((referralSettings?.rewardCents ?? 15000) / 100));
  const [refMinOrderBirr, setRefMinOrderBirr] = useState(String((referralSettings?.qualifyingMinOrderCents ?? 50000) / 100));
  const [refMaxRewards, setRefMaxRewards] = useState(String(referralSettings?.maxRewardsPerUser ?? 25));

  // --- Notifications / Templates / Scheduled / Banners State ---
  const [commsSubTab, setCommsSubTab] = useState<'send' | 'templates' | 'scheduled' | 'banners'>('send');
  const [audience, setAudience] = useState<'all' | 'active' | 'with_orders' | 'single'>('all');
  const [directUid, setDirectUid] = useState('');
  const [msgTitleEn, setMsgTitleEn] = useState('');
  const [msgTitleAm, setMsgTitleAm] = useState('');
  const [msgBodyEn, setMsgBodyEn] = useState('');
  const [msgBodyAm, setMsgBodyAm] = useState('');
  const [scheduleDatetime, setScheduleDatetime] = useState('');
  const [tplName, setTplName] = useState('');

  // --- Support Tickets + Quick Replies + Reports State ---
  const [supportSubTab, setSupportSubTab] = useState<'tickets' | 'quick_replies' | 'reports'>('tickets');
  const [activeTicket, setActiveTicket] = useState<TicketItem | null>(null);
  const [ticketMsgs, setTicketMsgs] = useState<TicketMessageItem[]>([]);
  const [ticketReply, setTicketReply] = useState('');
  const [qrTitle, setQrTitle] = useState('');
  const [qrBodyEn, setQrBodyEn] = useState('');
  const [qrBodyAm, setQrBodyAm] = useState('');

  const runAction = async (fn: () => Promise<void>, successText: string) => {
    setError(null);
    setFeedback(null);
    try {
      await fn();
      setFeedback(successText);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Action failed');
    }
  };

  // Duplicate reference detection map
  const refCounts = useMemo(() => {
    const map = new Map<string, number>();
    deposits.forEach((d) => {
      const norm = normalizeDepositRef(d.reference);
      map.set(norm, (map.get(norm) ?? 0) + 1);
    });
    return map;
  }, [deposits]);

  // Daily Reconciliation Aggregation
  const dailyReconciliation = useMemo(() => {
    const days = new Map<
      string,
      {
        date: string;
        telebirrApprovedCents: number;
        cbeApprovedCents: number;
        pendingCents: number;
        rejectedCount: number;
        totalApprovedCount: number;
      }
    >();
    deposits.forEach((d) => {
      const ms = d.createdAt?.toMillis?.();
      if (!ms) return;
      const date = new Date(ms).toISOString().slice(0, 10);
      const row = days.get(date) ?? {
        date,
        telebirrApprovedCents: 0,
        cbeApprovedCents: 0,
        pendingCents: 0,
        rejectedCount: 0,
        totalApprovedCount: 0,
      };
      if (d.status === 'approved') {
        row.totalApprovedCount += 1;
        if (d.method === 'telebirr') row.telebirrApprovedCents += d.amountCents;
        else row.cbeApprovedCents += d.amountCents;
      } else if (d.status === 'pending') {
        row.pendingCents += d.amountCents;
      } else {
        row.rejectedCount += 1;
      }
      days.set(date, row);
    });
    return Array.from(days.values()).sort((a, b) => b.date.localeCompare(a.date));
  }, [deposits]);

  // Referral Abuse Detection
  const referralAbuseFlags = useMemo(() => {
    const flags: { referralId: string; referrerUid: string; reason: string }[] = [];
    const byReferrerDay = new Map<string, number>();
    referrals.forEach((r) => {
      const refdUser = userByUid.get(r.referredUid);
      if (refdUser && (refdUser.status === 'suspended' || refdUser.status === 'banned')) {
        flags.push({
          referralId: r.id,
          referrerUid: r.referrerUid,
          reason: `Referred user is ${refdUser.status}`,
        });
      }
      const dayKey = `${r.referrerUid}_${r.createdAt?.toMillis?.() ? new Date(r.createdAt.toMillis()).toISOString().slice(0, 10) : 'unk'}`;
      const cnt = (byReferrerDay.get(dayKey) ?? 0) + 1;
      byReferrerDay.set(dayKey, cnt);
      if (cnt >= 3) {
        flags.push({
          referralId: r.id,
          referrerUid: r.referrerUid,
          reason: `Velocity alert: ${cnt} signups under same referrer in 24h`,
        });
      }
    });
    return flags;
  }, [referrals, userByUid]);

  return (
    <div className="space-y-4 text-xs">
      {feedback && <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-300">{feedback}</div>}
      {error && <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-red-300">{error}</div>}

      {/* ORDERS */}
      {tab === 'orders' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative min-w-[200px]">
                <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Order #, service, customer..."
                  className="min-h-[40px] pl-9 pr-3 rounded-xl bg-[#09090F] border border-white/10 text-white"
                />
              </div>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="min-h-[40px] px-3 rounded-xl bg-[#09090F] border border-white/10 text-white"
              >
                <option value="all">All Statuses</option>
                <option value="requested">Requested</option>
                <option value="accepted">Accepted</option>
                <option value="in_progress">In Progress</option>
                <option value="completed">Completed</option>
                <option value="rejected">Rejected</option>
                <option value="cancelled">Cancelled</option>
                <option value="refunded">Refunded</option>
              </select>
            </div>
            <button
              type="button"
              onClick={() =>
                exportCsv(
                  'boostora-orders',
                  ['OrderNumber', 'UID', 'Service', 'Qty', 'DiscountETB', 'TotalETB', 'RefundedETB', 'Status', 'AssignedStaff'],
                  orders.map((o) => [
                    o.orderNumber,
                    o.uid,
                    o.serviceNameEn,
                    o.quantity,
                    ((o.discountCents ?? 0) / 100).toFixed(2),
                    (o.totalCents / 100).toFixed(2),
                    (o.refundedCents / 100).toFixed(2),
                    o.status,
                    adminByUid.get(o.assignedAdminUid || '')?.email || '',
                  ]),
                )
              }
              className="px-3.5 min-h-[40px] rounded-xl bg-white/5 border border-white/10 text-white flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export CSV</span>
            </button>
          </div>

          {/* Bulk Actions Bar */}
          {selectedOrderIds.length > 0 && canOps && (
            <div className="bg-[#11111B] border border-purple-500/40 rounded-2xl p-3.5 flex flex-wrap items-center gap-2.5">
              <span className="text-white font-semibold">{selectedOrderIds.length} selected:</span>
              <select
                value={bulkOrderAssignee}
                onChange={(e) => setBulkOrderAssignee(e.target.value)}
                className="min-h-[36px] px-2.5 rounded-lg bg-[#09090F] border border-white/10 text-white"
              >
                <option value="">Keep assignee...</option>
                {admins.filter((a) => a.isActive).map((a) => (
                  <option key={a.uid} value={a.uid}>
                    Assign: {a.email}
                  </option>
                ))}
              </select>
              <select
                value={bulkOrderStatus}
                onChange={(e) => setBulkOrderStatus(e.target.value as OrderStatus | '')}
                className="min-h-[36px] px-2.5 rounded-lg bg-[#09090F] border border-white/10 text-white"
              >
                <option value="">Keep status...</option>
                <option value="accepted">accepted</option>
                <option value="in_progress">in_progress</option>
                <option value="completed">completed</option>
              </select>
              <input
                type="text"
                value={bulkOrderReason}
                onChange={(e) => setBulkOrderReason(e.target.value)}
                placeholder="Bulk audit reason..."
                className="flex-1 min-w-[160px] min-h-[36px] px-2.5 rounded-lg bg-[#09090F] border border-white/10 text-white"
              />
              <button
                type="button"
                onClick={() =>
                  runAction(async () => {
                    const res = await adminBulkUpdateOrders({
                      orderIds: selectedOrderIds,
                      adminUid,
                      adminRole,
                      nextStatus: bulkOrderStatus || undefined,
                      assignedAdminUid: bulkOrderAssignee || undefined,
                      reason: bulkOrderReason || 'Bulk operations update',
                    });
                    setSelectedOrderIds([]);
                    setBulkOrderReason('');
                    setFeedback(`Bulk complete: ${res.succeeded} updated, ${res.skipped} skipped`);
                  }, 'Bulk action completed')
                }
                className="px-3.5 py-2 rounded-lg bg-gradient-to-r from-violet-600 to-pink-500 text-white font-semibold"
              >
                Apply Bulk
              </button>
            </div>
          )}

          <div className="overflow-x-auto bg-[#11111B] border border-white/10 rounded-2xl">
            <table className="w-full text-left">
              <thead className="border-b border-white/10 text-slate-400">
                <tr>
                  <th className="p-3 w-8">
                    <input
                      type="checkbox"
                      checked={orders.length > 0 && selectedOrderIds.length === orders.length}
                      onChange={(e) => setSelectedOrderIds(e.target.checked ? orders.map((o) => o.id) : [])}
                    />
                  </th>
                  <th className="p-3">Order</th>
                  <th className="p-3">Customer</th>
                  <th className="p-3">Staff</th>
                  <th className="p-3">Status</th>
                  <th className="p-3 text-right">Total</th>
                  <th className="p-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/10">
                {orders
                  .filter((o) => (statusFilter === 'all' ? true : o.status === statusFilter))
                  .filter((o) =>
                    `${o.orderNumber} ${o.serviceNameEn} ${userByUid.get(o.uid)?.email || ''}`
                      .toLowerCase()
                      .includes(search.toLowerCase()),
                  )
                  .map((o) => (
                    <tr key={o.id} className="hover:bg-white/[0.02]">
                      <td className="p-3">
                        <input
                          type="checkbox"
                          checked={selectedOrderIds.includes(o.id)}
                          onChange={() =>
                            setSelectedOrderIds((prev) =>
                              prev.includes(o.id) ? prev.filter((id) => id !== o.id) : [...prev, o.id],
                            )
                          }
                        />
                      </td>
                      <td className="p-3">
                        <div className="font-mono-num text-white">{o.orderNumber}</div>
                        <div className="text-[11px] text-slate-400">
                          {o.serviceNameEn}
                          {o.couponCode ? ` · Coupon ${o.couponCode}` : ''}
                        </div>
                      </td>
                      <td className="p-3 text-slate-300">{userByUid.get(o.uid)?.email || o.uid}</td>
                      <td className="p-3 text-slate-400">{adminByUid.get(o.assignedAdminUid || '')?.email || 'Unassigned'}</td>
                      <td className="p-3 text-pink-300 font-medium">{o.status}</td>
                      <td className="p-3 text-right tabular-nums text-white">{formatEtb(o.totalCents)}</td>
                      <td className="p-3 text-right">
                        <button
                          type="button"
                          onClick={() => {
                            setActiveOrder(o);
                            setOrderNextStatus(o.status);
                            setOrderAssignedUid(o.assignedAdminUid || adminUid);
                            setOrderReason('');
                            setDeliveryLink(o.deliveryLinks?.[0] || '');
                            setDeliveryNotes(o.deliveryNotes || '');
                            setRefundBirr('');
                          }}
                          className="px-3 py-1.5 rounded-lg bg-white/5 border border-white/10 text-white"
                        >
                          Manage
                        </button>
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>

          {activeOrder && (
            <div className="bg-[#11111B] border border-purple-500/40 rounded-2xl p-5 space-y-3">
              <div className="flex justify-between">
                <h4 className="font-semibold text-white">
                  {activeOrder.orderNumber} — {activeOrder.serviceNameEn} ({activeOrder.status})
                </h4>
                <button type="button" onClick={() => setActiveOrder(null)} className="text-slate-400">
                  Close
                </button>
              </div>
              <p className="text-slate-300">
                Target: {activeOrder.targetUrlOrHandle} | Brief: {activeOrder.briefNotes}
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <select
                  value={orderAssignedUid}
                  onChange={(e) => setOrderAssignedUid(e.target.value)}
                  className="min-h-[40px] px-3 rounded-xl bg-[#09090F] border border-white/10 text-white"
                >
                  <option value="">Assign staff...</option>
                  {admins.filter((a) => a.isActive).map((a) => (
                    <option key={a.uid} value={a.uid}>
                      {a.email} ({a.roleId})
                    </option>
                  ))}
                </select>
                <select
                  value={orderNextStatus}
                  onChange={(e) => setOrderNextStatus(e.target.value as OrderStatus)}
                  className="min-h-[40px] px-3 rounded-xl bg-[#09090F] border border-white/10 text-white"
                >
                  <option value={activeOrder.status}>{activeOrder.status} (keep / reassign)</option>
                  {canOps && (
                    <>
                      <option value="accepted">accepted</option>
                      <option value="in_progress">in_progress</option>
                      <option value="completed">completed</option>
                      <option value="rejected">rejected (auto-refund)</option>
                      <option value="cancelled">cancelled (auto-refund)</option>
                    </>
                  )}
                  {canFinance && <option value="refunded">refunded (finance full/partial)</option>}
                </select>
                <input
                  type="text"
                  value={orderReason}
                  onChange={(e) => setOrderReason(e.target.value)}
                  placeholder="Required audit note / reason..."
                  className="min-h-[40px] px-3 rounded-xl bg-[#09090F] border border-white/10 text-white"
                />
              </div>
              {orderNextStatus === 'completed' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    type="url"
                    value={deliveryLink}
                    onChange={(e) => setDeliveryLink(e.target.value)}
                    placeholder="Delivery URL (https://...)"
                    className="min-h-[40px] px-3 rounded-xl bg-[#09090F] border border-white/10 text-white"
                  />
                  <input
                    type="text"
                    value={deliveryNotes}
                    onChange={(e) => setDeliveryNotes(e.target.value)}
                    placeholder="Delivery notes for customer..."
                    className="min-h-[40px] px-3 rounded-xl bg-[#09090F] border border-white/10 text-white"
                  />
                </div>
              )}
              {orderNextStatus === 'refunded' && canFinance && (
                <input
                  type="number"
                  step="0.01"
                  value={refundBirr}
                  onChange={(e) => setRefundBirr(e.target.value)}
                  placeholder={`Refund ETB (max ${((activeOrder.totalCents - activeOrder.refundedCents) / 100).toFixed(2)})`}
                  className="min-h-[40px] px-3 rounded-xl bg-[#09090F] border border-white/10 text-white"
                />
              )}
              <button
                type="button"
                disabled={!(canOps || canFinance)}
                onClick={() =>
                  runAction(
                    () =>
                      adminUpdateOrderTransaction({
                        orderId: activeOrder.id,
                        adminUid,
                        adminRole,
                        nextStatus: orderNextStatus,
                        assignedAdminUid: orderAssignedUid || undefined,
                        reason: orderReason,
                        deliveryLinks: deliveryLink.trim() ? [deliveryLink.trim()] : activeOrder.deliveryLinks,
                        deliveryNotes: deliveryNotes.trim() || undefined,
                        refundAmountCents: refundBirr ? Math.round(Number(refundBirr) * 100) : undefined,
                      }),
                    'Order updated',
                  ).then(() => setActiveOrder(null))
                }
                className="px-4 py-2 min-h-[40px] rounded-xl bg-gradient-to-r from-violet-600 to-pink-500 text-white font-semibold"
              >
                Apply Order Update
              </button>
            </div>
          )}
        </div>
      )}

      {/* PAYMENTS (MANUAL VERIFICATION + DUPLICATE DETECTION + DAILY RECONCILIATION) */}
      {tab === 'payments' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setPaymentSubTab('queue')}
                className={`px-3.5 py-2 rounded-xl border ${
                  paymentSubTab === 'queue'
                    ? 'bg-gradient-to-r from-violet-600 to-pink-500 text-white border-transparent font-semibold'
                    : 'bg-[#11111B] text-slate-300 border-white/10'
                }`}
              >
                Deposit Queue ({deposits.length})
              </button>
              <button
                type="button"
                onClick={() => setPaymentSubTab('reconciliation')}
                className={`px-3.5 py-2 rounded-xl border ${
                  paymentSubTab === 'reconciliation'
                    ? 'bg-gradient-to-r from-violet-600 to-pink-500 text-white border-transparent font-semibold'
                    : 'bg-[#11111B] text-slate-300 border-white/10'
                }`}
              >
                Daily Reconciliation ({dailyReconciliation.length} days)
              </button>
            </div>

            <button
              type="button"
              onClick={() =>
                exportCsv(
                  'boostora-deposits',
                  ['ID', 'UID', 'Method', 'Reference', 'AmountETB', 'Status', 'CreatedAt'],
                  deposits.map((d) => [d.id, d.uid, d.method, d.reference, (d.amountCents / 100).toFixed(2), d.status, formatDateTime(d.createdAt)]),
                )
              }
              className="px-3.5 min-h-[40px] rounded-xl bg-white/5 border border-white/10 text-white flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export CSV</span>
            </button>
          </div>

          {paymentSubTab === 'queue' && (
            <>
              <p className="text-amber-200 bg-amber-500/10 border border-amber-500/25 rounded-xl p-3">
                Manual Statement Verification: Official Telebirr/CBE webhooks are not connected. Always match exact bank/Telebirr reference before crediting.
              </p>
              <div className="overflow-x-auto bg-[#11111B] border border-white/10 rounded-2xl">
                <table className="w-full text-left">
                  <thead className="border-b border-white/10 text-slate-400">
                    <tr>
                      <th className="p-3">Reference</th>
                      <th className="p-3">User</th>
                      <th className="p-3 text-right">Amount</th>
                      <th className="p-3">Receipt</th>
                      <th className="p-3">Status</th>
                      <th className="p-3 text-right">Review</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/10">
                    {deposits.map((d) => {
                      const dupCount = refCounts.get(normalizeDepositRef(d.reference)) ?? 0;
                      const safeReceipt = d.receiptUrl ? sanitizeExternalUrl(d.receiptUrl) : null;
                      return (
                        <tr key={d.id} className="hover:bg-white/[0.02]">
                          <td className="p-3">
                            <div className="font-mono-num text-white flex items-center gap-2">
                              <span>
                                {d.method.toUpperCase()} · {d.reference}
                              </span>
                              {dupCount > 1 && (
                                <span className="inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded bg-red-500/20 text-red-300 border border-red-500/40">
                                  <AlertTriangle className="w-3 h-3" />
                                  Duplicate Ref ({dupCount}x)
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-slate-400">{formatDateTime(d.createdAt)}</div>
                          </td>
                          <td className="p-3 text-slate-300">{userByUid.get(d.uid)?.email || d.uid}</td>
                          <td className="p-3 text-right tabular-nums text-emerald-400 font-semibold">{formatEtb(d.amountCents)}</td>
                          <td className="p-3">
                            {safeReceipt ? (
                              <a
                                href={safeReceipt}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-pink-400 underline"
                              >
                                <span>View</span>
                                <ExternalLink className="w-3 h-3" />
                              </a>
                            ) : (
                              <span className="text-slate-500">—</span>
                            )}
                          </td>
                          <td className="p-3 text-slate-200">{d.status}</td>
                          <td className="p-3 text-right">
                            {d.status === 'pending' && canFinance ? (
                              <button
                                type="button"
                                onClick={() => {
                                  setReviewDeposit(d);
                                  setDepReason('');
                                }}
                                className="px-3 py-1.5 rounded-lg bg-gradient-to-r from-violet-600 to-pink-500 text-white font-semibold"
                              >
                                Verify
                              </button>
                            ) : (
                              <span className="text-slate-500">{d.rejectionReason || 'Processed'}</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {reviewDeposit && (
                <div className="bg-[#11111B] border border-purple-500/40 rounded-2xl p-5 space-y-3">
                  <div className="flex justify-between">
                    <h4 className="font-semibold text-white">
                      Verify {reviewDeposit.method.toUpperCase()} {reviewDeposit.reference} — {formatEtb(reviewDeposit.amountCents)}
                    </h4>
                    <button type="button" onClick={() => setReviewDeposit(null)} className="text-slate-400">
                      Close
                    </button>
                  </div>
                  {reviewDeposit.receiptUrl && sanitizeExternalUrl(reviewDeposit.receiptUrl) && (
                    <a
                      href={sanitizeExternalUrl(reviewDeposit.receiptUrl)!}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-pink-400 underline block"
                    >
                      Open Receipt Link: {reviewDeposit.receiptUrl}
                    </a>
                  )}
                  <input
                    type="text"
                    value={depReason}
                    onChange={(e) => setDepReason(e.target.value)}
                    placeholder="Statement match ref or rejection reason (required)..."
                    className="w-full min-h-[40px] px-3 rounded-xl bg-[#09090F] border border-white/10 text-white"
                  />
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        runAction(
                          () =>
                            adminReviewDepositTransaction({
                              depositId: reviewDeposit.id,
                              adminUid,
                              adminRole,
                              decision: 'approved',
                              reason: depReason,
                            }),
                          'Deposit approved & wallet credited',
                        ).then(() => setReviewDeposit(null))
                      }
                      className="px-4 py-2 rounded-xl bg-emerald-500 text-slate-950 font-semibold"
                    >
                      Approve & Credit Wallet
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        runAction(
                          () =>
                            adminReviewDepositTransaction({
                              depositId: reviewDeposit.id,
                              adminUid,
                              adminRole,
                              decision: 'rejected',
                              reason: depReason,
                            }),
                          'Deposit rejected',
                        ).then(() => setReviewDeposit(null))
                      }
                      className="px-4 py-2 rounded-xl bg-red-500 text-white font-semibold"
                    >
                      Reject Deposit
                    </button>
                  </div>
                </div>
              )}
            </>
          )}

          {paymentSubTab === 'reconciliation' && (
            <div className="overflow-x-auto bg-[#11111B] border border-white/10 rounded-2xl">
              <table className="w-full text-left">
                <thead className="border-b border-white/10 text-slate-400">
                  <tr>
                    <th className="p-3">Date</th>
                    <th className="p-3 text-right">Telebirr Approved</th>
                    <th className="p-3 text-right">CBE Approved</th>
                    <th className="p-3 text-right">Pending</th>
                    <th className="p-3 text-right">Approved / Rejected</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/10">
                  {dailyReconciliation.map((row) => (
                    <tr key={row.date}>
                      <td className="p-3 font-mono-num text-white">{row.date}</td>
                      <td className="p-3 text-right tabular-nums text-emerald-400">{formatEtb(row.telebirrApprovedCents)}</td>
                      <td className="p-3 text-right tabular-nums text-pink-300">{formatEtb(row.cbeApprovedCents)}</td>
                      <td className="p-3 text-right tabular-nums text-amber-300">{formatEtb(row.pendingCents)}</td>
                      <td className="p-3 text-right tabular-nums text-slate-300">
                        {row.totalApprovedCount} / {row.rejectedCount}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* WALLETS & FULL LEDGER EXPLORER */}
      {tab === 'wallets' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setWalletSubTab('wallets')}
                className={`px-3.5 py-2 rounded-xl border ${
                  walletSubTab === 'wallets'
                    ? 'bg-gradient-to-r from-violet-600 to-pink-500 text-white border-transparent font-semibold'
                    : 'bg-[#11111B] text-slate-300 border-white/10'
                }`}
              >
                User Wallets ({wallets.length})
              </button>
              <button
                type="button"
                onClick={() => setWalletSubTab('ledger')}
                className={`px-3.5 py-2 rounded-xl border ${
                  walletSubTab === 'ledger'
                    ? 'bg-gradient-to-r from-violet-600 to-pink-500 text-white border-transparent font-semibold'
                    : 'bg-[#11111B] text-slate-300 border-white/10'
                }`}
              >
                Full Immutable Ledger ({ledger.length})
              </button>
            </div>
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search user email, ledger reason, ref..."
              className="min-h-[38px] px-3 rounded-xl bg-[#09090F] border border-white/10 text-white min-w-[220px]"
            />
          </div>

          {walletSubTab === 'wallets' && (
            <>
              <div className="overflow-x-auto bg-[#11111B] border border-white/10 rounded-2xl">
                <table className="w-full text-left">
                  <thead className="border-b border-white/10 text-slate-400">
                    <tr>
                      <th className="p-3">User</th>
                      <th className="p-3 text-right">Balance</th>
                      <th className="p-3">Frozen</th>
                      <th className="p-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/10">
                    {wallets
                      .filter((w) =>
                        `${w.uid} ${userByUid.get(w.uid)?.email || ''}`.toLowerCase().includes(search.toLowerCase()),
                      )
                      .map((w) => (
                        <tr key={w.uid}>
                          <td className="p-3 text-white">{userByUid.get(w.uid)?.email || w.uid}</td>
                          <td className="p-3 text-right tabular-nums text-emerald-400 font-semibold">{formatEtb(w.balanceCents)}</td>
                          <td className="p-3 text-slate-300">{w.frozen ? `Yes (${w.freezeReason || ''})` : 'No'}</td>
                          <td className="p-3 text-right">
                            {canFinance && (
                              <button
                                type="button"
                                onClick={() => {
                                  setWalletTarget(w);
                                  setAdjBirr('0');
                                  setAdjReason('');
                                }}
                                className="px-3 py-1.5 rounded-lg bg-white/5 border border-white/10 text-white"
                              >
                                Adjust / Freeze
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>

              {walletTarget && canFinance && (
                <div className="bg-[#11111B] border border-purple-500/40 rounded-2xl p-5 space-y-3">
                  <div className="flex justify-between">
                    <h4 className="font-semibold text-white">Wallet: {userByUid.get(walletTarget.uid)?.email || walletTarget.uid}</h4>
                    <button type="button" onClick={() => setWalletTarget(null)} className="text-slate-400">
                      Close
                    </button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <select
                      value={adjType}
                      onChange={(e) => setAdjType(e.target.value as 'admin_credit' | 'admin_debit' | 'reversal')}
                      className="min-h-[40px] px-3 rounded-xl bg-[#09090F] border border-white/10 text-white"
                    >
                      <option value="admin_credit">Credit (+)</option>
                      <option value="admin_debit">Debit (-)</option>
                      <option value="reversal">Reversal Entry (-)</option>
                    </select>
                    <input
                      type="number"
                      step="0.01"
                      value={adjBirr}
                      onChange={(e) => setAdjBirr(e.target.value)}
                      placeholder="Amount ETB"
                      className="min-h-[40px] px-3 rounded-xl bg-[#09090F] border border-white/10 text-white"
                    />
                    <input
                      type="text"
                      value={adjReason}
                      onChange={(e) => setAdjReason(e.target.value)}
                      placeholder="Mandatory audit reason..."
                      className="min-h-[40px] px-3 rounded-xl bg-[#09090F] border border-white/10 text-white"
                    />
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        const cents = Math.round(Math.abs(Number(adjBirr) || 0) * 100);
                        const signed = adjType === 'admin_credit' ? cents : -cents;
                        runAction(
                          () =>
                            adminAdjustWalletTransaction({
                              targetUid: walletTarget.uid,
                              adminUid,
                              adminRole,
                              deltaCents: signed,
                              type: adjType,
                              reason: adjReason,
                            }),
                          'Wallet adjusted',
                        ).then(() => setWalletTarget(null));
                      }}
                      className="px-4 py-2 rounded-xl bg-gradient-to-r from-violet-600 to-pink-500 text-white font-semibold"
                    >
                      Apply Ledger Entry
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        runAction(
                          () =>
                            adminAdjustWalletTransaction({
                              targetUid: walletTarget.uid,
                              adminUid,
                              adminRole,
                              deltaCents: 0,
                              type: 'admin_credit',
                              reason: adjReason || (walletTarget.frozen ? 'Unfrozen by finance' : 'Frozen by finance'),
                              freeze: !walletTarget.frozen,
                              freezeReason: adjReason,
                            }),
                          walletTarget.frozen ? 'Wallet unfrozen' : 'Wallet frozen',
                        ).then(() => setWalletTarget(null))
                      }
                      className="px-4 py-2 rounded-xl bg-amber-500 text-slate-950 font-semibold"
                    >
                      {walletTarget.frozen ? 'Unfreeze Wallet' : 'Freeze Wallet'}
                    </button>
                  </div>
                </div>
              )}
            </>
          )}

          {walletSubTab === 'ledger' && (
            <div className="bg-[#11111B] border border-white/10 rounded-2xl divide-y divide-white/10">
              {ledger
                .filter((l) =>
                  `${l.uid} ${userByUid.get(l.uid)?.email || ''} ${l.type} ${l.reason} ${l.referenceId}`
                    .toLowerCase()
                    .includes(search.toLowerCase()),
                )
                .map((l) => (
                  <div key={l.id} className="p-3.5 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="text-white font-medium">{l.reason}</div>
                      <div className="text-[11px] text-slate-400">
                        {userByUid.get(l.uid)?.email || l.uid} · {l.type} · Ref {l.referenceId} · Bal After {formatEtb(l.balanceAfterCents)}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className={`font-semibold tabular-nums ${l.amountCents >= 0 ? 'text-emerald-400' : 'text-pink-300'}`}>
                        {l.amountCents >= 0 ? `+${formatEtb(l.amountCents)}` : formatEtb(l.amountCents)}
                      </div>
                      <div className="text-[11px] text-slate-500">{formatDateTime(l.createdAt)}</div>
                    </div>
                  </div>
                ))}
            </div>
          )}
        </div>
      )}

      {/* REFERRALS (RULES + ABUSE FLAGS + APPROVAL QUEUE) */}
      {tab === 'referrals' && (
        <div className="space-y-5">
          {adminRole === 'super_admin' && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                runAction(
                  () =>
                    adminSaveSettingsDoc({
                      docId: 'referrals',
                      data: {
                        enabled: refEnabled,
                        rewardCents: Math.max(0, Math.round((Number(refRewardBirr) || 0) * 100)),
                        qualifyingMinOrderCents: Math.max(0, Math.round((Number(refMinOrderBirr) || 0) * 100)),
                        maxRewardsPerUser: Math.max(1, Math.round(Number(refMaxRewards) || 25)),
                      },
                      adminUid,
                      adminRole,
                      reason: 'Updated referral program rules & limits',
                    }),
                  'Referral rules saved',
                );
              }}
              className="bg-[#11111B] border border-white/10 rounded-2xl p-5 space-y-3"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-white">Referral Program Rules & Limits</h3>
                <label className="flex items-center gap-2 text-slate-200">
                  <input type="checkbox" checked={refEnabled} onChange={(e) => setRefEnabled(e.target.checked)} className="accent-purple-500" />
                  <span>Enabled</span>
                </label>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-slate-400 mb-1">Reward Amount (ETB)</label>
                  <input
                    type="number"
                    value={refRewardBirr}
                    onChange={(e) => setRefRewardBirr(e.target.value)}
                    className="w-full min-h-[38px] px-3 rounded-xl bg-[#09090F] border border-white/10 text-white"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1">Min Qualifying Order (ETB)</label>
                  <input
                    type="number"
                    value={refMinOrderBirr}
                    onChange={(e) => setRefMinOrderBirr(e.target.value)}
                    className="w-full min-h-[38px] px-3 rounded-xl bg-[#09090F] border border-white/10 text-white"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1">Max Rewards Per User</label>
                  <input
                    type="number"
                    value={refMaxRewards}
                    onChange={(e) => setRefMaxRewards(e.target.value)}
                    className="w-full min-h-[38px] px-3 rounded-xl bg-[#09090F] border border-white/10 text-white"
                  />
                </div>
              </div>
              <button type="submit" className="px-4 py-2 rounded-xl bg-gradient-to-r from-violet-600 to-pink-500 text-white font-semibold">
                Save Referral Rules
              </button>
            </form>
          )}

          {referralAbuseFlags.length > 0 && (
            <div className="bg-red-500/10 border border-red-500/30 rounded-2xl p-4 space-y-2">
              <div className="flex items-center gap-2 text-red-300 font-semibold">
                <ShieldAlert className="w-4 h-4" />
                <span>Referral Abuse Flags ({referralAbuseFlags.length})</span>
              </div>
              {referralAbuseFlags.map((flag, i) => (
                <div key={`${flag.referralId}_${i}`} className="text-red-200">
                  Referrer {userByUid.get(flag.referrerUid)?.email || flag.referrerUid}: {flag.reason}
                </div>
              ))}
            </div>
          )}

          <div className="bg-[#11111B] border border-white/10 rounded-2xl p-5 space-y-4">
            <h3 className="text-sm font-semibold text-white">Referrals & Reward Queue ({referrals.length})</h3>
            {rewards.length === 0 ? (
              <p className="text-slate-400">No referral rewards pending or issued yet.</p>
            ) : (
              <div className="divide-y divide-white/10">
                {rewards.map((r) => (
                  <div key={r.id} className="py-3 flex items-center justify-between gap-2">
                    <div>
                      <div className="text-white font-medium">
                        Referrer: {userByUid.get(r.referrerUid)?.email || r.referrerUid} · {formatEtb(r.rewardCents)}
                      </div>
                      <div className="text-slate-400">Status: {r.status}</div>
                    </div>
                    {canFinance && (
                      <div className="flex gap-2">
                        {r.status === 'pending' && (
                          <button
                            type="button"
                            onClick={() =>
                              runAction(
                                () =>
                                  adminReviewReferralReward({
                                    rewardId: r.id,
                                    referralId: r.referralId,
                                    referrerUid: r.referrerUid,
                                    rewardCents: r.rewardCents,
                                    decision: 'approved',
                                    adminUid,
                                    adminRole,
                                    reason: 'Qualified referral approved',
                                  }),
                                'Reward approved',
                              )
                            }
                            className="px-3 py-1.5 rounded-lg bg-emerald-500 text-slate-950 font-semibold"
                          >
                            Approve
                          </button>
                        )}
                        {r.status === 'approved' && (
                          <button
                            type="button"
                            onClick={() =>
                              runAction(
                                () =>
                                  adminReviewReferralReward({
                                    rewardId: r.id,
                                    referralId: r.referralId,
                                    referrerUid: r.referrerUid,
                                    rewardCents: r.rewardCents,
                                    decision: 'reversed',
                                    adminUid,
                                    adminRole,
                                    reason: 'Abuse check reversal',
                                  }),
                                'Reward reversed',
                              )
                            }
                            className="px-3 py-1.5 rounded-lg bg-red-500 text-white font-semibold"
                          >
                            Reverse
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* NOTIFICATIONS (ONE / GROUP / ALL + TEMPLATES + SCHEDULED + BANNERS) */}
      {tab === 'comms' && (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2">
            {(
              [
                ['send', 'Send Notifications'],
                ['templates', `Templates (${notificationTemplates.length})`],
                ['scheduled', `Scheduled Queue (${scheduledNotifications.length})`],
                ['banners', `Banners (${announcements.length})`],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                onClick={() => setCommsSubTab(k)}
                className={`px-3.5 py-2 rounded-xl border ${
                  commsSubTab === k
                    ? 'bg-gradient-to-r from-violet-600 to-pink-500 text-white border-transparent font-semibold'
                    : 'bg-[#11111B] text-slate-300 border-white/10'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {commsSubTab === 'send' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              <div className="lg:col-span-7 bg-[#11111B] border border-white/10 rounded-2xl p-5 space-y-3">
                <h3 className="text-sm font-semibold text-white">Send Direct, Group, or Broadcast Notification</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <select
                    value={audience}
                    onChange={(e) => setAudience(e.target.value as 'all' | 'active' | 'with_orders' | 'single')}
                    className="min-h-[40px] px-3 rounded-xl bg-[#09090F] border border-white/10 text-white"
                  >
                    <option value="all">All Users ({users.length})</option>
                    <option value="active">Active Users Only ({users.filter((u) => u.status === 'active').length})</option>
                    <option value="with_orders">Users With Orders</option>
                    <option value="single">Single User</option>
                  </select>
                  {audience === 'single' && (
                    <select
                      value={directUid}
                      onChange={(e) => setDirectUid(e.target.value)}
                      className="min-h-[40px] px-3 rounded-xl bg-[#09090F] border border-white/10 text-white"
                    >
                      <option value="">Select user...</option>
                      {users.map((u) => (
                        <option key={u.uid} value={u.uid}>
                          {u.name} ({u.email})
                        </option>
                      ))}
                    </select>
                  )}
                </div>

                <input
                  placeholder="Title (English)"
                  value={msgTitleEn}
                  onChange={(e) => setMsgTitleEn(e.target.value)}
                  className="w-full min-h-[40px] px-3 rounded-xl bg-[#09090F] border border-white/10 text-white"
                />
                <input
                  placeholder="Title (Amharic)"
                  value={msgTitleAm}
                  onChange={(e) => setMsgTitleAm(e.target.value)}
                  className="w-full min-h-[40px] px-3 rounded-xl bg-[#09090F] border border-white/10 text-white"
                />
                <textarea
                  rows={3}
                  placeholder="Body (English)"
                  value={msgBodyEn}
                  onChange={(e) => setMsgBodyEn(e.target.value)}
                  className="w-full p-3 rounded-xl bg-[#09090F] border border-white/10 text-white"
                />
                <textarea
                  rows={3}
                  placeholder="Body (Amharic)"
                  value={msgBodyAm}
                  onChange={(e) => setMsgBodyAm(e.target.value)}
                  className="w-full p-3 rounded-xl bg-[#09090F] border border-white/10 text-white"
                />

                <div className="flex flex-wrap items-center gap-3">
                  {canSupport && (
                    <button
                      type="button"
                      onClick={() => {
                        const orderUidSet = new Set(orders.map((o) => o.uid));
                        const targets =
                          audience === 'single'
                            ? directUid
                              ? [directUid]
                              : []
                            : audience === 'active'
                              ? users.filter((u) => u.status === 'active').map((u) => u.uid)
                              : audience === 'with_orders'
                                ? users.filter((u) => orderUidSet.has(u.uid)).map((u) => u.uid)
                                : users.map((u) => u.uid);
                        runAction(async () => {
                          if (!msgTitleEn.trim() || !msgBodyEn.trim()) throw new Error('Title and body required');
                          const cnt = await adminSendGroupNotification({
                            targetUids: targets,
                            type: 'announcement',
                            titleEn: msgTitleEn,
                            titleAm: msgTitleAm || msgTitleEn,
                            bodyEn: msgBodyEn,
                            bodyAm: msgBodyAm || msgBodyEn,
                            adminUid,
                            adminRole,
                            reason: `Notification sent to audience=${audience}`,
                          });
                          setFeedback(`Notification sent to ${cnt} user(s)`);
                        }, 'Notification sent');
                      }}
                      className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-violet-600 to-pink-500 text-white font-semibold flex items-center gap-1.5"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>Send Now</span>
                    </button>
                  )}

                  {canSupport && (
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="datetime-local"
                        value={scheduleDatetime}
                        onChange={(e) => setScheduleDatetime(e.target.value)}
                        className="min-h-[38px] px-2.5 rounded-xl bg-[#09090F] border border-white/10 text-white"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          runAction(async () => {
                            if (!scheduleDatetime || !msgTitleEn.trim() || !msgBodyEn.trim()) {
                              throw new Error('Select date/time and enter title + body');
                            }
                            await adminScheduleNotification({
                              audience,
                              targetUid: audience === 'single' ? directUid : undefined,
                              titleEn: msgTitleEn,
                              titleAm: msgTitleAm || msgTitleEn,
                              bodyEn: msgBodyEn,
                              bodyAm: msgBodyAm || msgBodyEn,
                              scheduledAtDate: new Date(scheduleDatetime),
                              adminUid,
                            });
                            setScheduleDatetime('');
                          }, 'Notification added to scheduled queue')
                        }
                        className="px-3.5 py-2 rounded-xl bg-white/10 text-white font-medium flex items-center gap-1.5"
                      >
                        <Clock className="w-3.5 h-3.5" />
                        <span>Schedule</span>
                      </button>
                    </div>
                  )}
                </div>
              </div>

              <div className="lg:col-span-5 bg-[#11111B] border border-white/10 rounded-2xl p-5 space-y-3">
                <h4 className="font-semibold text-white">Insert Saved Template</h4>
                {notificationTemplates.length === 0 ? (
                  <p className="text-slate-400">No templates saved yet. Create reusable templates in the Templates tab.</p>
                ) : (
                  <div className="space-y-2">
                    {notificationTemplates.map((tpl) => (
                      <button
                        key={tpl.id}
                        type="button"
                        onClick={() => {
                          setMsgTitleEn(tpl.titleEn);
                          setMsgTitleAm(tpl.titleAm);
                          setMsgBodyEn(tpl.bodyEn);
                          setMsgBodyAm(tpl.bodyAm);
                        }}
                        className="w-full p-3 rounded-xl bg-[#09090F] border border-white/10 hover:border-purple-400/50 text-left"
                      >
                        <div className="text-white font-medium">{tpl.name}</div>
                        <div className="text-slate-400 truncate">{tpl.titleEn}</div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {commsSubTab === 'templates' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  runAction(async () => {
                    await adminSaveNotificationTemplate({
                      template: {
                        id: makeId('tpl'),
                        name: tplName.trim(),
                        type: 'announcement',
                        titleEn: msgTitleEn,
                        titleAm: msgTitleAm || msgTitleEn,
                        bodyEn: msgBodyEn,
                        bodyAm: msgBodyAm || msgBodyEn,
                      },
                    });
                    setTplName('');
                  }, 'Template saved');
                }}
                className="bg-[#11111B] border border-white/10 rounded-2xl p-5 space-y-3"
              >
                <h4 className="font-semibold text-white">Create Notification Template</h4>
                <input
                  required
                  placeholder="Template Name (e.g. Deposit Reminder)"
                  value={tplName}
                  onChange={(e) => setTplName(e.target.value)}
                  className="w-full min-h-[40px] px-3 rounded-xl bg-[#09090F] border border-white/10 text-white"
                />
                <input
                  required
                  placeholder="Title (EN)"
                  value={msgTitleEn}
                  onChange={(e) => setMsgTitleEn(e.target.value)}
                  className="w-full min-h-[40px] px-3 rounded-xl bg-[#09090F] border border-white/10 text-white"
                />
                <input
                  placeholder="Title (AM)"
                  value={msgTitleAm}
                  onChange={(e) => setMsgTitleAm(e.target.value)}
                  className="w-full min-h-[40px] px-3 rounded-xl bg-[#09090F] border border-white/10 text-white"
                />
                <textarea
                  required
                  rows={2}
                  placeholder="Body (EN)"
                  value={msgBodyEn}
                  onChange={(e) => setMsgBodyEn(e.target.value)}
                  className="w-full p-3 rounded-xl bg-[#09090F] border border-white/10 text-white"
                />
                <textarea
                  rows={2}
                  placeholder="Body (AM)"
                  value={msgBodyAm}
                  onChange={(e) => setMsgBodyAm(e.target.value)}
                  className="w-full p-3 rounded-xl bg-[#09090F] border border-white/10 text-white"
                />
                <button type="submit" className="px-4 py-2 rounded-xl bg-gradient-to-r from-violet-600 to-pink-500 text-white font-semibold">
                  Save Template
                </button>
              </form>

              <div className="bg-[#11111B] border border-white/10 rounded-2xl p-5 divide-y divide-white/10">
                {notificationTemplates.map((tpl) => (
                  <div key={tpl.id} className="py-3 flex justify-between items-start gap-2">
                    <div>
                      <div className="text-white font-medium">{tpl.name}</div>
                      <div className="text-slate-400">{tpl.titleEn}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => runAction(() => adminDeleteNotificationTemplate(tpl.id), 'Template deleted')}
                      className="p-1.5 rounded-lg bg-red-500/15 text-red-300"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {commsSubTab === 'scheduled' && (
            <div className="bg-[#11111B] border border-white/10 rounded-2xl p-5 space-y-3">
              <p className="text-amber-200 bg-amber-500/10 border border-amber-500/25 rounded-xl p-3">
                Note: Automated background cron requires Cloud Functions (Firebase Blaze billing). On Starter Tier, use "Dispatch Now" below to deliver scheduled items.
              </p>
              <div className="divide-y divide-white/10">
                {scheduledNotifications.map((item) => (
                  <div key={item.id} className="py-3 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="text-white font-medium">
                        {item.titleEn} · <span className="text-pink-400">{item.status}</span>
                      </div>
                      <div className="text-slate-400">
                        Audience: {item.audience} · Scheduled: {formatDateTime(item.scheduledAt)}
                      </div>
                    </div>
                    {item.status === 'scheduled' && canSupport && (
                      <button
                        type="button"
                        onClick={() => {
                          const orderUidSet = new Set(orders.map((o) => o.uid));
                          const targets =
                            item.audience === 'single' && item.targetUid
                              ? [item.targetUid]
                              : item.audience === 'active'
                                ? users.filter((u) => u.status === 'active').map((u) => u.uid)
                                : item.audience === 'with_orders'
                                  ? users.filter((u) => orderUidSet.has(u.uid)).map((u) => u.uid)
                                  : users.map((u) => u.uid);
                          runAction(
                            async () => {
                              await adminDispatchScheduledNotification({ item, targetUids: targets, adminUid, adminRole });
                            },
                            'Scheduled notification dispatched',
                          );
                        }}
                        className="px-3.5 py-1.5 rounded-lg bg-gradient-to-r from-violet-600 to-pink-500 text-white font-semibold"
                      >
                        Dispatch Now
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {commsSubTab === 'banners' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  runAction(
                    () =>
                      adminPublishAnnouncement({
                        titleEn: msgTitleEn,
                        titleAm: msgTitleAm || msgTitleEn,
                        bodyEn: msgBodyEn,
                        bodyAm: msgBodyAm || msgBodyEn,
                        targetAudience: 'all',
                        adminUid,
                        adminRole,
                      }),
                    'Banner announcement published',
                  );
                }}
                className="bg-[#11111B] border border-white/10 rounded-2xl p-5 space-y-3"
              >
                <h4 className="font-semibold text-white">Publish Dashboard Banner Announcement</h4>
                <input
                  required
                  placeholder="Banner Title (EN)"
                  value={msgTitleEn}
                  onChange={(e) => setMsgTitleEn(e.target.value)}
                  className="w-full min-h-[40px] px-3 rounded-xl bg-[#09090F] border border-white/10 text-white"
                />
                <input
                  required
                  placeholder="Banner Title (AM)"
                  value={msgTitleAm}
                  onChange={(e) => setMsgTitleAm(e.target.value)}
                  className="w-full min-h-[40px] px-3 rounded-xl bg-[#09090F] border border-white/10 text-white"
                />
                <textarea
                  required
                  rows={2}
                  placeholder="Body (EN)"
                  value={msgBodyEn}
                  onChange={(e) => setMsgBodyEn(e.target.value)}
                  className="w-full p-3 rounded-xl bg-[#09090F] border border-white/10 text-white"
                />
                <textarea
                  required
                  rows={2}
                  placeholder="Body (AM)"
                  value={msgBodyAm}
                  onChange={(e) => setMsgBodyAm(e.target.value)}
                  className="w-full p-3 rounded-xl bg-[#09090F] border border-white/10 text-white"
                />
                <button type="submit" className="px-4 py-2 rounded-xl bg-gradient-to-r from-violet-600 to-pink-500 text-white font-semibold">
                  Publish Banner
                </button>
              </form>

              <div className="bg-[#11111B] border border-white/10 rounded-2xl p-5 divide-y divide-white/10">
                {announcements.map((a) => (
                  <div key={a.id} className="py-3 flex justify-between items-center gap-2">
                    <div>
                      <div className="text-white font-medium">{a.titleEn}</div>
                      <div className="text-slate-400">{formatDateTime(a.createdAt)}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        runAction(
                          () =>
                            adminDeleteCatalogDoc({
                              collectionName: 'announcements',
                              docId: a.id,
                              adminUid,
                              adminRole,
                              reason: 'Removed announcement banner',
                            }),
                          'Banner deleted',
                        )
                      }
                      className="p-1.5 rounded-lg bg-red-500/15 text-red-300"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* SUPPORT TICKETS + QUICK REPLIES + PROBLEM REPORTS */}
      {tab === 'support' && (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2">
            {(
              [
                ['tickets', `Tickets (${tickets.length})`],
                ['quick_replies', `Quick Replies (${quickReplies.length})`],
                ['reports', `Problem Reports (${reports.length})`],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                onClick={() => setSupportSubTab(k)}
                className={`px-3.5 py-2 rounded-xl border ${
                  supportSubTab === k
                    ? 'bg-gradient-to-r from-violet-600 to-pink-500 text-white border-transparent font-semibold'
                    : 'bg-[#11111B] text-slate-300 border-white/10'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {supportSubTab === 'tickets' && (
            <div className="bg-[#11111B] border border-white/10 rounded-2xl p-5 space-y-4">
              {activeTicket ? (
                <div className="space-y-3">
                  <div className="flex flex-wrap justify-between items-center gap-2 pb-3 border-b border-white/10">
                    <div>
                      <div className="text-slate-400 font-mono-num">
                        {activeTicket.ticketNumber} · {activeTicket.status} · User: {userByUid.get(activeTicket.uid)?.email || activeTicket.uid}
                      </div>
                      <div className="text-sm font-semibold text-white">{activeTicket.subject}</div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {canSupport && (
                        <select
                          value={activeTicket.assignedAdminUid || ''}
                          onChange={(e) => {
                            const nextUid = e.target.value;
                            if (!nextUid) return;
                            runAction(
                              () => adminAssignTicket({ ticketId: activeTicket.id, assignedAdminUid: nextUid, adminUid, adminRole }),
                              'Ticket assigned to staff',
                            );
                          }}
                          className="min-h-[36px] px-2.5 rounded-lg bg-[#09090F] border border-white/10 text-white"
                        >
                          <option value="">Assign to staff...</option>
                          {admins.filter((a) => a.isActive).map((a) => (
                            <option key={a.uid} value={a.uid}>
                              {a.email}
                            </option>
                          ))}
                        </select>
                      )}
                      {activeTicket.status !== 'closed' && canSupport && (
                        <button
                          type="button"
                          onClick={() =>
                            runAction(async () => {
                              await updateTicketStatus(activeTicket.id, 'closed');
                              setActiveTicket(null);
                            }, 'Ticket closed')
                          }
                          className="px-3 py-1.5 rounded-lg bg-red-500/15 border border-red-500/30 text-red-300"
                        >
                          Close Ticket
                        </button>
                      )}
                      <button type="button" onClick={() => setActiveTicket(null)} className="px-3 py-1.5 rounded-lg bg-white/5 text-white">
                        Back
                      </button>
                    </div>
                  </div>

                  <div className="space-y-2 max-h-64 overflow-y-auto">
                    {ticketMsgs.map((m) => (
                      <div
                        key={m.id}
                        className={`p-3 rounded-xl ${
                          m.senderType === 'admin' ? 'bg-purple-500/15 border border-purple-400/30' : 'bg-[#09090F] border border-white/10'
                        }`}
                      >
                        <div className="text-[11px] text-slate-400">
                          {m.senderType} · {formatDateTime(m.createdAt)}
                        </div>
                        <div className="text-slate-100 mt-0.5 whitespace-pre-wrap">{m.body}</div>
                      </div>
                    ))}
                  </div>

                  {quickReplies.length > 0 && canSupport && (
                    <div className="flex flex-wrap gap-1.5">
                      <span className="text-slate-400 py-1">Quick Replies:</span>
                      {quickReplies.map((qr) => (
                        <button
                          key={qr.id}
                          type="button"
                          onClick={() => setTicketReply((prev) => (prev ? `${prev}\n${qr.bodyEn}` : qr.bodyEn))}
                          className="px-2.5 py-1 rounded-lg bg-[#09090F] border border-white/10 text-purple-200 hover:border-purple-400/50"
                        >
                          {qr.title}
                        </button>
                      ))}
                    </div>
                  )}

                  {canSupport && activeTicket.status !== 'closed' && (
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={ticketReply}
                        onChange={(e) => setTicketReply(e.target.value)}
                        placeholder="Reply to customer..."
                        className="flex-1 min-h-[40px] px-3 rounded-xl bg-[#09090F] border border-white/10 text-white"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          runAction(async () => {
                            await sendTicketMessage({
                              ticketId: activeTicket.id,
                              ticketOwnerUid: activeTicket.uid,
                              senderUid: adminUid,
                              senderType: 'admin',
                              body: ticketReply,
                              newStatus: 'waiting_user',
                            });
                            setTicketReply('');
                            setTicketMsgs(await fetchTicketMessages(activeTicket.id, activeTicket.uid, true));
                          }, 'Reply sent')
                        }
                        className="px-4 py-2 rounded-xl bg-gradient-to-r from-violet-600 to-pink-500 text-white font-semibold"
                      >
                        Reply
                      </button>
                    </div>
                  )}
                </div>
              ) : (
                <div className="divide-y divide-white/10">
                  {tickets.map((tk) => (
                    <button
                      key={tk.id}
                      type="button"
                      onClick={async () => {
                        setActiveTicket(tk);
                        setTicketMsgs(await fetchTicketMessages(tk.id, tk.uid, true));
                      }}
                      className="w-full py-3 text-left flex flex-wrap justify-between gap-2 hover:bg-white/[0.02] px-2 rounded-lg"
                    >
                      <div>
                        <span className="text-white font-medium">
                          {tk.ticketNumber} · {tk.subject}
                        </span>
                        <div className="text-[11px] text-slate-400">
                          {userByUid.get(tk.uid)?.email || tk.uid} · Assignee: {adminByUid.get(tk.assignedAdminUid || '')?.email || 'Unassigned'}
                        </div>
                      </div>
                      <span className="text-pink-400 font-medium">{tk.status}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {supportSubTab === 'quick_replies' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  runAction(async () => {
                    await adminSaveQuickReply({
                      reply: {
                        id: makeId('qr'),
                        title: qrTitle.trim(),
                        bodyEn: qrBodyEn.trim(),
                        bodyAm: qrBodyAm.trim() || qrBodyEn.trim(),
                      },
                    });
                    setQrTitle('');
                    setQrBodyEn('');
                    setQrBodyAm('');
                  }, 'Quick reply saved');
                }}
                className="bg-[#11111B] border border-white/10 rounded-2xl p-5 space-y-3"
              >
                <h4 className="font-semibold text-white">Add Support Quick Reply</h4>
                <input
                  required
                  placeholder="Short Label (e.g. Deposit Checking)"
                  value={qrTitle}
                  onChange={(e) => setQrTitle(e.target.value)}
                  className="w-full min-h-[40px] px-3 rounded-xl bg-[#09090F] border border-white/10 text-white"
                />
                <textarea
                  required
                  rows={2}
                  placeholder="Reply Text (English)"
                  value={qrBodyEn}
                  onChange={(e) => setQrBodyEn(e.target.value)}
                  className="w-full p-3 rounded-xl bg-[#09090F] border border-white/10 text-white"
                />
                <textarea
                  rows={2}
                  placeholder="Reply Text (Amharic)"
                  value={qrBodyAm}
                  onChange={(e) => setQrBodyAm(e.target.value)}
                  className="w-full p-3 rounded-xl bg-[#09090F] border border-white/10 text-white"
                />
                <button type="submit" className="px-4 py-2 rounded-xl bg-gradient-to-r from-violet-600 to-pink-500 text-white font-semibold">
                  Save Quick Reply
                </button>
              </form>

              <div className="bg-[#11111B] border border-white/10 rounded-2xl p-5 divide-y divide-white/10">
                {quickReplies.map((qr) => (
                  <div key={qr.id} className="py-3 flex justify-between items-start gap-2">
                    <div>
                      <div className="text-white font-medium">{qr.title}</div>
                      <div className="text-slate-400">{qr.bodyEn}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => runAction(() => adminDeleteQuickReply(qr.id), 'Quick reply deleted')}
                      className="p-1.5 rounded-lg bg-red-500/15 text-red-300"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {supportSubTab === 'reports' && (
            <div className="bg-[#11111B] border border-white/10 rounded-2xl p-5 space-y-3">
              <h3 className="text-sm font-semibold text-white">User Problem Reports ({reports.length})</h3>
              {reports.length === 0 ? (
                <p className="text-slate-400">No reports filed.</p>
              ) : (
                <div className="divide-y divide-white/10">
                  {reports.map((rep) => (
                    <div key={rep.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <div className="text-white font-medium">
                          {rep.targetType} ({rep.targetId || 'general'}) · <span className="text-pink-400">{rep.status}</span>
                        </div>
                        <p className="text-slate-300 mt-0.5">{rep.reason}</p>
                        <div className="text-[11px] text-slate-500">{formatDateTime(rep.createdAt)}</div>
                      </div>
                      {canSupport && rep.status !== 'resolved' && (
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              runAction(
                                () => adminUpdateReportStatus({ reportId: rep.id, status: 'reviewed', adminUid, adminRole }),
                                'Marked reviewed',
                              )
                            }
                            className="px-3 py-1.5 rounded-lg bg-white/5 border border-white/10 text-white"
                          >
                            Mark Reviewed
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              runAction(
                                () => adminUpdateReportStatus({ reportId: rep.id, status: 'resolved', adminUid, adminRole }),
                                'Marked resolved',
                              )
                            }
                            className="px-3 py-1.5 rounded-lg bg-emerald-500 text-slate-950 font-semibold flex items-center gap-1"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>Resolve</span>
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
