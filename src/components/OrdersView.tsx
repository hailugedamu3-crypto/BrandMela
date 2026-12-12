import React, { useMemo, useState } from 'react';
import { ChevronDown, ChevronUp, ExternalLink, Flag, RotateCcw } from 'lucide-react';
import { getCopy } from '../i18n/translations.ts';
import { cancelOwnOrderTransaction, fetchOrderEvents, submitUserReport } from '../services/firestoreService.ts';
import type { Language, OrderEvent, OrderItem, OrderStatus } from '../types/boostora.ts';
import { formatDateTime, formatEtb, sanitizeExternalUrl } from '../utils/format.ts';

interface OrdersViewProps {
  lang: Language;
  uid: string;
  orders: OrderItem[];
  onRefresh: () => Promise<void>;
}

const STATUS_STYLE: Record<OrderStatus, string> = {
  requested: 'text-amber-300',
  accepted: 'text-sky-300',
  in_progress: 'text-indigo-300',
  completed: 'text-emerald-400',
  rejected: 'text-red-400',
  cancelled: 'text-slate-400',
  refunded: 'text-amber-400',
};

export const OrdersView: React.FC<OrdersViewProps> = ({ lang, uid, orders, onRefresh }) => {
  const t = getCopy(lang);
  const [filter, setFilter] = useState<'all' | OrderStatus>('all');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [eventsMap, setEventsMap] = useState<Record<string, OrderEvent[]>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [reportOrderId, setReportOrderId] = useState<string | null>(null);
  const [reportReason, setReportReason] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);

  const filtered = useMemo(
    () => (filter === 'all' ? orders : orders.filter((o) => o.status === filter)),
    [orders, filter],
  );

  const toggleExpand = async (orderId: string) => {
    if (expandedId === orderId) {
      setExpandedId(null);
      return;
    }
    setExpandedId(orderId);
    if (!eventsMap[orderId]) {
      const evs = await fetchOrderEvents(orderId, uid, false);
      setEventsMap((prev) => ({ ...prev, [orderId]: evs }));
    }
  };

  const handleCancel = async (orderId: string) => {
    setFeedback(null);
    setBusyId(orderId);
    try {
      await cancelOwnOrderTransaction(uid, orderId);
      await onRefresh();
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Cancel failed');
    } finally {
      setBusyId(null);
    }
  };

  const handleReportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reportOrderId || reportReason.trim().length < 5) return;
    await submitUserReport({
      uid,
      targetType: 'order',
      targetId: reportOrderId,
      reason: reportReason.trim(),
    });
    setReportOrderId(null);
    setReportReason('');
    setFeedback(lang === 'am' ? 'ሪፖርትዎ ተልኳል።' : 'Problem report submitted.');
  };

  const statuses: OrderStatus[] = ['requested', 'accepted', 'in_progress', 'completed', 'rejected', 'cancelled', 'refunded'];

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <h2 className="text-2xl font-semibold text-white tracking-tight">{t.orders.title}</h2>
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          <button
            type="button"
            onClick={() => setFilter('all')}
            className={`px-3 min-h-[38px] rounded-xl text-xs whitespace-nowrap shrink-0 border ${
              filter === 'all' ? 'bg-gradient-to-r from-violet-600 to-pink-500 text-white border-transparent font-semibold' : 'bg-[#11111B] text-slate-300 border-white/10'
            }`}
          >
            {t.orders.all}
          </button>
          {statuses.map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setFilter(st)}
              className={`px-3 min-h-[38px] rounded-xl text-xs whitespace-nowrap shrink-0 border ${
                filter === st ? 'bg-gradient-to-r from-violet-600 to-pink-500 text-white border-transparent font-semibold' : 'bg-[#11111B] text-slate-300 border-white/10'
              }`}
            >
              {t.orders.statuses[st]}
            </button>
          ))}
        </div>
      </div>

      {feedback && (
        <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-300">
          {feedback}
        </div>
      )}

      {filtered.length === 0 ? (
        <div className="bg-[#11111B] border border-white/10 rounded-2xl p-8 text-center text-sm text-slate-400">
          {t.orders.noOrders}
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((ord) => {
            const isOpen = expandedId === ord.id;
            const timeline = eventsMap[ord.id] || [];
            return (
              <div key={ord.id} className="bg-[#11111B] border border-white/10 rounded-2xl p-4 sm:p-5 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                      <span className="font-mono-num text-white">{ord.orderNumber}</span>
                      <span>·</span>
                      <span className={`font-semibold ${STATUS_STYLE[ord.status]}`}>{t.orders.statuses[ord.status]}</span>
                      <span>·</span>
                      <span>{formatDateTime(ord.createdAt)}</span>
                    </div>
                    <h3 className="text-base font-semibold text-white">
                      {lang === 'am' ? ord.serviceNameAm : ord.serviceNameEn}
                    </h3>
                    <div className="text-xs text-slate-400">
                      {ord.targetUrlOrHandle} · {ord.quantity}x ·{' '}
                      <span className="text-slate-200 tabular-nums">{formatEtb(ord.totalCents)}</span>
                      {ord.couponCode && ord.discountCents ? (
                        <span className="text-purple-300 tabular-nums"> ({ord.couponCode}: -{formatEtb(ord.discountCents)})</span>
                      ) : null}
                      {ord.refundedCents > 0 && (
                        <span className="text-amber-300 tabular-nums"> ({t.orders.statuses.refunded}: {formatEtb(ord.refundedCents)})</span>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {ord.status === 'requested' && (
                      <button
                        type="button"
                        disabled={busyId === ord.id}
                        onClick={() => handleCancel(ord.id)}
                        className="px-3 py-2 min-h-[40px] rounded-xl bg-red-500/15 border border-red-500/30 text-red-300 text-xs font-medium flex items-center gap-1.5 hover:bg-red-500/25"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>{t.orders.cancelOrder}</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setReportOrderId(ord.id)}
                      className="px-3 py-2 min-h-[40px] rounded-xl bg-white/5 border border-white/10 text-slate-300 text-xs flex items-center gap-1.5 hover:bg-white/10"
                    >
                      <Flag className="w-3.5 h-3.5" />
                      <span>{t.orders.reportProblem}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleExpand(ord.id)}
                      className="px-3 py-2 min-h-[40px] rounded-xl bg-white/5 border border-white/10 text-slate-200 text-xs flex items-center gap-1"
                    >
                      <span>{t.orders.timeline}</span>
                      {isOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                </div>

                {isOpen && (
                  <div className="pt-3 border-t border-white/10 space-y-4">
                    <div className="text-xs text-slate-300 whitespace-pre-wrap">{ord.briefNotes}</div>

                    {(ord.deliveryLinks.length > 0 || ord.deliveryNotes) && (
                      <div className="p-3.5 rounded-xl bg-purple-500/10 border border-purple-500/25 space-y-2">
                        <div className="text-xs font-semibold text-pink-300">{t.orders.deliverables}</div>
                        {ord.deliveryNotes && <p className="text-xs text-slate-200">{ord.deliveryNotes}</p>}
                        <div className="flex flex-wrap gap-2">
                          {ord.deliveryLinks.map((lnk, idx) => {
                            const safe = sanitizeExternalUrl(lnk);
                            if (!safe) return null;
                            return (
                              <a
                                key={idx}
                                href={safe}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-xs text-pink-300 underline"
                              >
                                <ExternalLink className="w-3.5 h-3.5" />
                                <span>{safe}</span>
                              </a>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    <div className="space-y-2">
                      <div className="text-xs font-medium text-slate-400">{t.orders.timeline}</div>
                      {timeline.map((ev) => (
                        <div key={ev.id} className="text-xs text-slate-300 flex items-center justify-between gap-2 bg-[#09090F] px-3 py-2 rounded-lg">
                          <span>
                            {ev.toStatus.toUpperCase()} — {ev.note}
                          </span>
                          <span className="text-[11px] text-slate-500 whitespace-nowrap">{formatDateTime(ev.createdAt)}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {reportOrderId && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <form onSubmit={handleReportSubmit} className="max-w-md w-full bg-[#11111B] border border-white/15 rounded-2xl p-5 space-y-4">
            <h3 className="text-base font-semibold text-white">{t.orders.reportProblem}</h3>
            <textarea
              required
              minLength={5}
              maxLength={1000}
              rows={4}
              value={reportReason}
              onChange={(e) => setReportReason(e.target.value)}
              placeholder={lang === 'am' ? 'ችግሩን በዝርዝር ይግለጹ...' : 'Describe the issue clearly...'}
              className="w-full p-3 rounded-xl bg-[#09090F] border border-white/10 text-sm text-white"
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setReportOrderId(null)} className="px-4 py-2 min-h-[40px] rounded-xl border border-white/10 text-xs text-slate-300">
                {t.common.cancel}
              </button>
              <button type="submit" className="px-4 py-2 min-h-[40px] rounded-xl bg-gradient-to-r from-violet-600 to-pink-500 text-white font-semibold text-xs">
                {t.common.confirm}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

