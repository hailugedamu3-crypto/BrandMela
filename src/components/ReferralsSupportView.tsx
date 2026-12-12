import React, { useState } from 'react';
import { Bell, Check, Copy, ExternalLink, Gift, LifeBuoy, MessageSquare, Send } from 'lucide-react';
import { getCopy } from '../i18n/translations.ts';
import { DEFAULT_LEGAL_CONTENT } from '../services/catalogSeed.ts';
import {
  createSupportTicket,
  fetchTicketMessages,
  markNotificationsRead,
  sendTicketMessage,
  updateTicketStatus,
} from '../services/firestoreService.ts';
import type {
  AppNotification,
  Language,
  LegalPageKey,
  LegalSettings,
  ReferralItem,
  ReferralRewardItem,
  ReferralSettings,
  TicketCategory,
  TicketItem,
  TicketMessageItem,
  UserProfile,
} from '../types/boostora.ts';
import { formatDateTime, formatEtb } from '../utils/format.ts';

interface ReferralsSupportViewProps {
  lang: Language;
  user: UserProfile;
  notifications: AppNotification[];
  referrals: ReferralItem[];
  rewards: ReferralRewardItem[];
  referralSettings: ReferralSettings | null;
  tickets: TicketItem[];
  legalSettings: LegalSettings | null;
  onRefresh: () => Promise<void>;
  onOpenLegalCenter?: (page?: LegalPageKey) => void;
}

