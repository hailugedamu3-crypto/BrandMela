import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  CheckCircle2,
  Clock,
  CreditCard,
  Gift,
  LifeBuoy,
  ShoppingBag,
  TrendingUp,
  UserX,
  Users,
  Wallet as WalletIcon,
} from 'lucide-react';
import type {
  DepositItem,
  OrderItem,
  ReferralRewardItem,
  TicketItem,
  UserProfile,
  UserReport,
  Wallet,
} from '../../types/boostora.ts';
import { formatEtb } from '../../utils/format.ts';

interface AdminDashboardViewProps {
  users: UserProfile[];
  wallets: Wallet[];
  orders: OrderItem[];
  deposits: DepositItem[];
  tickets: TicketItem[];
  reports: UserReport[];
  rewards: ReferralRewardItem[];
  dateRangeDays: number;
  onChangeDateRangeDays: (days: number) => void;
  onJumpToTab: (tab: 'payments' | 'orders' | 'support' | 'users' | 'referrals') => void;
}

export const AdminDashboardView: React.FC<AdminDashboardViewProps> = ({
  users,
  wallets,
  orders,
  deposits,
  tickets,
  reports,
  rewards,
  dateRangeDays,
  onChangeDateRangeDays,
  onJumpToTab,
}) => {
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');

  const { startMs, endMs } = useMemo(() => {
    if (customFrom || customTo) {
      const s = customFrom ? new Date(`${customFrom}T00:00:00`).getTime() : 0;
      const e = customTo ? new Date(`${customTo}T23:59:59`).getTime() : Date.now() + 86_400_000;
      return { startMs: Number.isNaN(s) ? 0 : s, endMs: Number.isNaN(e) ? Date.now() : e };
    }
    return {
      startMs: dateRangeDays >= 3650 ? 0 : Date.now() - dateRangeDays * 86_400_000,
      endMs: Date.now() + 86_400_000,
    };
  }, [customFrom, customTo, dateRangeDays]);

  const inRange = (ms?: number) => {
    const val = ms ?? 0;
    return val >= startMs && val <= endMs;
  };

  const recentUsers = useMemo(() => users.filter((u) => inRange(u.createdAt?.toMillis?.())), [users, startMs, endMs]);
  const recentOrders = useMemo(() => orders.filter((o) => inRange(o.createdAt?.toMillis?.())), [orders, startMs, endMs]);
  const recentDeposits = useMemo(() => deposits.filter((d) => inRange(d.createdAt?.toMillis?.())), [deposits, startMs, endMs]);

  const approvedDepositsCents = recentDeposits
    .filter((d) => d.status === 'approved')
    .reduce((acc, d) => acc + d.amountCents, 0);
  const revenueCents = recentOrders
    .filter((o) => o.status === 'completed')
    .reduce((acc, o) => acc + (o.totalCents - o.refundedCents), 0);
  const refundsCents = recentOrders.reduce((acc, o) => acc + o.refundedCents, 0);
  const discountsCents = recentOrders.reduce((acc, o) => acc + (o.discountCents ?? 0), 0);
  const walletLiabilityCents = wallets.reduce((acc, w) => acc + w.balanceCents, 0);

  const pendingDepositsCount = deposits.filter((d) => d.status === 'pending').length;
  const requestedOrdersCount = orders.filter((o) => o.status === 'requested').length;
  const openTicketsCount = tickets.filter((t) => t.status !== 'closed').length;
  const deletionRequestsCount = users.filter((u) => u.status === 'deletion_requested').length;
  const openReportsCount = reports.filter((r) => r.status === 'open').length;
  const pendingRewardsCount = rewards.filter((r) => r.status === 'pending').length;

  // Build up to 14 daily buckets for SVG chart from real timestamps
  const dailySeries = useMemo(() => {
    const buckets = new Map<string, { label: string; orders: number; salesCents: number; depositCents: number }>();
    const daysToShow = Math.min(14, Math.max(7, dateRangeDays > 30 ? 14 : dateRangeDays));
    const anchorEnd = customTo ? new Date(`${customTo}T23:59:59`).getTime() : Date.now();
    for (let i = daysToShow - 1; i >= 0; i--) {
      const d = new Date(anchorEnd - i * 86_400_000);
      const key = d.toISOString().slice(0, 10);
      buckets.set(key, {
        label: key.slice(5),
        orders: 0,
        salesCents: 0,
        depositCents: 0,
      });
    }
    recentOrders.forEach((o) => {
      const ms = o.createdAt?.toMillis?.();
      if (!ms) return;
      const key = new Date(ms).toISOString().slice(0, 10);
      const b = buckets.get(key);
      if (b) {
        b.orders += 1;
        if (o.status !== 'rejected' && o.status !== 'cancelled') {
          b.salesCents += Math.max(0, o.totalCents - o.refundedCents);
        }
      }
    });
    recentDeposits.forEach((dep) => {
      if (dep.status !== 'approved') return;
      const ms = dep.createdAt?.toMillis?.();
      if (!ms) return;
      const key = new Date(ms).toISOString().slice(0, 10);
      const b = buckets.get(key);
      if (b) {
        b.depositCents += dep.amountCents;
      }
    });
    return Array.from(buckets.values());
  }, [recentOrders, recentDeposits, dateRangeDays, customTo]);

  const maxChartCents = Math.max(
    10000,
    ...dailySeries.map((d) => Math.max(d.salesCents, d.depositCents)),
  );

  const telebirrApproved = recentDeposits.filter((d) => d.status === 'approved' && d.method === 'telebirr');
  const cbeApproved = recentDeposits.filter((d) => d.status === 'approved' && d.method === 'cbe');
  const telebirrCents = telebirrApproved.reduce((a, d) => a + d.amountCents, 0);
  const cbeCents = cbeApproved.reduce((a, d) => a + d.amountCents, 0);
  const totalMethodCents = Math.max(1, telebirrCents + cbeCents);

  return (
    <div className="space-y-6">
      {/* Date Filter Bar */}
      <div className="bg-[#11111B] border border-white/10 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            [7, '7 Days'],
            [30, '30 Days'],
            [90, '90 Days'],
            [3650, 'All Time'],
          ].map(([days, label]) => (
            <button
              key={days}
              type="button"
              onClick={() => {
                setCustomFrom('');
                setCustomTo('');
                onChangeDateRangeDays(Number(days));
              }}
              className={`px-3 min-h-[36px] rounded-xl text-xs font-medium border transition-colors ${
                !customFrom && !customTo && dateRangeDays === days
                  ? 'bg-gradient-to-r from-violet-600 to-pink-500 text-white border-transparent font-semibold'
                  : 'bg-[#09090F] text-slate-300 border-white/10 hover:border-purple-400/40'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="text-slate-400">Custom:</span>
          <input
            type="date"
            value={customFrom}
            onChange={(e) => setCustomFrom(e.target.value)}
            className="min-h-[36px] px-2.5 rounded-xl bg-[#09090F] border border-white/10 text-white"
          />
          <span className="text-slate-500">to</span>
          <input
            type="date"
            value={customTo}
            onChange={(e) => setCustomTo(e.target.value)}
            className="min-h-[36px] px-2.5 rounded-xl bg-[#09090F] border border-white/10 text-white"
          />
        </div>
      </div>

      {/* KPI Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-[#11111B] border border-white/10 rounded-2xl p-4 space-y-1">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Users (Total / Period)</span>
            <Users className="w-4 h-4 text-purple-400" />
          </div>
          <div className="text-xl font-semibold text-white tabular-nums">
            {users.length} <span className="text-xs text-pink-400">+{recentUsers.length}</span>
          </div>
        </div>

        <div className="bg-[#11111B] border border-white/10 rounded-2xl p-4 space-y-1">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Approved Deposits</span>
            <CreditCard className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="text-xl font-semibold text-emerald-400 tabular-nums">{formatEtb(approvedDepositsCents)}</div>
        </div>

        <div className="bg-[#11111B] border border-white/10 rounded-2xl p-4 space-y-1">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Completed Sales Revenue</span>
            <TrendingUp className="w-4 h-4 text-pink-400" />
          </div>
          <div className="text-xl font-semibold text-white tabular-nums">{formatEtb(revenueCents)}</div>
        </div>

        <div className="bg-[#11111B] border border-white/10 rounded-2xl p-4 space-y-1">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Total Wallet Liability</span>
            <WalletIcon className="w-4 h-4 text-amber-300" />
          </div>
          <div className="text-xl font-semibold text-amber-300 tabular-nums">{formatEtb(walletLiabilityCents)}</div>
        </div>

        <div className="bg-[#11111B] border border-white/10 rounded-2xl p-4 space-y-1">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Orders in Window</span>
            <ShoppingBag className="w-4 h-4 text-purple-400" />
          </div>
          <div className="text-xl font-semibold text-white tabular-nums">{recentOrders.length}</div>
        </div>

        <div className="bg-[#11111B] border border-white/10 rounded-2xl p-4 space-y-1">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Refunds Issued</span>
            <AlertTriangle className="w-4 h-4 text-red-400" />
          </div>
          <div className="text-xl font-semibold text-red-300 tabular-nums">{formatEtb(refundsCents)}</div>
        </div>

        <div className="bg-[#11111B] border border-white/10 rounded-2xl p-4 space-y-1">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Coupon Discounts</span>
            <CheckCircle2 className="w-4 h-4 text-pink-400" />
          </div>
          <div className="text-xl font-semibold text-pink-300 tabular-nums">{formatEtb(discountsCents)}</div>
        </div>

        <div className="bg-[#11111B] border border-white/10 rounded-2xl p-4 space-y-1">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Open Support Tickets</span>
            <LifeBuoy className="w-4 h-4 text-purple-400" />
          </div>
          <div className="text-xl font-semibold text-white tabular-nums">{openTicketsCount}</div>
        </div>
      </div>

      {/* Pending Action Queue Cards */}
      <div className="bg-[#11111B] border border-white/10 rounded-2xl p-5 space-y-3">
        <div className="flex items-center gap-2 text-sm font-semibold text-white">
          <Clock className="w-4 h-4 text-pink-400" />
          <span>Pending Action Queue</span>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 text-xs">
          {[
            { label: 'Pending Deposits', count: pendingDepositsCount, tab: 'payments' as const, accent: 'text-amber-300' },
            { label: 'New Orders', count: requestedOrdersCount, tab: 'orders' as const, accent: 'text-purple-300' },
            { label: 'Open Tickets', count: openTicketsCount, tab: 'support' as const, accent: 'text-pink-300' },
            { label: 'Problem Reports', count: openReportsCount, tab: 'support' as const, accent: 'text-red-300' },
            { label: 'Deletion Requests', count: deletionRequestsCount, tab: 'users' as const, accent: 'text-red-300' },
            { label: 'Referral Rewards', count: pendingRewardsCount, tab: 'referrals' as const, accent: 'text-emerald-300' },
          ].map((item) => (
            <button
              key={item.label}
              type="button"
              onClick={() => onJumpToTab(item.tab)}
              className="p-3 rounded-xl bg-[#09090F] border border-white/10 hover:border-purple-400/50 text-left transition-colors flex flex-col justify-between gap-2"
            >
              <span className="text-slate-400">{item.label}</span>
              <div className="flex items-center justify-between">
                <span className={`text-lg font-semibold tabular-nums ${item.accent}`}>{item.count}</span>
                <ArrowRight className="w-3.5 h-3.5 text-slate-500" />
              </div>
            </button>
          ))}
        </div>
      </div>

      {/* SVG Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Daily Revenue vs Deposits SVG Chart */}
        <div className="lg:col-span-8 bg-[#11111B] border border-white/10 rounded-2xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-white">
              <BarChart3 className="w-4 h-4 text-purple-400" />
              <span>Daily Orders Revenue vs Approved Deposits (Last {dailySeries.length} Days)</span>
            </div>
            <div className="flex items-center gap-4 text-[11px] text-slate-400">
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-gradient-to-r from-violet-500 to-pink-500 inline-block" />
                Orders
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-emerald-400 inline-block" />
                Deposits
              </span>
            </div>
          </div>

          <div className="overflow-x-auto">
            <svg viewBox={`0 0 ${Math.max(420, dailySeries.length * 44)} 180`} className="w-full min-w-[420px] h-44">
              <defs>
                <linearGradient id="boostoraBarGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#EC4899" />
                  <stop offset="100%" stopColor="#7C3AED" />
                </linearGradient>
              </defs>
              {[0, 0.25, 0.5, 0.75, 1].map((pct) => {
                const y = 140 - pct * 120;
                return (
                  <line
                    key={pct}
                    x1={0}
                    y1={y}
                    x2={Math.max(420, dailySeries.length * 44)}
                    y2={y}
                    stroke="rgba(255,255,255,0.06)"
                    strokeWidth={1}
                  />
                );
              })}
              {dailySeries.map((item, idx) => {
                const groupX = idx * 44 + 12;
                const salesH = Math.max(2, Math.round((item.salesCents / maxChartCents) * 120));
                const depH = Math.max(2, Math.round((item.depositCents / maxChartCents) * 120));
                return (
                  <g key={item.label}>
                    <rect
                      x={groupX}
                      y={140 - salesH}
                      width={12}
                      height={salesH}
                      rx={3}
                      fill="url(#boostoraBarGrad)"
                    >
                      <title>{`${item.label} Orders (${item.orders}): ${formatEtb(item.salesCents)}`}</title>
                    </rect>
                    <rect
                      x={groupX + 15}
                      y={140 - depH}
                      width={12}
                      height={depH}
                      rx={3}
                      fill="#34D399"
                    >
                      <title>{`${item.label} Deposits: ${formatEtb(item.depositCents)}`}</title>
                    </rect>
                    <text
                      x={groupX + 13}
                      y={162}
                      textAnchor="middle"
                      fill="#94A3B8"
                      fontSize="10"
                      fontFamily="JetBrains Mono, monospace"
                    >
                      {item.label}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>
        </div>

        {/* Telebirr vs CBE Breakdown + Order Status Distribution */}
        <div className="lg:col-span-4 bg-[#11111B] border border-white/10 rounded-2xl p-5 space-y-4 text-xs">
          <div className="flex items-center gap-2 text-sm font-semibold text-white">
            <Gift className="w-4 h-4 text-pink-400" />
            <span>Payment Methods (Approved)</span>
          </div>

          <div className="space-y-3">
            <div>
              <div className="flex justify-between mb-1">
                <span className="text-slate-300">Telebirr ({telebirrApproved.length})</span>
                <span className="text-white font-semibold tabular-nums">{formatEtb(telebirrCents)}</span>
              </div>
              <div className="h-2.5 rounded-full bg-[#09090F] overflow-hidden border border-white/10">
                <div
                  className="h-full bg-gradient-to-r from-violet-600 to-pink-500"
                  style={{ width: `${Math.round((telebirrCents / totalMethodCents) * 100)}%` }}
                />
              </div>
            </div>

            <div>
              <div className="flex justify-between mb-1">
                <span className="text-slate-300">CBE ({cbeApproved.length})</span>
                <span className="text-white font-semibold tabular-nums">{formatEtb(cbeCents)}</span>
              </div>
              <div className="h-2.5 rounded-full bg-[#09090F] overflow-hidden border border-white/10">
                <div
                  className="h-full bg-emerald-400"
                  style={{ width: `${Math.round((cbeCents / totalMethodCents) * 100)}%` }}
                />
              </div>
            </div>
          </div>

          <div className="pt-3 border-t border-white/10 space-y-2">
            <div className="text-slate-400 font-medium">Order Status Counts (Window)</div>
            <div className="grid grid-cols-2 gap-2">
              {(['requested', 'accepted', 'in_progress', 'completed', 'rejected', 'cancelled', 'refunded'] as const).map(
                (st) => (
                  <div key={st} className="bg-[#09090F] border border-white/10 rounded-lg px-2.5 py-2 flex justify-between">
                    <span className="text-slate-400">{st}</span>
                    <span className="text-white font-semibold tabular-nums">
                      {recentOrders.filter((o) => o.status === st).length}
                    </span>
                  </div>
                ),
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
