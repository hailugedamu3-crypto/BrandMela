import React, { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, signOut, type User as FirebaseUser } from 'firebase/auth';
import {
  BookOpen,
  Briefcase,
  Globe,
  LayoutDashboard,
  LifeBuoy,
  Lock,
  ShieldAlert,
  ShieldCheck,
  ShoppingBag,
  User as UserIcon,
  Wallet as WalletIcon,
} from 'lucide-react';
import { AdminPanel } from './components/AdminPanel.tsx';
import { AuthView } from './components/AuthView.tsx';
import { DashboardView } from './components/DashboardView.tsx';
import { LegalPagesView } from './components/LegalPagesView.tsx';
import { MarketplaceView } from './components/MarketplaceView.tsx';
import { OrdersView } from './components/OrdersView.tsx';
import { ProfileView } from './components/ProfileView.tsx';
import { ReferralsSupportView } from './components/ReferralsSupportView.tsx';
import { WalletDepositsView } from './components/WalletDepositsView.tsx';
import { auth } from './firebase.ts';
import { getCopy } from './i18n/translations.ts';
import { DEFAULT_LEGAL_CONTENT } from './services/catalogSeed.ts';
import {
  checkBlockedTarget,
  ensureUserProfileAndWallet,
  fetchPlatformSettings,
  fetchPublicCatalog,
  fetchUserWorkspaceData,
  recordLegalAcceptance,
  seedDefaultCatalogAndSettings,
  syncServerRole,
  upsertUserSession,
} from './services/firestoreService.ts';
import type {
  AdminUser,
  AnnouncementItem,
  AppNotification,
  CategoryItem,
  DepositItem,
  Language,
  LedgerEntry,
  LegalPageKey,
  LegalSettings,
  OrderItem,
  PaymentSettings,
  PlatformItem,
  PublicSettings,
  ReferralItem,
  ReferralRewardItem,
  ReferralSettings,
  ServiceItem,
  TicketItem,
  UserProfile,
  Wallet,
} from './types/boostora.ts';
import { sanitizeExternalUrl } from './utils/format.ts';

type ActiveTab =
  | 'dashboard'
  | 'services'
  | 'orders'
  | 'wallet'
  | 'support'
  | 'legal'
  | 'profile'
  | 'admin'
  | 'auth';

const HERO_IMAGE = '/src/assets/images/boostora_hero_studio_1797076497018.jpg';
const BRAND_EMBLEM = '/src/assets/images/boostora_brand_emblem_1797076496570.jpg';