export const ReferralsSupportView: React.FC<ReferralsSupportViewProps> = ({
  lang,
  user,
  notifications,
  referrals,
  rewards,
  referralSettings,
  tickets,
  legalSettings,
  onRefresh,
  onOpenLegalCenter,
}) => {
  const t = getCopy(lang);
  const [subTab, setSubTab] = useState<'tickets' | 'notifications' | 'referrals' | 'legal'>('tickets');
  const [copied, setCopied] = useState(false);

  // Ticket creation
  const [category, setCategory] = useState<TicketCategory>('order');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [creating, setCreating] = useState(false);

  // Active ticket thread
  const [activeTicket, setActiveTicket] = useState<TicketItem | null>(null);
  const [messages, setMessages] = useState<TicketMessageItem[]>([]);
  const [replyText, setReplyText] = useState('');

  const referralUrl = `${window.location.origin}/?ref=${user.referralCode}`;
  const approvedRewardCents = rewards
    .filter((r) => r.status === 'approved')
    .reduce((acc, r) => acc + r.rewardCents, 0);

  const handleCopy = async () => {
    await navigator.clipboard.writeText(referralUrl).catch(() => undefined);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleCreateTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (subject.trim().length < 3 || body.trim().length < 2) return;
    setCreating(true);
    try {
      await createSupportTicket({ uid: user.uid, category, subject, body });
      setSubject('');
      setBody('');
      await onRefresh();
    } finally {
      setCreating(false);
    }
  };

  const openThread = async (ticket: TicketItem) => {
    setActiveTicket(ticket);
    const msgs = await fetchTicketMessages(ticket.id, user.uid, false);
    setMessages(msgs);
  };

  const handleReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTicket || !replyText.trim()) return;
    await sendTicketMessage({
      ticketId: activeTicket.id,
      ticketOwnerUid: user.uid,
      senderUid: user.uid,
      senderType: 'user',
      body: replyText,
    });
    setReplyText('');
    const msgs = await fetchTicketMessages(activeTicket.id, user.uid, false);
    setMessages(msgs);
    await onRefresh();
  };

  const handleMarkAllRead = async () => {
    const unreadIds = notifications.filter((n) => !n.isRead).map((n) => n.id);
    if (unreadIds.length === 0) return;
    await markNotificationsRead(user.uid, unreadIds);
    await onRefresh();
  };

  const legal = legalSettings ?? {
    id: 'legal' as const,
    ...DEFAULT_LEGAL_CONTENT,
  };

  const quickLegalLinks: LegalPageKey[] = [
    'about',
    'terms',
    'privacy',
    'refund',
    'payment',
    'disclaimer',
    'legalInfo',
    'faq',
    'contact',
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <h2 className="text-2xl font-semibold text-white tracking-tight">{t.support.title}</h2>
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          {(
            [
              ['tickets', t.support.ticketsTab, LifeBuoy],
              ['notifications', t.support.notificationsTab, Bell],
              ['referrals', t.support.referralsTab, Gift],
              ['legal', t.support.legalTab, MessageSquare],
            ] as const
          ).map(([key, label, Icon]) => (
            <button
              key={key}
              type="button"
              onClick={() => setSubTab(key)}
              className={`px-3.5 min-h-[40px] rounded-xl text-xs font-medium whitespace-nowrap shrink-0 border flex items-center gap-1.5 transition-all ${
                subTab === key
                  ? 'bg-gradient-to-r from-violet-600 to-pink-500 text-white border-transparent font-semibold shadow-md shadow-purple-500/20'
                  : 'bg-[#11111B] text-slate-300 border-white/10 hover:border-purple-400/40'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{label}</span>
            </button>
          ))}
        </div>
      </div>

      {subTab === 'tickets' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form onSubmit={handleCreateTicket} className="lg:col-span-5 bg-[#11111B] border border-white/10 rounded-2xl p-5 space-y-3.5">
            <h3 className="text-base font-semibold text-white">{t.support.newTicket}</h3>
            <div>
              <label className="block text-xs text-slate-300 mb-1">{t.support.category}</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as TicketCategory)}
                className="w-full min-h-[44px] px-3 rounded-xl bg-[#09090F] border border-white/10 text-sm text-white focus:outline-none focus:border-purple-500"
              >
                <option value="order">Order</option>
                <option value="payment">Payment / Deposit</option>
                <option value="account">Account / Suspension</option>
                <option value="bug">Technical Bug</option>
                <option value="abuse_report">Report a Problem</option>
                <option value="other">Other</option>
              </select>
            </div>
            <div>
              <label className="block text-xs text-slate-300 mb-1">{t.support.subject}</label>
              <input
                type="text"
                required
                minLength={3}
                maxLength={160}
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-xl bg-[#09090F] border border-white/10 text-sm text-white focus:outline-none focus:border-purple-500"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-300 mb-1">{t.support.message}</label>
              <textarea
                required
                minLength={2}
                maxLength={2000}
                rows={4}
                value={body}
                onChange={(e) => setBody(e.target.value)}
                className="w-full p-3 rounded-xl bg-[#09090F] border border-white/10 text-sm text-white focus:outline-none focus:border-purple-500"
              />
            </div>
            <button
              type="submit"
              disabled={creating}
              className="w-full min-h-[44px] rounded-xl bg-gradient-to-r from-violet-600 to-pink-500 text-white font-semibold text-sm hover:opacity-95 transition-opacity"
            >
              {creating ? t.common.loading : t.support.createTicket}
            </button>
          </form>

          <div className="lg:col-span-7 bg-[#11111B] border border-white/10 rounded-2xl p-5 space-y-4">
            {activeTicket ? (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-white/10">
                  <div>
                    <div className="text-xs text-slate-400 font-mono-num">
                      {activeTicket.ticketNumber} · {activeTicket.status}
                    </div>
                    <h4 className="text-base font-semibold text-white">{activeTicket.subject}</h4>
                  </div>
                  <div className="flex gap-2">
                    {activeTicket.status !== 'closed' && (
                      <button
                        type="button"
                        onClick={async () => {
                          await updateTicketStatus(activeTicket.id, 'closed');
                          setActiveTicket(null);
                          await onRefresh();
                        }}
                        className="px-3 py-1.5 rounded-lg border border-white/15 text-xs text-slate-300 hover:text-white"
                      >
                        {t.support.closeTicket}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setActiveTicket(null)}
                      className="px-3 py-1.5 rounded-lg bg-white/5 text-xs text-white"
                    >
                      {t.common.close}
                    </button>
                  </div>
                </div>

                <div className="space-y-2.5 max-h-72 overflow-y-auto pr-1">
                  {messages.map((m) => (
                    <div
                      key={m.id}
                      className={`p-3 rounded-xl text-xs space-y-1 ${
                        m.senderType === 'admin'
                          ? 'bg-purple-500/15 border border-purple-400/30'
                          : 'bg-[#09090F] border border-white/10'
                      }`}
                    >
                      <div className="flex justify-between text-[11px] text-slate-400">
                        <span>{m.senderType === 'admin' ? 'Support Team' : user.name}</span>
                        <span>{formatDateTime(m.createdAt)}</span>
                      </div>
                      <p className="text-slate-100 whitespace-pre-wrap">{m.body}</p>
                    </div>
                  ))}
                </div>

                {activeTicket.status !== 'closed' && (
                  <form onSubmit={handleReply} className="flex gap-2">
                    <input
                      type="text"
                      required
                      value={replyText}
                      onChange={(e) => setReplyText(e.target.value)}
                      placeholder={t.support.replyPlaceholder}
                      className="flex-1 min-h-[44px] px-3 rounded-xl bg-[#09090F] border border-white/10 text-sm text-white focus:outline-none focus:border-purple-500"
                    />
                    <button
                      type="submit"
                      className="px-4 min-h-[44px] rounded-xl bg-gradient-to-r from-violet-600 to-pink-500 text-white font-semibold text-xs flex items-center gap-1.5 shrink-0"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>{t.support.sendReply}</span>
                    </button>
                  </form>
                )}
              </div>
            ) : tickets.length === 0 ? (
              <p className="text-xs text-slate-400 py-6 text-center">{t.support.noTickets}</p>
            ) : (
              <div className="divide-y divide-white/10">
                {tickets.map((tk) => (
                  <button
                    key={tk.id}
                    type="button"
                    onClick={() => openThread(tk)}
                    className="w-full py-3.5 text-left flex items-center justify-between gap-3 hover:bg-white/[0.03] px-2 rounded-xl transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="text-xs text-slate-400 font-mono-num">
                        {tk.ticketNumber} · {tk.category} · {tk.status}
                      </div>
                      <div className="text-sm font-medium text-white mt-0.5 truncate">{tk.subject}</div>
                    </div>
                    <span className="text-xs text-pink-400 shrink-0">{formatDateTime(tk.updatedAt)}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {subTab === 'notifications' && (
        <div className="bg-[#11111B] border border-white/10 rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-base font-semibold text-white">{t.support.notificationsTab}</h3>
            <button
              type="button"
              onClick={handleMarkAllRead}
              className="px-3 py-1.5 min-h-[36px] rounded-xl bg-white/5 border border-white/10 text-xs text-pink-400 hover:border-purple-400/40"
            >
              {t.support.markAllRead}
            </button>
          </div>

          {notifications.length === 0 ? (
            <p className="text-xs text-slate-400 py-6 text-center">{t.support.noNotifications}</p>
          ) : (
            <div className="divide-y divide-white/10">
              {notifications.map((n) => (
                <div key={n.id} className="py-3 flex items-start justify-between gap-3">
                  <div className="space-y-0.5 min-w-0">
                    <div className={`text-sm font-medium ${n.isRead ? 'text-slate-300' : 'text-white'}`}>
                      {lang === 'am' ? n.titleAm : n.titleEn}
                    </div>
                    <p className="text-xs text-slate-400">{lang === 'am' ? n.bodyAm : n.bodyEn}</p>
                  </div>
                  <div className="text-[11px] text-slate-500 whitespace-nowrap shrink-0">{formatDateTime(n.createdAt)}</div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {subTab === 'referrals' && (
        <div className="bg-[#11111B] border border-white/10 rounded-2xl p-5 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-white/10">
            <div>
              <div className="text-xs text-slate-400">{t.support.yourCode}</div>
              <div className="text-2xl font-semibold text-transparent bg-clip-text bg-gradient-to-r from-violet-400 to-pink-400 font-mono-num mt-0.5">
                {user.referralCode}
              </div>
              <p className="text-xs text-slate-400 mt-1">{t.support.referralRules}</p>
            </div>
            <button
              type="button"
              onClick={handleCopy}
              className="px-4 py-2.5 min-h-[44px] rounded-xl bg-gradient-to-r from-violet-600 to-pink-500 text-white font-semibold text-xs flex items-center gap-2 shrink-0"
            >
              {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
              <span>{copied ? t.support.copied : t.support.copyLink}</span>
            </button>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="bg-[#09090F] border border-white/10 rounded-xl p-4">
              <div className="text-xs text-slate-400">{t.support.referredUsers}</div>
              <div className="text-xl font-semibold text-white tabular-nums mt-1">{referrals.length}</div>
            </div>
            <div className="bg-[#09090F] border border-white/10 rounded-xl p-4">
              <div className="text-xs text-slate-400">{t.support.rewardsEarned}</div>
              <div className="text-xl font-semibold text-pink-400 tabular-nums mt-1">{formatEtb(approvedRewardCents)}</div>
            </div>
          </div>

          {referralSettings && (
            <div className="text-xs text-slate-400">
              Reward per qualified referral: <span className="text-white tabular-nums">{formatEtb(referralSettings.rewardCents)}</span> ·
              Min qualifying order: <span className="text-white tabular-nums">{formatEtb(referralSettings.qualifyingMinOrderCents)}</span>
            </div>
          )}

          {referrals.length > 0 && (
            <div className="divide-y divide-white/10">
              {referrals.map((r) => (
                <div key={r.id} className="py-2.5 flex justify-between text-xs gap-2">
                  <span className="text-slate-200 truncate">{r.referredName || r.referredUid}</span>
                  <span className="text-slate-400 shrink-0">
                    {r.status} · {formatDateTime(r.createdAt)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {subTab === 'legal' && (
        <div className="space-y-5">
          {onOpenLegalCenter && (
            <div className="bg-[#11111B] border border-purple-500/25 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap gap-2">
                {quickLegalLinks.map((pk) => (
                  <button
                    key={pk}
                    type="button"
                    onClick={() => onOpenLegalCenter(pk)}
                    className="px-3 py-1.5 rounded-lg bg-[#09090F] border border-white/10 text-xs text-slate-300 hover:text-white hover:border-purple-400/50 transition-colors"
                  >
                    {t.legal.pages[pk]}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => onOpenLegalCenter('faq')}
                className="px-4 py-2 min-h-[38px] rounded-xl bg-gradient-to-r from-violet-600 to-pink-500 text-white text-xs font-semibold flex items-center gap-1.5"
              >
                <span>{t.legal.openFullCenter}</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            <section className="bg-[#11111B] border border-white/10 rounded-2xl p-5 space-y-2">
              <h3 className="text-base font-semibold text-white">{t.support.faqTitle}</h3>
              <p className="text-xs text-slate-300 leading-relaxed whitespace-pre-wrap">
                {lang === 'am' ? legal.faqAm : legal.faqEn}
              </p>
            </section>
            <section className="bg-[#11111B] border border-white/10 rounded-2xl p-5 space-y-2">
              <h3 className="text-base font-semibold text-white">{t.support.termsTitle}</h3>
              <p className="text-xs text-slate-300 leading-relaxed whitespace-pre-wrap">
                {lang === 'am' ? legal.termsAm : legal.termsEn}
              </p>
            </section>
            <section className="bg-[#11111B] border border-white/10 rounded-2xl p-5 space-y-2">
              <h3 className="text-base font-semibold text-white">{t.support.privacyTitle}</h3>
              <p className="text-xs text-slate-300 leading-relaxed whitespace-pre-wrap">
                {lang === 'am' ? legal.privacyAm : legal.privacyEn}
              </p>
            </section>
          </div>
        </div>
      )}
    </div>
  );
};
