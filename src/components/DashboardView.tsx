import React from 'react';
import { ArrowUpRight, Bell, Briefcase, Megaphone, PlusCircle, ShieldAlert, Wallet as WalletIcon } from 'lucide-react';
import { getCopy } from '../i18n/translations.ts';
import type {
  AnnouncementItem,
  AppNotification,
  Language,
  LedgerEntry,
  OrderItem,
  PublicSettings,
  UserProfile,
  Wallet,
} from '../types/boostora.ts';
import { formatDateTime, formatEtb } from '../utils/format.ts';

interface DashboardViewProps {
  lang: Language;
  user: UserProfile;
  wallet: Wallet | null;
  orders: OrderItem[];
  ledger: LedgerEntry[];
  announcements: AnnouncementItem[];
  notifications: AppNotification[];
  publicSettings: PublicSettings | null;
  onNavigate: (tab: 'services' | 'orders' | 'wallet' | 'support') => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  lang,
  user,
  wallet,
  orders,
  ledger,
  announcements,
  notifications,
  publicSettings,
  onNavigate,
}) => {
  const t = getCopy(lang);
  const activeOrdersCount = orders.filter((o) => ['requested', 'accepted', 'in_progress'].includes(o.status)).length;
  const completedSpendCents = orders
    .filter((o) => o.status === 'completed')
    .reduce((acc, o) => acc + (o.totalCents - o.refundedCents), 0);
  const unreadCount = notifications.filter((n) => !n.isRead).length;

  return (
    <div className="space-y-6">
      {/* Status Alerts */}
      {user.status === 'suspended' && (
        <div className="p-4 rounded-2xl bg-red-500/10 border border-red-500/30 flex items-start gap-3 text-xs text-red-200">
          <ShieldAlert className="w-5 h-5 text-red-400 shrink-0" />
          <div className="space-y-1">
            <p className="font-medium">{t.dashboard.suspendedBanner}</p>
            <button type="button" onClick={() => onNavigate('support')} className="text-red-300 underline font-semibold">
              {t.dashboard.quickSupport}
            </button>
          </div>
        </div>
      )}

      {publicSettings?.maintenanceMode && (
        <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex items-start gap-3 text-xs text-amber-200">
          <Megaphone className="w-5 h-5 text-amber-400 shrink-0" />
          <p>{lang === 'am' ? publicSettings.maintenanceMessageAm : publicSettings.maintenanceMessageEn}</p>
        </div>
      )}

      {/* Header Greeting & Quick Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <p className="text-xs text-slate-400">{t.dashboard.welcome}</p>
          <h2 className="text-2xl font-semibold text-white tracking-tight">{user.name}</h2>
        </div>

        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            onClick={() => onNavigate('services')}
            className="px-4 py-2.5 min-h-[44px] rounded-xl bg-gradient-to-r from-violet-600 to-pink-500 text-white font-semibold text-xs flex items-center gap-1.5 hover:opacity-95 transition-opacity shadow-md shadow-purple-500/20"
          >
            <Briefcase className="w-4 h-4" />
            <span>{t.dashboard.quickOrder}</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('wallet')}
            className="px-4 py-2.5 min-h-[44px] rounded-xl bg-[#11111B] border border-white/15 text-white font-medium text-xs flex items-center gap-1.5 hover:border-purple-400/50 transition-colors"
          >
            <PlusCircle className="w-4 h-4 text-pink-400" />
            <span>{t.dashboard.quickDeposit}</span>
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-[#11111B] border border-white/10 rounded-2xl p-4 space-y-1">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>{t.dashboard.walletBalance}</span>
            <WalletIcon className="w-4 h-4 text-purple-400" />
          </div>
          <div className="text-xl sm:text-2xl font-semibold text-white tabular-nums">
            {formatEtb(wallet?.balanceCents ?? 0)}
          </div>
        </div>

        <div className="bg-[#11111B] border border-white/10 rounded-2xl p-4 space-y-1">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>{t.dashboard.activeOrders}</span>
            <ArrowUpRight className="w-4 h-4 text-pink-400" />
          </div>
          <div className="text-xl sm:text-2xl font-semibold text-white tabular-nums">{activeOrdersCount}</div>
        </div>

        <div className="bg-[#11111B] border border-white/10 rounded-2xl p-4 space-y-1">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>{t.dashboard.totalSpent}</span>
            <Briefcase className="w-4 h-4 text-slate-400" />
          </div>
          <div className="text-xl sm:text-2xl font-semibold text-white tabular-nums">
            {formatEtb(completedSpendCents)}
          </div>
        </div>

        <button
          type="button"
          onClick={() => onNavigate('support')}
          className="bg-[#11111B] border border-white/10 rounded-2xl p-4 space-y-1 text-left hover:border-purple-400/40 transition-colors"
        >
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>{t.dashboard.unreadAlerts}</span>
            <Bell className="w-4 h-4 text-pink-400" />
          </div>
          <div className="text-xl sm:text-2xl font-semibold text-white tabular-nums">{unreadCount}</div>
        </button>
      </div>

      {/* Recent Transactions & Announcements */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="bg-[#11111B] border border-white/10 rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-semibold text-white">{t.dashboard.recentTransactions}</h3>
            <button type="button" onClick={() => onNavigate('wallet')} className="text-xs text-pink-400 hover:underline">
              {t.nav.wallet}
            </button>
          </div>

          {ledger.length === 0 ? (
            <p className="text-xs text-slate-400 py-4">{t.dashboard.noTransactions}</p>
          ) : (
            <div className="divide-y divide-white/10">
              {ledger.slice(0, 6).map((entry) => (
                <div key={entry.id} className="py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-white truncate">{entry.reason}</div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      {entry.type} · {formatDateTime(entry.createdAt)}
                    </div>
                  </div>
                  <div
                    className={`text-xs font-semibold tabular-nums whitespace-nowrap ${
                      entry.amountCents >= 0 ? 'text-emerald-400' : 'text-slate-200'
                    }`}
                  >
                    {entry.amountCents >= 0 ? `+${formatEtb(entry.amountCents)}` : `-${formatEtb(Math.abs(entry.amountCents))}`}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="bg-[#11111B] border border-white/10 rounded-2xl p-5 space-y-4">
          <h3 className="text-base font-semibold text-white">{t.dashboard.announcements}</h3>
          {announcements.length === 0 ? (
            <p className="text-xs text-slate-400 py-4">{t.dashboard.noAnnouncements}</p>
          ) : (
            <div className="divide-y divide-white/10">
              {announcements.slice(0, 5).map((ann) => (
                <div key={ann.id} className="py-3 space-y-1">
                  <div className="text-sm font-medium text-white">
                    {lang === 'am' ? ann.titleAm : ann.titleEn}
                  </div>
                  <p className="text-xs text-slate-400 leading-relaxed">
                    {lang === 'am' ? ann.bodyAm : ann.bodyEn}
                  </p>
                  <div className="text-[11px] text-slate-500">{formatDateTime(ann.createdAt)}</div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};

