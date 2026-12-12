import React, { useMemo, useState } from 'react';
import { Clock, Search, ShieldAlert, SlidersHorizontal, Sparkles, Tag, X } from 'lucide-react';
import { getCopy } from '../i18n/translations.ts';
import { placeOrderTransaction, validateAndFetchCoupon } from '../services/firestoreService.ts';
import type {
  CategoryItem,
  Language,
  PlatformItem,
  PublicSettings,
  ServiceItem,
  ServiceType,
  UserProfile,
  Wallet,
} from '../types/boostora.ts';
import { formatEtb, makeId } from '../utils/format.ts';

interface MarketplaceViewProps {
  lang: Language;
  platforms: PlatformItem[];
  categories: CategoryItem[];
  services: ServiceItem[];
  user: UserProfile | null;
  wallet: Wallet | null;
  publicSettings: PublicSettings | null;
  isAdmin: boolean;
  onInitializeCatalog?: () => Promise<void>;
  onOrderPlaced: () => Promise<void>;
  onRequireAuth: () => void;
  onGoToWallet: () => void;
}

export const MarketplaceView: React.FC<MarketplaceViewProps> = ({
  lang,
  platforms,
  categories,
  services,
  user,
  wallet,
  publicSettings,
  isAdmin,
  onInitializeCatalog,
  onOrderPlaced,
  onRequireAuth,
  onGoToWallet,
}) => {
  const t = getCopy(lang);
  const [search, setSearch] = useState('');
  const [selectedPlatform, setSelectedPlatform] = useState<string>('all');
  const [selectedType, setSelectedType] = useState<string>('all');
  const [activeService, setActiveService] = useState<ServiceItem | null>(null);
  const [quantity, setQuantity] = useState(1);
  const [targetHandle, setTargetHandle] = useState('');
  const [briefNotes, setBriefNotes] = useState('');
  const [couponInput, setCouponInput] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState<{ code: string; discountCents: number } | null>(null);
  const [couponFeedback, setCouponFeedback] = useState<string | null>(null);
  const [applyingCoupon, setApplyingCoupon] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [seeding, setSeeding] = useState(false);

  const platformMap = useMemo(() => new Map(platforms.map((p) => [p.id, p])), [platforms]);
  const categoryMap = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);

  const filteredServices = useMemo(() => {
    const q = search.trim().toLowerCase();
    return services.filter((svc) => {
      if (selectedPlatform !== 'all' && svc.platformId !== selectedPlatform) return false;
      if (selectedType !== 'all' && svc.serviceType !== selectedType) return false;
      if (q) {
        const text = `${svc.nameEn} ${svc.nameAm} ${svc.descriptionEn} ${svc.descriptionAm}`.toLowerCase();
        if (!text.includes(q)) return false;
      }
      return true;
    });
  }, [services, selectedPlatform, selectedType, search]);

  const openOrderModal = (svc: ServiceItem) => {
    setActiveService(svc);
    setQuantity(svc.minQty);
    setTargetHandle('');
    setBriefNotes('');
    setCouponInput('');
    setAppliedCoupon(null);
    setCouponFeedback(null);
    setError(null);
    setSuccessMsg(null);
  };

  const handleApplyCoupon = async () => {
    if (!activeService || !couponInput.trim()) return;
    if (!user) {
      onRequireAuth();
      return;
    }
    setCouponFeedback(null);
    setApplyingCoupon(true);
    try {
      const gross = activeService.priceCents * quantity;
      const res = await validateAndFetchCoupon(couponInput, gross);
      setAppliedCoupon({ code: res.coupon.code, discountCents: res.discountCents });
      setCouponFeedback(`${t.services.couponApplied}: -${formatEtb(res.discountCents)}`);
    } catch (err) {
      setAppliedCoupon(null);
      setCouponFeedback(err instanceof Error ? err.message : 'Invalid coupon');
    } finally {
      setApplyingCoupon(false);
    }
  };

  const handleSubmitOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeService) return;
    if (!user) {
      onRequireAuth();
      return;
    }
    setError(null);
    setSuccessMsg(null);

    if (user.status !== 'active') {
      setError(user.status === 'banned' ? t.dashboard.bannedBanner : t.dashboard.suspendedBanner);
      return;
    }
    if (publicSettings?.maintenanceMode) {
      setError(t.dashboard.maintenanceBanner);
      return;
    }
    if (publicSettings && publicSettings.ordersEnabled === false) {
      setError(t.services.ordersPaused);
      return;
    }
    if (wallet?.frozen) {
      setError(t.services.walletFrozen);
      return;
    }

    const gross = activeService.priceCents * quantity;
    const total = Math.max(100, gross - (appliedCoupon?.discountCents ?? 0));
    if (!wallet || wallet.balanceCents < total) {
      setError(t.services.insufficientBalance);
      return;
    }
    if (targetHandle.trim().length < 2 || briefNotes.trim().length < 5) {
      setError(lang === 'am' ? 'እባክዎ የገጽ አድራሻ እና ዝርዝር መመሪያ ያስገቡ።' : 'Please enter a valid target handle and project brief.');
      return;
    }

    setSubmitting(true);
    try {
      await placeOrderTransaction({
        uid: user.uid,
        serviceId: activeService.id,
        quantity,
        targetUrlOrHandle: targetHandle.trim(),
        briefNotes: briefNotes.trim(),
        idempotencyKey: makeId('idem'),
        couponCode: appliedCoupon?.code,
      });
      setSuccessMsg(t.services.orderSuccess);
      await onOrderPlaced();
      setTimeout(() => setActiveService(null), 900);
    } catch (err) {
      if (err instanceof Error && err.message === 'INSUFFICIENT_BALANCE') {
        setError(t.services.insufficientBalance);
      } else {
        setError(err instanceof Error ? err.message : 'Order failed');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const serviceTypes: ServiceType[] = [
    'content_design',
    'video_editing',
    'ad_campaign_setup',
    'page_management',
    'community_bot_setup',
  ];

  const grossCents = activeService ? activeService.priceCents * quantity : 0;
  const finalCents = Math.max(0, grossCents - (appliedCoupon?.discountCents ?? 0));

  return (
    <div className="space-y-6">
      {/* Header & Search */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h2 className="text-2xl font-semibold text-white tracking-tight">{t.services.title}</h2>
          <p className="text-xs text-slate-400 mt-1">{t.complianceNote}</p>
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5 w-full md:w-auto">
          <div className="relative flex-1 md:w-72">
            <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t.services.searchPlaceholder}
              className="w-full min-h-[44px] pl-9 pr-3 rounded-xl bg-[#11111B] border border-white/10 text-sm text-white focus:outline-none focus:border-purple-500"
            />
          </div>

          <div className="relative">
            <SlidersHorizontal className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <select
              value={selectedType}
              onChange={(e) => setSelectedType(e.target.value)}
              aria-label={t.services.allTypes}
              className="w-full sm:w-52 min-h-[44px] pl-9 pr-3 rounded-xl bg-[#11111B] border border-white/10 text-sm text-slate-200 focus:outline-none focus:border-purple-500"
            >
              <option value="all">{t.services.allTypes}</option>
              {serviceTypes.map((st) => (
                <option key={st} value={st}>
                  {t.services.types[st]}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {publicSettings && publicSettings.ordersEnabled === false && (
        <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-200">
          {t.services.ordersPaused}
        </div>
      )}

      {/* Platform Interactive Filter Bar */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        <button
          type="button"
          onClick={() => setSelectedPlatform('all')}
          className={`px-3.5 min-h-[40px] rounded-xl text-xs font-medium whitespace-nowrap shrink-0 transition-all border ${
            selectedPlatform === 'all'
              ? 'bg-gradient-to-r from-violet-600 to-pink-500 text-white border-transparent font-semibold shadow-sm'
              : 'bg-[#11111B] text-slate-300 border-white/10 hover:border-purple-400/40'
          }`}
        >
          {t.services.allPlatforms}
        </button>
        {platforms.map((plat) => (
          <button
            key={plat.id}
            type="button"
            onClick={() => setSelectedPlatform(plat.id)}
            className={`px-3.5 min-h-[40px] rounded-xl text-xs font-medium whitespace-nowrap shrink-0 transition-all border ${
              selectedPlatform === plat.id
                ? 'bg-gradient-to-r from-violet-600 to-pink-500 text-white border-transparent font-semibold shadow-sm'
                : 'bg-[#11111B] text-slate-300 border-white/10 hover:border-purple-400/40'
            }`}
          >
            {lang === 'am' ? plat.nameAm : plat.nameEn}
          </button>
        ))}
      </div>

      {/* Empty Catalog State */}
      {filteredServices.length === 0 ? (
        <div className="bg-[#11111B] border border-white/10 rounded-2xl p-8 text-center space-y-4">
          <Sparkles className="w-8 h-8 text-purple-400 mx-auto" />
          <p className="text-sm text-slate-300">{t.services.empty}</p>
          {isAdmin && services.length === 0 && onInitializeCatalog && (
            <button
              type="button"
              disabled={seeding}
              onClick={async () => {
                setSeeding(true);
                try {
                  await onInitializeCatalog();
                } finally {
                  setSeeding(false);
                }
              }}
              className="px-5 py-2.5 min-h-[44px] rounded-xl bg-gradient-to-r from-violet-600 to-pink-500 text-white font-semibold text-sm hover:opacity-95 transition-opacity"
            >
              {seeding ? t.common.loading : t.services.initializeCatalog}
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {filteredServices.map((svc) => {
            const plat = platformMap.get(svc.platformId);
            const cat = categoryMap.get(svc.categoryId);
            return (
              <article
                key={svc.id}
                className="bg-[#11111B] border border-white/10 rounded-2xl p-5 flex flex-col justify-between gap-4 hover:border-purple-500/45 transition-colors"
              >
                <div className="space-y-3">
                  {/* Zero-pill metadata line */}
                  <div className="flex items-center gap-2 text-xs text-slate-400">
                    <span className="text-pink-400 font-medium">
                      {plat ? (lang === 'am' ? plat.nameAm : plat.nameEn) : svc.platformId}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{cat ? (lang === 'am' ? cat.nameAm : cat.nameEn) : t.services.types[svc.serviceType]}</span>
                  </div>

                  <h3 className="text-base font-semibold text-white leading-snug">
                    {lang === 'am' ? svc.nameAm : svc.nameEn}
                  </h3>

                  <p className="text-xs text-slate-400 leading-relaxed line-clamp-3">
                    {lang === 'am' ? svc.descriptionAm : svc.descriptionEn}
                  </p>
                </div>

                <div className="pt-4 border-t border-white/10 flex items-center justify-between gap-3">
                  <div>
                    <div className="text-base font-semibold text-white tabular-nums">{formatEtb(svc.priceCents)}</div>
                    <div className="flex items-center gap-1.5 text-[11px] text-slate-400 mt-0.5">
                      <Clock className="w-3.5 h-3.5 text-purple-400" />
                      <span>
                        {t.services.deliveryIn} {svc.deliveryTimeHours} {t.services.hours}
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => openOrderModal(svc)}
                    className="px-4 py-2 min-h-[44px] rounded-xl bg-gradient-to-r from-violet-600 to-pink-500 text-white font-semibold text-xs whitespace-nowrap shrink-0 hover:opacity-95 transition-opacity"
                  >
                    {t.services.orderNow}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Service Detail & Order Drawer Modal */}
      {activeService && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="w-full sm:max-w-lg max-h-[92vh] overflow-y-auto bg-[#11111B] border border-white/15 rounded-t-3xl sm:rounded-3xl p-5 sm:p-6 space-y-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="text-xs text-pink-400 font-medium">
                  {t.services.types[activeService.serviceType]}
                </div>
                <h3 className="text-lg font-semibold text-white mt-0.5">
                  {lang === 'am' ? activeService.nameAm : activeService.nameEn}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setActiveService(null)}
                aria-label={t.common.close}
                className="min-w-[40px] min-h-[40px] rounded-xl bg-white/5 hover:bg-white/10 flex items-center justify-center text-slate-300"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-slate-300 leading-relaxed">
              {lang === 'am' ? activeService.descriptionAm : activeService.descriptionEn}
            </p>

            <div className="p-3.5 rounded-xl bg-[#09090F] border border-white/10 space-y-1">
              <div className="text-xs font-medium text-purple-300">{t.services.requirements}</div>
              <p className="text-xs text-slate-400 leading-relaxed">
                {lang === 'am' ? activeService.requirementsAm : activeService.requirementsEn}
              </p>
            </div>

            <form onSubmit={handleSubmitOrder} className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">{t.services.quantity}</label>
                  <input
                    type="number"
                    min={activeService.minQty}
                    max={activeService.maxQty}
                    value={quantity}
                    onChange={(e) => {
                      setQuantity(
                        Math.max(activeService.minQty, Math.min(activeService.maxQty, Number(e.target.value) || activeService.minQty)),
                      );
                      setAppliedCoupon(null);
                      setCouponFeedback(null);
                    }}
                    className="w-full min-h-[44px] px-3 rounded-xl bg-[#09090F] border border-white/10 text-sm text-white tabular-nums focus:outline-none focus:border-purple-500"
                  />
                </div>
                <div className="bg-[#09090F] border border-white/10 rounded-xl p-3 flex flex-col justify-center">
                  <span className="text-[11px] text-slate-400">{t.services.totalPrice}</span>
                  <span className="text-base font-semibold text-pink-400 tabular-nums">
                    {formatEtb(finalCents)}
                  </span>
                </div>
              </div>

              {(publicSettings?.couponsEnabled ?? true) && (
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">{t.services.couponLabel}</label>
                  <div className="flex gap-2">
                    <div className="relative flex-1">
                      <Tag className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        maxLength={32}
                        value={couponInput}
                        onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
                        placeholder="WELCOME10"
                        className="w-full min-h-[44px] pl-9 pr-3 rounded-xl bg-[#09090F] border border-white/10 text-sm text-white font-mono-num uppercase focus:outline-none focus:border-purple-500"
                      />
                    </div>
                    {appliedCoupon ? (
                      <button
                        type="button"
                        onClick={() => {
                          setAppliedCoupon(null);
                          setCouponInput('');
                          setCouponFeedback(null);
                        }}
                        className="px-3.5 min-h-[44px] rounded-xl border border-white/15 text-xs text-slate-300 hover:bg-white/5"
                      >
                        {t.services.removeCoupon}
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={applyingCoupon || !couponInput.trim()}
                        onClick={handleApplyCoupon}
                        className="px-4 min-h-[44px] rounded-xl bg-white/10 hover:bg-white/15 text-xs font-medium text-white disabled:opacity-50"
                      >
                        {t.services.applyCoupon}
                      </button>
                    )}
                  </div>
                  {couponFeedback && (
                    <p className={`mt-1 text-[11px] ${appliedCoupon ? 'text-emerald-400' : 'text-red-400'}`}>
                      {couponFeedback}
                    </p>
                  )}
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">{t.services.targetHandle}</label>
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={300}
                  value={targetHandle}
                  onChange={(e) => setTargetHandle(e.target.value)}
                  placeholder="@yourbrand or https://..."
                  className="w-full min-h-[44px] px-3 rounded-xl bg-[#09090F] border border-white/10 text-sm text-white focus:outline-none focus:border-purple-500"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">{t.services.briefNotes}</label>
                <textarea
                  required
                  minLength={5}
                  maxLength={2000}
                  rows={3}
                  value={briefNotes}
                  onChange={(e) => setBriefNotes(e.target.value)}
                  className="w-full p-3 rounded-xl bg-[#09090F] border border-white/10 text-sm text-white focus:outline-none focus:border-purple-500"
                />
              </div>

              {error && (
                <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-300 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <ShieldAlert className="w-4 h-4 shrink-0" />
                    <span>{error}</span>
                  </div>
                  {error === t.services.insufficientBalance && (
                    <button
                      type="button"
                      onClick={() => {
                        setActiveService(null);
                        onGoToWallet();
                      }}
                      className="text-pink-400 font-semibold whitespace-nowrap underline"
                    >
                      {t.dashboard.quickDeposit}
                    </button>
                  )}
                </div>
              )}

              {successMsg && (
                <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-300">
                  {successMsg}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting || (publicSettings?.ordersEnabled === false)}
                className="w-full min-h-[48px] rounded-2xl bg-gradient-to-r from-violet-600 to-pink-500 text-white font-semibold text-sm hover:opacity-95 disabled:opacity-50 transition-opacity"
              >
                {submitting ? t.common.loading : user ? t.services.submitOrder : t.nav.signIn}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