export default function App() {
  const [lang, setLang] = useState<Language>(() => {
    const saved = localStorage.getItem('boostora_lang');
    return saved === 'am' ? 'am' : 'en';
  });
  const [authReady, setAuthReady] = useState(false);
  const [fbUser, setFbUser] = useState<FirebaseUser | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [adminUser, setAdminUser] = useState<AdminUser | null>(null);
  const [wallet, setWallet] = useState<Wallet | null>(null);

  const [platforms, setPlatforms] = useState<PlatformItem[]>([]);
  const [categories, setCategories] = useState<CategoryItem[]>([]);
  const [services, setServices] = useState<ServiceItem[]>([]);
  const [announcements, setAnnouncements] = useState<AnnouncementItem[]>([]);
  const [publicSettings, setPublicSettings] = useState<PublicSettings | null>(null);
  const [paymentSettings, setPaymentSettings] = useState<PaymentSettings | null>(null);
  const [referralSettings, setReferralSettings] = useState<ReferralSettings | null>(null);
  const [legalSettings, setLegalSettings] = useState<LegalSettings | null>(null);

  const [orders, setOrders] = useState<OrderItem[]>([]);
  const [ledger, setLedger] = useState<LedgerEntry[]>([]);
  const [deposits, setDeposits] = useState<DepositItem[]>([]);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [tickets, setTickets] = useState<TicketItem[]>([]);
  const [referrals, setReferrals] = useState<ReferralItem[]>([]);
  const [rewards, setRewards] = useState<ReferralRewardItem[]>([]);

  const [activeTab, setActiveTab] = useState<ActiveTab>(() => {
    const viewParam = new URLSearchParams(window.location.search).get('view');
    if (window.location.pathname.startsWith('/admin') || viewParam === 'admin') return 'admin';
    if (viewParam === 'services') return 'services';
    if (viewParam === 'legal') return 'legal';
    return 'auth';
  });

  const [legalPage, setLegalPage] = useState<LegalPageKey>('about');
  const [heroImgError, setHeroImgError] = useState(false);
  const [logoImgError, setLogoImgError] = useState(false);
  const [acceptingReconsent, setAcceptingReconsent] = useState(false);

  const urlRefCode = new URLSearchParams(window.location.search).get('ref') || '';

  const t = getCopy(lang);
  const isAdmin = Boolean(fbUser?.emailVerified && adminUser && adminUser.isActive);
  const unreadCount = notifications.filter((n) => !n.isRead).length;
  const brandName = publicSettings?.brandName || t.brand;
  const logoSrc = sanitizeExternalUrl(publicSettings?.logoUrl || '') || BRAND_EMBLEM;

  const handleSetLanguage = (next: Language) => {
    setLang(next);
    localStorage.setItem('boostora_lang', next);
  };

  const openLegalPage = (page: LegalPageKey) => {
    setLegalPage(page);
    setActiveTab('legal');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const loadPublicData = useCallback(async (signedIn: boolean, adminFlag: boolean) => {
    const [catalog, settings] = await Promise.all([
      fetchPublicCatalog(adminFlag),
      fetchPlatformSettings(signedIn),
    ]);
    setPlatforms(catalog.platforms);
    setCategories(catalog.categories);
    setServices(catalog.services);
    setAnnouncements(catalog.announcements);
    setPublicSettings(settings.publicSettings);
    setPaymentSettings(settings.paymentSettings);
    setReferralSettings(settings.referralSettings);
    setLegalSettings(settings.legalSettings);
    return settings;
  }, []);

  const loadWorkspace = useCallback(
    async (
      currentFbUser: FirebaseUser,
      phoneOverride?: string,
      refUsed?: string,
      isRegistration = false,
    ) => {
      const blocked = await checkBlockedTarget({
        uid: currentFbUser.uid,
        email: currentFbUser.email || undefined,
        phone: phoneOverride,
      });
      if (blocked) {
        await signOut(auth);
        return;
      }

      let roleAdmin = false;
      if (currentFbUser.emailVerified) {
        const idToken = await currentFbUser.getIdToken();
        const roleSync = await syncServerRole(idToken);
        roleAdmin = roleSync.isAdmin;
      }

      const settings = await fetchPlatformSettings(true);
      const currentTermsVer = settings.legalSettings?.termsVersion || 1;
      const currentPrivacyVer = settings.legalSettings?.privacyVersion || 1;

      const { profile, wallet: w, adminUser: adm } = await ensureUserProfileAndWallet({
        uid: currentFbUser.uid,
        name: currentFbUser.displayName || currentFbUser.email?.split('@')[0] || 'BOOSTORA User',
        email: currentFbUser.email || '',
        phone: phoneOverride || '+251900000000',
        emailVerified: currentFbUser.emailVerified,
        language: lang,
        referralCodeUsed: refUsed,
        acceptedTermsVersion: isRegistration ? currentTermsVer : undefined,
        acceptedPrivacyVersion: isRegistration ? currentPrivacyVer : undefined,
        isRegistration,
      });

      if (profile.tokensRevokedAt && currentFbUser.metadata.lastSignInTime) {
        const lastSignInMs = new Date(currentFbUser.metadata.lastSignInTime).getTime();
        const revokedMs = profile.tokensRevokedAt.toMillis();
        if (revokedMs > lastSignInMs + 5000) {
          await signOut(auth);
          return;
        }
      }

      const sessionStatus = await upsertUserSession({
        uid: currentFbUser.uid,
        email: currentFbUser.email || profile.email,
      });
      if (sessionStatus.revoked) {
        await signOut(auth);
        return;
      }

      const verifiedAdm = currentFbUser.emailVerified && roleAdmin && adm && adm.isActive ? adm : null;
      setUserProfile(profile);
      setWallet(w);
      setAdminUser(verifiedAdm);

      const adminActive = Boolean(verifiedAdm);
      const [ws] = await Promise.all([
        fetchUserWorkspaceData(currentFbUser.uid),
        loadPublicData(true, adminActive),
      ]);

      setWallet(ws.wallet || w);
      setOrders(ws.orders);
      setLedger(ws.ledger);
      setDeposits(ws.deposits);
      setNotifications(ws.notifications);
      setTickets(ws.tickets);
      setReferrals(ws.referrals);
      setRewards(ws.rewards);
    },
    [lang, loadPublicData],
  );

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFbUser(user);
      if (user) {
        try {
          await loadWorkspace(user);
          setActiveTab((prev) => (prev === 'auth' ? 'dashboard' : prev));
        } catch (err) {
          console.error('Failed loading workspace:', err);
        }
      } else {
        setUserProfile(null);
        setAdminUser(null);
        setWallet(null);
        setOrders([]);
        setLedger([]);
        setDeposits([]);
        setNotifications([]);
        setTickets([]);
        setReferrals([]);
        setRewards([]);
        setActiveTab((prev) =>
          prev === 'services' || prev === 'admin' || prev === 'legal' ? prev : 'auth',
        );
        await loadPublicData(false, false).catch(() => undefined);
      }
      setAuthReady(true);
    });
    return unsub;
  }, [loadWorkspace, loadPublicData]);

  const refreshAll = async () => {
    if (fbUser) {
      await loadWorkspace(fbUser);
    } else {
      await loadPublicData(false, false);
    }
  };

  if (!authReady) {
    return (
      <div className="min-h-[100dvh] bg-[#09090F] text-slate-300 flex items-center justify-center text-sm">
        {t.common.loading}
      </div>
    );
  }

  if (activeTab === 'auth' && !fbUser) {
    return (
      <AuthView
        lang={lang}
        initialReferralCode={urlRefCode}
        brandName={brandName}
        legalSettings={legalSettings}
        publicSettings={publicSettings}
        onChangeLang={handleSetLanguage}
        onSuccess={async (phoneOverride, refUsed, isReg) => {
          if (auth.currentUser) {
            await loadWorkspace(auth.currentUser, phoneOverride, refUsed, Boolean(isReg));
            setActiveTab('dashboard');
          }
        }}
        onBrowseServices={() => setActiveTab('services')}
      />
    );
  }

  const effectiveLegal = legalSettings ?? { id: 'legal' as const, ...DEFAULT_LEGAL_CONTENT };
  const needsReconsent = Boolean(
    fbUser &&
      userProfile &&
      userProfile.status !== 'banned' &&
      userProfile.status !== 'anonymized' &&
      ((userProfile.acceptedTermsVersion || 0) < (effectiveLegal.termsVersion || 1) ||
        (userProfile.acceptedPrivacyVersion || 0) < (effectiveLegal.privacyVersion || 1)),
  );

  const sidebarItems: { id: ActiveTab; label: string; icon: React.ComponentType<{ className?: string }>; badge?: number; adminOnly?: boolean; authRequired?: boolean }[] = [
    ...(fbUser ? [{ id: 'dashboard' as const, label: t.nav.dashboard, icon: LayoutDashboard, authRequired: true }] : []),
    { id: 'services' as const, label: t.nav.services, icon: Briefcase },
    ...(fbUser
      ? [
          { id: 'orders' as const, label: t.nav.orders, icon: ShoppingBag, authRequired: true },
          { id: 'wallet' as const, label: t.nav.wallet, icon: WalletIcon, authRequired: true },
          { id: 'support' as const, label: t.nav.support, icon: LifeBuoy, badge: unreadCount, authRequired: true },
        ]
      : []),
    { id: 'legal' as const, label: t.nav.legal, icon: BookOpen },
    ...(fbUser ? [{ id: 'profile' as const, label: t.nav.profile, icon: UserIcon, authRequired: true }] : []),
    ...(isAdmin ? [{ id: 'admin' as const, label: t.nav.admin, icon: ShieldCheck, adminOnly: true }] : []),
  ];

  return (
    <div className="min-h-screen bg-[#09090F] text-[#F3F4F6] flex pb-16 md:pb-0">
      {/* Desktop Left Sidebar (240px) */}
      <aside className="hidden md:flex md:w-60 md:flex-col md:fixed md:inset-y-0 md:left-0 z-40 bg-[#0D0D16] border-r border-white/10">
        <div className="h-14 px-4 flex items-center gap-2.5 border-b border-white/10">
          <button
            type="button"
            onClick={() => setActiveTab(fbUser ? 'dashboard' : 'services')}
            className="flex items-center gap-2.5 text-left min-w-0"
          >
            <div className="w-8 h-8 rounded-xl overflow-hidden border border-purple-400/30 bg-[#141422] flex items-center justify-center shrink-0">
              {!logoImgError ? (
                <img
                  src={logoSrc}
                  alt={brandName}
                  referrerPolicy="no-referrer"
                  onError={() => setLogoImgError(true)}
                  className="w-full h-full object-cover"
                />
              ) : (
                <ShieldCheck className="w-4 h-4 text-pink-400" />
              )}
            </div>
            <span className="text-base font-bold tracking-tight text-white truncate font-display">
              {brandName}
            </span>
          </button>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
          {sidebarItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`w-full min-h-[42px] px-3 rounded-xl text-xs font-medium flex items-center justify-between gap-2 transition-all ${
                  active
                    ? item.adminOnly
                      ? 'bg-gradient-to-r from-amber-500/20 to-pink-500/20 border border-amber-400/40 text-amber-200 font-semibold'
                      : 'bg-gradient-to-r from-violet-600/25 to-pink-500/20 border border-purple-500/40 text-white font-semibold'
                    : item.adminOnly
                      ? 'text-amber-300/80 hover:bg-amber-500/10 hover:text-amber-200 border border-transparent'
                      : 'text-slate-400 hover:bg-white/[0.04] hover:text-white border border-transparent'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-pink-400' : ''}`} />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.badge && item.badge > 0 ? (
                  <span className="text-[11px] font-mono-num text-pink-300 font-semibold">
                    {item.badge}
                  </span>
                ) : null}
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-white/10 space-y-2">
          <div className="flex items-center gap-1 p-1 rounded-xl bg-[#09090F] border border-white/10">
            <Globe className="w-3.5 h-3.5 text-purple-400 ml-1.5 shrink-0" />
            <button
              type="button"
              onClick={() => handleSetLanguage('en')}
              className={`flex-1 min-h-[32px] rounded-lg text-[11px] font-medium ${
                lang === 'en' ? 'bg-gradient-to-r from-violet-600 to-pink-500 text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              EN
            </button>
            <button
              type="button"
              onClick={() => handleSetLanguage('am')}
              className={`flex-1 min-h-[32px] rounded-lg text-[11px] font-medium ${
                lang === 'am' ? 'bg-gradient-to-r from-violet-600 to-pink-500 text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              አማ
            </button>
          </div>
          {!fbUser && (
            <button
              type="button"
              onClick={() => setActiveTab('auth')}
              className="w-full min-h-[40px] rounded-xl bg-gradient-to-r from-violet-600 to-pink-500 text-white text-xs font-semibold hover:opacity-95"
            >
              {t.nav.signIn}
            </button>
          )}
        </div>
      </aside>

      {/* Main Content Shell */}
      <div className="flex-1 md:pl-60 flex flex-col min-w-0">
        {/* Compact Top Header */}
        <header className="sticky top-0 z-30 h-14 bg-[#09090F]/90 backdrop-blur-md border-b border-white/10">
          <div className="max-w-7xl mx-auto px-3 sm:px-6 h-full flex items-center justify-between gap-4">
            {/* Mobile Brand + Desktop Tagline */}
            <div className="flex items-center gap-2.5 min-w-0">
              <button
                type="button"
                onClick={() => setActiveTab(fbUser ? 'dashboard' : 'services')}
                className="md:hidden flex items-center gap-2 shrink-0"
              >
                <div className="w-7 h-7 rounded-lg overflow-hidden border border-purple-400/30 bg-[#141422] flex items-center justify-center">
                  {!logoImgError ? (
                    <img
                      src={logoSrc}
                      alt={brandName}
                      referrerPolicy="no-referrer"
                      onError={() => setLogoImgError(true)}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <ShieldCheck className="w-3.5 h-3.5 text-pink-400" />
                  )}
                </div>
                <span className="text-base font-bold text-white font-display">{brandName}</span>
              </button>
              <span className="hidden md:inline text-xs text-slate-400 truncate">{t.tagline}</span>
            </div>

            {/* Right Controls */}
            <div className="flex items-center gap-2 shrink-0">
              <div className="md:hidden flex items-center gap-1 p-0.5 rounded-lg bg-[#11111B] border border-white/10">
                <button
                  type="button"
                  onClick={() => handleSetLanguage('en')}
                  className={`px-2 py-1 rounded text-[11px] font-medium ${
                    lang === 'en' ? 'bg-gradient-to-r from-violet-600 to-pink-500 text-white' : 'text-slate-400'
                  }`}
                >
                  EN
                </button>
                <button
                  type="button"
                  onClick={() => handleSetLanguage('am')}
                  className={`px-2 py-1 rounded text-[11px] font-medium ${
                    lang === 'am' ? 'bg-gradient-to-r from-violet-600 to-pink-500 text-white' : 'text-slate-400'
                  }`}
                >
                  አማ
                </button>
              </div>

              {isAdmin && (
                <button
                  type="button"
                  onClick={() => setActiveTab('admin')}
                  className="md:hidden px-2.5 min-h-[36px] rounded-xl bg-amber-500/15 border border-amber-400/40 text-amber-200 text-[11px] font-semibold"
                >
                  {t.nav.admin}
                </button>
              )}

              {fbUser ? (
                <button
                  type="button"
                  onClick={() => setActiveTab('profile')}
                  className="px-3 py-1.5 min-h-[38px] rounded-xl bg-[#11111B] border border-white/15 text-xs font-medium text-white hover:border-purple-400/50 transition-colors whitespace-nowrap flex items-center gap-2"
                >
                  <UserIcon className="w-3.5 h-3.5 text-pink-400 shrink-0" />
                  <span className="truncate max-w-[110px] sm:max-w-[160px]">{userProfile?.name || t.nav.profile}</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setActiveTab('auth')}
                  className="px-3.5 py-1.5 min-h-[38px] rounded-xl bg-gradient-to-r from-violet-600 to-pink-500 text-white text-xs font-semibold hover:opacity-95 whitespace-nowrap"
                >
                  {t.nav.signIn}
                </button>
              )}
            </div>
          </div>
        </header>

        {/* Banned User Lock Banner */}
        {userProfile?.status === 'banned' && (
          <div className="max-w-7xl w-full mx-auto px-3 sm:px-6 pt-4">
            <div className="p-4 rounded-2xl bg-red-500/15 border border-red-500/40 flex items-start gap-3 text-xs text-red-100">
              <ShieldAlert className="w-5 h-5 text-red-400 shrink-0" />
              <p className="font-medium">{t.dashboard.bannedBanner}</p>
            </div>
          </div>
        )}

        {/* Main Workspace Container */}
        <main className="flex-1 max-w-7xl w-full mx-auto px-3 sm:px-6 py-5 sm:py-6 space-y-8">
          {/* Guest Hero on Services View */}
          {!fbUser && activeTab === 'services' && (
            <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch bg-[#11111B] border border-white/10 rounded-3xl overflow-hidden shadow-[0_24px_70px_-20px_rgba(168,85,247,0.2)]">
              <div className="lg:col-span-6 p-6 sm:p-8 flex flex-col justify-center space-y-5">
                <h1 className="text-2xl sm:text-4xl font-semibold text-white leading-tight text-balance">
                  {t.heroTitle}
                </h1>
                <p className="text-sm text-slate-300 leading-relaxed max-w-xl">{t.heroSubtitle}</p>
                <div className="flex flex-wrap gap-3 pt-1">
                  <button
                    type="button"
                    onClick={() => setActiveTab('auth')}
                    className="px-5 py-3 min-h-[46px] rounded-2xl bg-gradient-to-r from-violet-600 to-pink-500 text-white font-semibold text-sm hover:opacity-95 transition-opacity shadow-lg shadow-purple-500/25"
                  >
                    {t.nav.getStarted}
                  </button>
                  <button
                    type="button"
                    onClick={() => openLegalPage('about')}
                    className="px-4 py-3 min-h-[46px] rounded-2xl bg-white/5 border border-white/15 text-slate-200 font-medium text-sm hover:bg-white/10 transition-colors"
                  >
                    {t.legal.pages.about}
                  </button>
                </div>
              </div>
              <div className="lg:col-span-6 relative min-h-[220px] bg-[#09090F]">
                {!heroImgError ? (
                  <img
                    src={HERO_IMAGE}
                    alt="BOOSTORA creator studio desk"
                    referrerPolicy="no-referrer"
                    onError={() => setHeroImgError(true)}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-purple-950/60 via-[#11111B] to-pink-950/40 p-8">
                    <Briefcase className="w-12 h-12 text-pink-400/70" />
                  </div>
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-[#11111B] via-transparent to-transparent lg:bg-gradient-to-r lg:from-[#11111B]/80 lg:via-transparent" />
              </div>
            </section>
          )}

          {activeTab === 'services' && (
            <MarketplaceView
              lang={lang}
              platforms={platforms}
              categories={categories}
              services={services}
              user={userProfile}
              wallet={wallet}
              publicSettings={publicSettings}
              isAdmin={isAdmin}
              onInitializeCatalog={
                isAdmin && adminUser
                  ? async () => {
                      await seedDefaultCatalogAndSettings(adminUser.uid, adminUser.roleId);
                      await refreshAll();
                    }
                  : undefined
              }
              onOrderPlaced={refreshAll}
              onRequireAuth={() => setActiveTab('auth')}
              onGoToWallet={() => setActiveTab('wallet')}
            />
          )}

          {activeTab === 'dashboard' && userProfile && (
            <DashboardView
              lang={lang}
              user={userProfile}
              wallet={wallet}
              orders={orders}
              ledger={ledger}
              announcements={announcements}
              notifications={notifications}
              publicSettings={publicSettings}
              onNavigate={(tab) => setActiveTab(tab)}
            />
          )}

          {activeTab === 'orders' && userProfile && (
            <OrdersView lang={lang} uid={userProfile.uid} orders={orders} onRefresh={refreshAll} />
          )}

          {activeTab === 'wallet' && userProfile && (
            <WalletDepositsView
              lang={lang}
              user={userProfile}
              wallet={wallet}
              deposits={deposits}
              ledger={ledger}
              paymentSettings={paymentSettings}
              publicSettings={publicSettings}
              onRefresh={refreshAll}
            />
          )}

          {activeTab === 'support' && userProfile && (
            <ReferralsSupportView
              lang={lang}
              user={userProfile}
              notifications={notifications}
              referrals={referrals}
              rewards={rewards}
              referralSettings={referralSettings}
              tickets={tickets}
              legalSettings={legalSettings}
              onRefresh={refreshAll}
              onOpenLegalCenter={(page) => openLegalPage(page || 'faq')}
            />
          )}

          {activeTab === 'legal' && (
            <LegalPagesView
              lang={lang}
              activePage={legalPage}
              legalSettings={legalSettings}
              brandName={brandName}
              isSignedIn={Boolean(fbUser)}
              onSelectPage={setLegalPage}
              onOpenSupportTicket={() => setActiveTab('support')}
            />
          )}

          {activeTab === 'profile' && userProfile && fbUser && (
            <ProfileView
              lang={lang}
              user={userProfile}
              emailVerified={fbUser.emailVerified}
              isAdmin={isAdmin}
              adminRole={adminUser?.roleId}
              legalSettings={legalSettings}
              onChangeLang={handleSetLanguage}
              onRefresh={refreshAll}
              onOpenLegalPage={openLegalPage}
              onOpenAdminPanel={isAdmin ? () => setActiveTab('admin') : undefined}
            />
          )}

          {activeTab === 'admin' && (
            isAdmin && fbUser ? (
              <AdminPanel
                lang={lang}
                currentUid={fbUser.uid}
                emailVerified={fbUser.emailVerified}
                adminUser={adminUser}
                platforms={platforms}
                categories={categories}
                services={services}
                announcements={announcements}
                publicSettings={publicSettings}
                paymentSettings={paymentSettings}
                referralSettings={referralSettings}
                legalSettings={legalSettings}
                onRefreshGlobal={refreshAll}
              />
            ) : (
              <div className="max-w-lg mx-auto bg-[#11111B] border border-red-500/30 rounded-2xl p-6 text-center space-y-3">
                <Lock className="w-8 h-8 text-red-400 mx-auto" />
                <h2 className="text-lg font-semibold text-white">{t.admin.accessDeniedTitle}</h2>
                <p className="text-xs text-slate-400">{t.admin.accessDeniedBody}</p>
              </div>
            )
          )}
        </main>

        {/* Global Footer with Part 1 Legal & About Links */}
        <footer className="border-t border-white/10 bg-[#0B0B13] mt-auto">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs font-semibold text-white">{brandName}</div>
              <nav aria-label="Footer legal links" className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-slate-400">
                {(
                  [
                    'about',
                    'terms',
                    'privacy',
                    'refund',
                    'payment',
                    'disclaimer',
                    'legalInfo',
                    'faq',
                    'contact',
                  ] as LegalPageKey[]
                ).map((key) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => openLegalPage(key)}
                    className="hover:text-pink-300 transition-colors"
                  >
                    {t.legal.pages[key]}
                  </button>
                ))}
              </nav>
            </div>
            <p className="text-[11px] text-slate-500 leading-relaxed">{t.complianceNote}</p>
          </div>
        </footer>
      </div>

      {/* Legal Re-Consent Modal when Terms or Privacy Version Increments */}
      {needsReconsent && userProfile && (
        <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="w-full sm:max-w-xl max-h-[90dvh] overflow-y-auto bg-[#11111B] border border-purple-500/40 rounded-t-3xl sm:rounded-3xl p-5 sm:p-6 space-y-4">
            <div className="space-y-1">
              <h2 className="text-base font-semibold text-white">{t.legal.reconsentTitle}</h2>
              <p className="text-xs text-slate-400">{t.legal.reconsentBody}</p>
            </div>

            <div className="space-y-3 text-xs text-slate-300 bg-[#09090F] border border-white/10 rounded-2xl p-4 max-h-60 overflow-y-auto">
              <div>
                <div className="font-semibold text-purple-300 mb-1">
                  {t.legal.pages.terms} (v{effectiveLegal.termsVersion || 1})
                </div>
                <p className="whitespace-pre-wrap leading-relaxed">
                  {lang === 'am' ? effectiveLegal.termsAm : effectiveLegal.termsEn}
                </p>
              </div>
              <div className="pt-3 border-t border-white/10">
                <div className="font-semibold text-pink-300 mb-1">
                  {t.legal.pages.privacy} (v{effectiveLegal.privacyVersion || 1})
                </div>
                <p className="whitespace-pre-wrap leading-relaxed">
                  {lang === 'am' ? effectiveLegal.privacyAm : effectiveLegal.privacyEn}
                </p>
              </div>
            </div>

            <button
              type="button"
              disabled={acceptingReconsent}
              onClick={async () => {
                setAcceptingReconsent(true);
                try {
                  await recordLegalAcceptance({
                    uid: userProfile.uid,
                    termsVersion: effectiveLegal.termsVersion || 1,
                    privacyVersion: effectiveLegal.privacyVersion || 1,
                    source: 'reconsent',
                  });
                  await refreshAll();
                } finally {
                  setAcceptingReconsent(false);
                }
              }}
              className="w-full min-h-[46px] rounded-2xl bg-gradient-to-r from-violet-600 to-pink-500 text-white font-semibold text-xs hover:opacity-95 disabled:opacity-50"
            >
              {acceptingReconsent ? t.common.loading : t.legal.reconsentAccept}
            </button>
          </div>
        </div>
      )}

      {/* Mobile Fixed Bottom Thumb-Zone Navigation Bar (<= 64px height) */}
      <nav className="md:hidden fixed bottom-0 left-0 right-0 z-40 h-16 bg-[#09090F]/95 backdrop-blur-md border-t border-white/10 grid grid-cols-5 items-center px-1">
        <button
          type="button"
          onClick={() => setActiveTab(fbUser ? 'dashboard' : 'auth')}
          className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium ${
            activeTab === 'dashboard' ? 'text-pink-400' : 'text-slate-400'
          }`}
        >
          <LayoutDashboard className="w-5 h-5" />
          <span className="truncate max-w-full px-1">{t.nav.dashboard}</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('services')}
          className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium ${
            activeTab === 'services' ? 'text-pink-400' : 'text-slate-400'
          }`}
        >
          <Briefcase className="w-5 h-5" />
          <span className="truncate max-w-full px-1">{t.nav.services}</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab(fbUser ? 'orders' : 'auth')}
          className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium ${
            activeTab === 'orders' ? 'text-pink-400' : 'text-slate-400'
          }`}
        >
          <ShoppingBag className="w-5 h-5" />
          <span className="truncate max-w-full px-1">{t.nav.orders}</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab(fbUser ? 'wallet' : 'auth')}
          className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium ${
            activeTab === 'wallet' ? 'text-pink-400' : 'text-slate-400'
          }`}
        >
          <WalletIcon className="w-5 h-5" />
          <span className="truncate max-w-full px-1">{t.nav.wallet}</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab(fbUser ? 'support' : 'legal')}
          className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium ${
            activeTab === 'support' || activeTab === 'legal' ? 'text-pink-400' : 'text-slate-400'
          }`}
        >
          <LifeBuoy className="w-5 h-5" />
          <span className="truncate max-w-full px-1">{fbUser ? t.nav.support : t.nav.legal}</span>
        </button>
      </nav>
    </div>
  );
}
