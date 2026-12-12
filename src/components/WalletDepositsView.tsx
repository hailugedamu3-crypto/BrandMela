import React, { useMemo, useState } from 'react';
import { AlertCircle, CheckCircle2, FileText, Landmark, Lock, Smartphone } from 'lucide-react';
import { getCopy } from '../i18n/translations.ts';
import { submitDepositTransaction } from '../services/firestoreService.ts';
import type {
  DepositItem,
  DepositMethod,
  Language,
  LedgerEntry,
  LedgerEntryType,
  PaymentSettings,
  PublicSettings,
  UserProfile,
  Wallet,
} from '../types/boostora.ts';
import { formatDateTime, formatEtb, sanitizeExternalUrl } from '../utils/format.ts';

interface WalletDepositsViewProps {
  lang: Language;
  user: UserProfile;
  wallet: Wallet | null;
  deposits: DepositItem[];
  ledger: LedgerEntry[];
  paymentSettings: PaymentSettings | null;
  publicSettings: PublicSettings | null;
  onRefresh: () => Promise<void>;
}

export const WalletDepositsView: React.FC<WalletDepositsViewProps> = ({
  lang,
  user,
  wallet,
  deposits,
  ledger,
  paymentSettings,
  publicSettings,
  onRefresh,
}) => {
  const t = getCopy(lang);
  const [method, setMethod] = useState<DepositMethod>('telebirr');
  const [amountBirr, setAmountBirr] = useState('500');
  const [reference, setReference] = useState('');
  const [receiptUrl, setReceiptUrl] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [ledgerFilter, setLedgerFilter] = useState<'all' | LedgerEntryType>('all');
  const [receiptEntry, setReceiptEntry] = useState<LedgerEntry | null>(null);

  const minCents = publicSettings?.minDepositCents ?? 10000;
  const maxCents = publicSettings?.maxDepositCents ?? 50000000;
  const depositsDisabled = publicSettings?.depositsEnabled === false;

  const accountNumber =
    method === 'telebirr' ? paymentSettings?.telebirrAccountNumber : paymentSettings?.cbeAccountNumber;
  const accountName =
    method === 'telebirr' ? paymentSettings?.telebirrAccountName : paymentSettings?.cbeAccountName;
  const methodEnabled =
    method === 'telebirr' ? (paymentSettings?.telebirrEnabled ?? true) : (paymentSettings?.cbeEnabled ?? true);
  const accountReady = Boolean(accountNumber?.trim() && accountName?.trim() && methodEnabled);

  const filteredLedger = useMemo(
    () => (ledgerFilter === 'all' ? ledger : ledger.filter((e) => e.type === ledgerFilter)),
    [ledger, ledgerFilter],
  );

  const handleSubmitDeposit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    if (user.status === 'banned') {
      setError(t.dashboard.bannedBanner);
      return;
    }
    if (user.status !== 'active') {
      setError(t.dashboard.suspendedBanner);
      return;
    }
    if (publicSettings?.maintenanceMode) {
      setError(t.dashboard.maintenanceBanner);
      return;
    }
    if (depositsDisabled) {
      setError(t.wallet.depositsPaused);
      return;
    }
    if (!accountReady) {
      setError(t.wallet.accountNotSet);
      return;
    }

    const amountCents = Math.round((Number(amountBirr) || 0) * 100);
    if (amountCents < minCents || amountCents > maxCents) {
      setError(`${t.wallet.depositLimits}: ${formatEtb(minCents)} – ${formatEtb(maxCents)}`);
      return;
    }

    if (receiptUrl.trim() && !sanitizeExternalUrl(receiptUrl)) {
      setError('Invalid receipt URL (must start with https:// or http://)');
      return;
    }

    setSubmitting(true);
    try {
      await submitDepositTransaction({
        uid: user.uid,
        method,
        amountCents,
        reference,
        receiptUrl: receiptUrl.trim() || undefined,
      });
      setReference('');
      setReceiptUrl('');
      setSuccess(t.wallet.depositSubmitted);
      await onRefresh();
    } catch (err) {
      if (err instanceof Error && err.message === 'DUPLICATE_DEPOSIT_REF') {
        setError(t.wallet.duplicateRefError);
      } else {
        setError(err instanceof Error ? err.message : 'Deposit submission failed');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Wallet Summary */}
      <div className="bg-[#11111B] border border-white/10 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-[0_20px_50px_-20px_rgba(168,85,247,0.18)]">
        <div>
          <div className="text-xs text-slate-400">{t.wallet.available}</div>
          <div className="text-3xl font-semibold text-white tabular-nums mt-1">
            {formatEtb(wallet?.balanceCents ?? 0)}
          </div>
          {wallet?.frozen && (
            <div className="mt-2 inline-flex items-center gap-1.5 text-xs text-red-400">
              <Lock className="w-3.5 h-3.5" />
              <span>
                {t.wallet.frozenNotice}: {wallet.freezeReason || 'Contact support'}
              </span>
            </div>
          )}
        </div>
        <div className="text-xs text-slate-400 tabular-nums">
          {t.wallet.depositLimits}: {formatEtb(minCents)} – {formatEtb(maxCents)}
        </div>
      </div>

      {/* Deposit Form + History */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-5 bg-[#11111B] border border-white/10 rounded-2xl p-5 space-y-4">
          <h3 className="text-base font-semibold text-white">{t.wallet.depositTitle}</h3>
          <p className="text-xs text-amber-200/95 leading-relaxed bg-amber-500/10 border border-amber-500/25 rounded-xl p-3">
            {t.wallet.manualNote}
          </p>

          {depositsDisabled && (
            <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-200">
              {t.wallet.depositsPaused}
            </div>
          )}

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setMethod('telebirr')}
              className={`min-h-[44px] rounded-xl text-xs font-semibold border flex items-center justify-center gap-2 transition-all ${
                method === 'telebirr'
                  ? 'bg-gradient-to-r from-violet-600 to-pink-500 text-white border-transparent shadow-md shadow-purple-500/20'
                  : 'bg-[#09090F] text-slate-300 border-white/10 hover:border-purple-400/40'
              }`}
            >
              <Smartphone className="w-4 h-4" />
              <span>Telebirr</span>
            </button>
            <button
              type="button"
              onClick={() => setMethod('cbe')}
              className={`min-h-[44px] rounded-xl text-xs font-semibold border flex items-center justify-center gap-2 transition-all ${
                method === 'cbe'
                  ? 'bg-gradient-to-r from-violet-600 to-pink-500 text-white border-transparent shadow-md shadow-purple-500/20'
                  : 'bg-[#09090F] text-slate-300 border-white/10 hover:border-purple-400/40'
              }`}
            >
              <Landmark className="w-4 h-4" />
              <span>CBE</span>
            </button>
          </div>

          {accountReady ? (
            <div className="p-3.5 rounded-xl bg-[#09090F] border border-white/10 space-y-1.5 text-xs">
              <div className="flex justify-between gap-2">
                <span className="text-slate-400">{t.wallet.accountName}</span>
                <span className="text-white font-medium text-right">{accountName}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-400">{t.wallet.accountNumber}</span>
                <span className="text-pink-400 font-mono-num font-semibold select-all">{accountNumber}</span>
              </div>
            </div>
          ) : (
            <div className="p-3.5 rounded-xl bg-red-500/10 border border-red-500/25 text-xs text-red-300">
              {t.wallet.accountNotSet}
            </div>
          )}

          <form onSubmit={handleSubmitDeposit} className="space-y-3">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">{t.wallet.amountLabel}</label>
              <input
                type="number"
                step="0.01"
                required
                value={amountBirr}
                onChange={(e) => setAmountBirr(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-xl bg-[#09090F] border border-white/10 text-sm text-white tabular-nums focus:outline-none focus:border-purple-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">{t.wallet.referenceLabel}</label>
              <input
                type="text"
                required
                minLength={4}
                maxLength={64}
                value={reference}
                onChange={(e) => setReference(e.target.value.toUpperCase())}
                placeholder="FT25104XYZ89"
                className="w-full min-h-[44px] px-3 rounded-xl bg-[#09090F] border border-white/10 text-sm text-white font-mono-num uppercase focus:outline-none focus:border-purple-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">{t.wallet.receiptLabel}</label>
              <input
                type="url"
                maxLength={500}
                value={receiptUrl}
                onChange={(e) => setReceiptUrl(e.target.value)}
                placeholder="https://..."
                className="w-full min-h-[44px] px-3 rounded-xl bg-[#09090F] border border-white/10 text-sm text-white focus:outline-none focus:border-purple-500"
              />
            </div>

            {error && (
              <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-300 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            {success && (
              <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-300 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{success}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={submitting || !accountReady || user.status !== 'active' || depositsDisabled}
              className="w-full min-h-[46px] rounded-xl bg-gradient-to-r from-violet-600 to-pink-500 text-white font-semibold text-sm hover:opacity-95 disabled:opacity-50 transition-opacity shadow-lg shadow-purple-500/20"
            >
              {submitting ? t.common.loading : t.wallet.submitDeposit}
            </button>
          </form>
        </section>

        <section className="lg:col-span-7 space-y-6">
          {/* Deposit History */}
          <div className="bg-[#11111B] border border-white/10 rounded-2xl p-5 space-y-3">
            <h3 className="text-base font-semibold text-white">{t.wallet.depositHistory}</h3>
            {deposits.length === 0 ? (
              <p className="text-xs text-slate-400 py-3">{t.wallet.noDeposits}</p>
            ) : (
              <div className="divide-y divide-white/10">
                {deposits.map((dep) => (
                  <div key={dep.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-white flex flex-wrap items-center gap-2">
                        <span>{dep.method.toUpperCase()}</span>
                        <span>·</span>
                        <span className="font-mono-num">{dep.reference}</span>
                        <span>·</span>
                        <span
                          className={
                            dep.status === 'approved'
                              ? 'text-emerald-400'
                              : dep.status === 'rejected'
                                ? 'text-red-400'
                                : 'text-amber-300'
                          }
                        >
                          {dep.status.toUpperCase()}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-400 mt-0.5">
                        {formatDateTime(dep.createdAt)}
                        {dep.rejectionReason ? ` · ${dep.rejectionReason}` : ''}
                      </div>
                    </div>
                    <div className="text-sm font-semibold text-white tabular-nums shrink-0">{formatEtb(dep.amountCents)}</div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Immutable Ledger History */}
          <div className="bg-[#11111B] border border-white/10 rounded-2xl p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-base font-semibold text-white">{t.wallet.ledgerHistory}</h3>
              <select
                value={ledgerFilter}
                onChange={(e) => setLedgerFilter(e.target.value as 'all' | LedgerEntryType)}
                className="min-h-[38px] px-3 rounded-xl bg-[#09090F] border border-white/10 text-xs text-slate-200 focus:outline-none focus:border-purple-500"
              >
                <option value="all">{t.wallet.allTypes}</option>
                <option value="deposit_credit">deposit_credit</option>
                <option value="order_hold_debit">order_hold_debit</option>
                <option value="order_refund_credit">order_refund_credit</option>
                <option value="referral_credit">referral_credit</option>
                <option value="admin_credit">admin_credit</option>
                <option value="admin_debit">admin_debit</option>
              </select>
            </div>

            {filteredLedger.length === 0 ? (
              <p className="text-xs text-slate-400 py-3">{t.dashboard.noTransactions}</p>
            ) : (
              <div className="divide-y divide-white/10">
                {filteredLedger.map((entry) => (
                  <div key={entry.id} className="py-3 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-white truncate">{entry.reason}</div>
                      <div className="text-[11px] text-slate-400 mt-0.5">
                        {entry.type} · {formatDateTime(entry.createdAt)} · Bal: {formatEtb(entry.balanceAfterCents)}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span
                        className={`text-xs font-semibold tabular-nums ${
                          entry.amountCents >= 0 ? 'text-emerald-400' : 'text-slate-200'
                        }`}
                      >
                        {entry.amountCents >= 0
                          ? `+${formatEtb(entry.amountCents)}`
                          : `-${formatEtb(Math.abs(entry.amountCents))}`}
                      </span>
                      <button
                        type="button"
                        onClick={() => setReceiptEntry(entry)}
                        title={t.wallet.receipt}
                        className="p-2 rounded-lg bg-white/5 hover:bg-purple-500/20 text-slate-300 transition-colors"
                      >
                        <FileText className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      </div>

      {/* Receipt Modal */}
      {receiptEntry && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="max-w-md w-full bg-[#11111B] border border-purple-500/30 rounded-2xl p-5 space-y-4">
            <h3 className="text-base font-semibold text-white">BOOSTORA {t.wallet.receipt}</h3>
            <div className="space-y-2 text-xs bg-[#09090F] border border-white/10 rounded-xl p-4">
              <div className="flex justify-between gap-2">
                <span className="text-slate-400">Entry ID</span>
                <span className="font-mono-num text-white truncate">{receiptEntry.id}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Type</span>
                <span className="text-white">{receiptEntry.type}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Amount</span>
                <span className="font-semibold text-pink-400 tabular-nums">{formatEtb(receiptEntry.amountCents)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Balance After</span>
                <span className="text-white tabular-nums">{formatEtb(receiptEntry.balanceAfterCents)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Timestamp</span>
                <span className="text-slate-300">{formatDateTime(receiptEntry.createdAt)}</span>
              </div>
              <div className="pt-2 border-t border-white/10 text-slate-300">{receiptEntry.reason}</div>
            </div>
            <button
              type="button"
              onClick={() => setReceiptEntry(null)}
              className="w-full min-h-[44px] rounded-xl bg-gradient-to-r from-violet-600 to-pink-500 text-white font-semibold text-xs"
            >
              {t.common.close}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
