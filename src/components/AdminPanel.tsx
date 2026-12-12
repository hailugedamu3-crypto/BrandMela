import React, { useEffect, useState } from 'react';
import { GoogleAuthProvider, signInWithPopup } from 'firebase/auth';
import QRCode from 'qrcode';
import {
  BarChart3,
  Bell,
  Check,
  Copy,
  CreditCard,
  FileText,
  Gift,
  KeyRound,
  Layers,
  LayoutDashboard,
  LifeBuoy,
  Lock,
  Settings,
  Shield,
  ShieldCheck,
  ShoppingBag,
  UserCog,
  Users,
  Wallet as WalletIcon,
} from 'lucide-react';
import { auth } from '../firebase.ts';
import { getCopy } from '../i18n/translations.ts';
import {
  adminSaveTotpConfig,
  fetchAdminSnapshot,
  type AdminSnapshotData,
} from '../services/firestoreService.ts';
import type {
  AdminUser,
  AnnouncementItem,
  CategoryItem,
  Language,
  LegalSettings,
  PaymentSettings,
  PlatformItem,
  PublicSettings,
  ReferralSettings,
  ServiceItem,
} from '../types/boostora.ts';
import { AdminOperationsViews } from './AdminOperationsViews.tsx';
import { AdminCatalogCouponsView } from './admin/AdminCatalogCouponsView.tsx';
import { AdminContentReportsSecurityView } from './admin/AdminContentReportsSecurityView.tsx';
import { AdminDashboardView } from './admin/AdminDashboardView.tsx';
import { AdminRolesView, AdminUsersView } from './admin/AdminUsersRolesView.tsx';

interface AdminPanelProps {
  lang: Language;
  currentUid: string;
  emailVerified: boolean;
  adminUser: AdminUser | null;
  platforms: PlatformItem[];
  categories: CategoryItem[];
  services: ServiceItem[];
  announcements: AnnouncementItem[];
  publicSettings: PublicSettings | null;
  paymentSettings: PaymentSettings | null;
  referralSettings: ReferralSettings | null;
  legalSettings: LegalSettings | null;
  onRefreshGlobal: () => Promise<void>;
}

export type AdminTab =
  | 'overview'
  | 'users'
  | 'roles'
  | 'catalog'
  | 'orders'
  | 'payments'
  | 'wallets'
  | 'referrals'
  | 'comms'
  | 'support'
  | 'content'
  | 'settings'
  | 'reports'
  | 'security';

export const AdminPanel: React.FC<AdminPanelProps> = ({
  lang,
  currentUid,
  emailVerified,
  adminUser,
  platforms,
  categories,
  services,
  announcements,
  publicSettings,
  paymentSettings,
  referralSettings,
  legalSettings,
  onRefreshGlobal,
}) => {
  const t = getCopy(lang);
  const [tab, setTab] = useState<AdminTab>('overview');
  const [dateRangeDays, setDateRangeDays] = useState<number>(30);
  const [serverSessionStatus, setServerSessionStatus] = useState<'checking' | 'authorized' | 'denied'>('checking');
  const [pinConfigured, setPinConfigured] = useState<boolean>(false);
  const [unlockMethod, setUnlockMethod] = useState<'google' | 'pin' | 'totp' | null>(null);
  const [mfaVerified, setMfaVerified] = useState<boolean>(false);
  const [pinInput, setPinInput] = useState('');
  const [pinConfirm, setPinConfirm] = useState('');
  const [pinBusy, setPinBusy] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [showAuthenticator, setShowAuthenticator] = useState(false);
  const [mfaSetupData, setMfaSetupData] = useState<{
    manualKey: string;
    otpauthUri: string;
    sealedSecret: string;
    qrDataUrl: string;
  } | null>(null);
  const [mfaCode, setMfaCode] = useState('');
  const [mfaError, setMfaError] = useState<string | null>(null);
  const [keyCopied, setKeyCopied] = useState(false);

  const [loading, setLoading] = useState(false);
  const [snapshot, setSnapshot] = useState<AdminSnapshotData>({
    users: [],
    admins: [],
    roles: [],
    wallets: [],
    orders: [],
    deposits: [],
    ledger: [],
    coupons: [],
    tickets: [],
    reports: [],
    referrals: [],
    rewards: [],
    auditLogs: [],
    contentVersions: [],
    legalAcceptances: [],
    notificationTemplates: [],
    scheduledNotifications: [],
    quickReplies: [],
    loginEvents: [],
    userSessions: [],
    blockedTargets: [],
  });

  const loadSnapshot = async () => {
    setLoading(true);
    try {
      const snap = await fetchAdminSnapshot();
      setSnapshot(snap);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let active = true;
    const verifyServerAdmin = async () => {
      if (!emailVerified || !adminUser || !adminUser.isActive) {
        if (active) setServerSessionStatus('denied');
        return;
      }
      try {
        const token = await auth.currentUser?.getIdToken();
        if (!token) {
          if (active) setServerSessionStatus('denied');
          return;
        }
        const res = await fetch('/api/admin/session', {
          method: 'GET',
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!res.ok) {
          if (active) setServerSessionStatus('denied');
          return;
        }
        const sessionData = (await res.json()) as {
          ok?: boolean;
          googleVerified?: boolean;
          pinConfigured?: boolean;
        };
        if (active) {
          setPinConfigured(Boolean(sessionData.pinConfigured));
          setServerSessionStatus('authorized');
          if (sessionData.googleVerified) {
            setUnlockMethod('google');
            setMfaVerified(true);
          }
        }
      } catch {
        if (active) setServerSessionStatus('denied');
      }
    };
    void verifyServerAdmin();
    return () => {
      active = false;
    };
  }, [emailVerified, adminUser]);

  useEffect(() => {
    if (emailVerified && adminUser && adminUser.isActive && serverSessionStatus === 'authorized' && mfaVerified) {
      void loadSnapshot();
    }
  }, [emailVerified, adminUser, serverSessionStatus, mfaVerified]);

  const refreshAllAdmin = async () => {
    await loadSnapshot();
    await onRefreshGlobal();
  };

  // Strict 403 Gate if email is unverified, not an active admin, or denied by server
  if (!emailVerified || !adminUser || !adminUser.isActive || serverSessionStatus === 'denied') {
    return (
      <div className="max-w-lg mx-auto bg-[#11111B] border border-red-500/30 rounded-2xl p-6 text-center space-y-3">
        <Lock className="w-8 h-8 text-red-400 mx-auto" />
        <h2 className="text-lg font-semibold text-white">{t.admin.accessDeniedTitle}</h2>
        <p className="text-xs text-slate-400">{t.admin.accessDeniedBody}</p>
      </div>
    );
  }

  if (serverSessionStatus === 'checking') {
    return (
      <div className="max-w-lg mx-auto bg-[#11111B] border border-white/10 rounded-2xl p-6 text-center text-xs text-slate-300">
        {t.common.loading}
      </div>
    );
  }

  // Admin Verification Gate (Google Email direct pass, Server Admin PIN, or Authenticator 2FA)
  if (!mfaVerified) {
    const unlockWithGoogle = async () => {
      setMfaError(null);
      setGoogleBusy(true);
      try {
        const provider = new GoogleAuthProvider();
        provider.setCustomParameters({ login_hint: adminUser.email, prompt: 'select_account' });
        const cred = await signInWithPopup(auth, provider);
        if ((cred.user.email || '').toLowerCase() !== adminUser.email.toLowerCase()) {
          setMfaError(t.admin.googleMismatchError);
          return;
        }
        const freshToken = await cred.user.getIdToken(true);
        const res = await fetch('/api/admin/session', {
          method: 'GET',
          headers: { Authorization: `Bearer ${freshToken}` },
        });
        const data = (await res.json()) as { ok?: boolean; googleVerified?: boolean; error?: string };
        if (!res.ok || !data.googleVerified) {
          setMfaError(data.error || t.admin.accessDeniedTitle);
          return;
        }
        setUnlockMethod('google');
        setMfaVerified(true);
      } catch (err) {
        setMfaError(err instanceof Error ? err.message : 'Google verification failed');
      } finally {
        setGoogleBusy(false);
      }
    };

    const handleSetOrVerifyPin = async (e: React.FormEvent) => {
      e.preventDefault();
      setMfaError(null);
      if (!pinConfigured) {
        if (pinInput.trim().length < 6) {
          setMfaError(t.auth.passwordTooShort);
          return;
        }
        if (pinInput.trim() !== pinConfirm.trim()) {
          setMfaError(t.admin.pinMismatch);
          return;
        }
      }
      const token = await auth.currentUser?.getIdToken();
      if (!token) return;
      setPinBusy(true);
      try {
        const endpoint = pinConfigured ? '/api/admin/pin/verify' : '/api/admin/pin/set';
        const res = await fetch(endpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ pin: pinInput.trim() }),
        });
        const data = (await res.json()) as { ok?: boolean; error?: string; code?: string };
        if (!res.ok || !data.ok) {
          if (data.code === 'PIN_ALREADY_SET') {
            setPinConfigured(true);
          }
          setMfaError(data.error || 'PIN verification failed');
          return;
        }
        setPinConfigured(true);
        setUnlockMethod('pin');
        setMfaVerified(true);
      } finally {
        setPinBusy(false);
      }
    };

    const startTotpSetup = async () => {
      setMfaError(null);
      setKeyCopied(false);
      const token = await auth.currentUser?.getIdToken();
      if (!token) return;
      const res = await fetch('/api/admin/totp/setup', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = (await res.json()) as {
        ok?: boolean;
        manualKey?: string;
        otpauthUri?: string;
        sealedSecret?: string;
        error?: string;
      };
      if (!res.ok || !data.manualKey || !data.otpauthUri || !data.sealedSecret) {
        setMfaError(data.error || 'Failed to initialize 2FA');
        return;
      }
      const qrDataUrl = await QRCode.toDataURL(data.otpauthUri, { width: 200, margin: 2 });
      setMfaSetupData({
        manualKey: data.manualKey,
        otpauthUri: data.otpauthUri,
        sealedSecret: data.sealedSecret,
        qrDataUrl,
      });
    };

    const verifyTotp = async (e: React.FormEvent) => {
      e.preventDefault();
      setMfaError(null);
      const sealed = mfaSetupData?.sealedSecret || adminUser.totpSecretHash;
      if (!sealed) {
        setMfaError('Initialize authenticator 2FA first.');
        return;
      }
      const token = await auth.currentUser?.getIdToken();
      if (!token) return;
      const res = await fetch('/api/admin/totp/verify', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ code: mfaCode.trim(), sealedSecret: sealed }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string; code?: string };
      if (!res.ok || !data.ok) {
        setMfaError(data.error || 'Invalid 2FA code');
        return;
      }
      if (mfaSetupData?.sealedSecret) {
        await adminSaveTotpConfig(adminUser.uid, mfaSetupData.sealedSecret);
        await onRefreshGlobal();
      }
      setUnlockMethod('totp');
      setMfaVerified(true);
    };

    const copySetupKey = async () => {
      if (!mfaSetupData?.manualKey) return;
      await navigator.clipboard.writeText(mfaSetupData.manualKey);
      setKeyCopied(true);
      setTimeout(() => setKeyCopied(false), 2000);
    };

    return (
      <div className="max-w-md mx-auto bg-[#11111B] border border-purple-500/30 rounded-2xl p-6 space-y-5 shadow-[0_24px_60px_-20px_rgba(168,85,247,0.3)]">
        <div className="flex items-center gap-2.5 text-pink-400">
          <ShieldCheck className="w-5 h-5 shrink-0" />
          <h2 className="text-base font-semibold text-white">{t.admin.mfaRequiredTitle}</h2>
        </div>
        <p className="text-xs text-slate-300 leading-relaxed">{t.admin.mfaRequiredBody}</p>

        {/* Option 1: Unlock directly via authorized Google Email */}
        <button
          type="button"
          disabled={googleBusy}
          onClick={unlockWithGoogle}
          className="w-full min-h-[46px] rounded-xl bg-white text-slate-900 font-semibold text-xs flex items-center justify-center gap-2 hover:bg-slate-100 disabled:opacity-50"
        >
          <span className="font-bold text-violet-600">G</span>
          <span>{googleBusy ? t.common.loading : `${t.admin.unlockWithGoogleBtn} (${adminUser.email})`}</span>
        </button>

        {/* Option 2: Server-verified Admin PIN */}
        <form onSubmit={handleSetOrVerifyPin} className="pt-4 border-t border-white/10 space-y-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-white">
            <KeyRound className="w-4 h-4 text-purple-400" />
            <span>{pinConfigured ? t.admin.pinSectionTitle : t.admin.pinSetupTitle}</span>
          </div>
          {!pinConfigured && (
            <p className="text-[11px] text-slate-400 leading-relaxed">{t.admin.pinSetupHint}</p>
          )}
          <div>
            <label className="block text-xs text-slate-300 mb-1">{t.admin.pinLabel}</label>
            <input
              type="password"
              inputMode="numeric"
              minLength={6}
              maxLength={32}
              required
              value={pinInput}
              onChange={(e) => setPinInput(e.target.value)}
              placeholder="••••••"
              className="w-full min-h-[44px] px-3 rounded-xl bg-[#09090F] border border-white/10 text-sm font-mono-num text-white tracking-widest focus:outline-none focus:border-purple-500"
            />
          </div>
          {!pinConfigured && (
            <div>
              <label className="block text-xs text-slate-300 mb-1">{t.admin.pinConfirmLabel}</label>
              <input
                type="password"
                inputMode="numeric"
                minLength={6}
                maxLength={32}
                required
                value={pinConfirm}
                onChange={(e) => setPinConfirm(e.target.value)}
                placeholder="••••••"
                className="w-full min-h-[44px] px-3 rounded-xl bg-[#09090F] border border-white/10 text-sm font-mono-num text-white tracking-widest focus:outline-none focus:border-purple-500"
              />
            </div>
          )}
          <button
            type="submit"
            disabled={pinBusy}
            className="w-full min-h-[44px] rounded-xl bg-gradient-to-r from-violet-600 to-pink-500 text-white font-semibold text-xs hover:opacity-95 disabled:opacity-50"
          >
            {pinBusy ? t.common.loading : pinConfigured ? t.admin.verifyPinBtn : t.admin.setPinBtn}
          </button>
        </form>

        {mfaError && <p className="text-xs text-red-400 leading-relaxed">{mfaError}</p>}

        {/* Option 3: Optional Authenticator TOTP 2FA */}
        <div className="pt-3 border-t border-white/10 space-y-3">
          <button
            type="button"
            onClick={() => setShowAuthenticator((s) => !s)}
            className="text-[11px] text-slate-400 hover:text-pink-300 underline"
          >
            {t.admin.orAuthenticator}
          </button>

          {showAuthenticator && (
            <div className="space-y-3">
              {(!adminUser.totpEnabled || !adminUser.totpSecretHash) && !mfaSetupData && (
                <button
                  type="button"
                  onClick={startTotpSetup}
                  className="w-full min-h-[42px] rounded-xl bg-white/5 border border-white/15 text-white font-medium text-xs hover:border-purple-400/50"
                >
                  {t.admin.setupMfaBtn}
                </button>
              )}

              {mfaSetupData && (
                <div className="p-4 rounded-xl bg-[#09090F] border border-white/10 space-y-3 text-xs">
                  <div className="flex justify-center">
                    <div className="p-2.5 rounded-xl bg-white">
                      <img src={mfaSetupData.qrDataUrl} alt="Authenticator QR Code" className="w-40 h-40 block" />
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-400">{t.admin.manualSecretLabel}</span>
                      <button
                        type="button"
                        onClick={copySetupKey}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/5 border border-white/10 text-slate-200 hover:border-purple-400/50 text-[11px]"
                      >
                        {keyCopied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                        <span>{keyCopied ? t.admin.keyCopied : t.admin.copyKeyBtn}</span>
                      </button>
                    </div>
                    <div className="font-mono-num text-pink-400 font-semibold break-all select-all p-2 rounded-lg bg-[#11111B] border border-white/5">
                      {mfaSetupData.manualKey}
                    </div>
                  </div>
                  <p className="text-[11px] text-slate-300 leading-relaxed">{t.admin.scanQrHint}</p>
                </div>
              )}

              {(adminUser.totpEnabled || mfaSetupData) && (
                <form onSubmit={verifyTotp} className="space-y-3">
                  <div>
                    <label className="block text-xs text-slate-300 mb-1">{t.admin.codeLabel}</label>
                    <input
                      type="text"
                      inputMode="numeric"
                      pattern="[0-9]{6}"
                      maxLength={6}
                      required
                      value={mfaCode}
                      onChange={(e) => setMfaCode(e.target.value)}
                      placeholder="123456"
                      className="w-full min-h-[44px] px-3 rounded-xl bg-[#09090F] border border-white/10 text-sm font-mono-num text-white tracking-widest focus:outline-none focus:border-purple-500"
                    />
                  </div>
                  <button
                    type="submit"
                    className="w-full min-h-[44px] rounded-xl bg-white/10 border border-white/15 text-white font-semibold text-xs hover:border-purple-400/50"
                  >
                    {t.admin.verifyMfaBtn}
                  </button>
                  {adminUser.totpEnabled && !mfaSetupData && (
                    <button
                      type="button"
                      onClick={startTotpSetup}
                      className="w-full min-h-[38px] rounded-xl bg-white/5 border border-white/10 text-slate-300 hover:text-white text-[11px]"
                    >
                      {t.admin.repairMfaBtn}
                    </button>
                  )}
                </form>
              )}
            </div>
          )}
        </div>
      </div>
    );
  }

  const navItems: { id: AdminTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'overview', label: t.admin.tabs.overview, icon: LayoutDashboard },
    { id: 'users', label: t.admin.tabs.users, icon: Users },
    { id: 'roles', label: t.admin.tabs.roles, icon: UserCog },
    { id: 'catalog', label: t.admin.tabs.catalog, icon: Layers },
    { id: 'orders', label: t.admin.tabs.orders, icon: ShoppingBag },
    { id: 'payments', label: t.admin.tabs.payments, icon: CreditCard },
    { id: 'wallets', label: t.admin.tabs.wallets, icon: WalletIcon },
    { id: 'referrals', label: t.admin.tabs.referrals, icon: Gift },
    { id: 'comms', label: t.admin.tabs.comms, icon: Bell },
    { id: 'support', label: t.admin.tabs.support, icon: LifeBuoy },
    { id: 'content', label: t.admin.tabs.content, icon: FileText },
    { id: 'settings', label: t.admin.tabs.settings, icon: Settings },
    { id: 'reports', label: t.admin.tabs.reports, icon: BarChart3 },
    { id: 'security', label: t.admin.tabs.security, icon: Shield },
  ];

  return (
    <div className="space-y-5">
      {/* Admin Header */}
      <div className="no-print flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-white/10">
        <div>
          <div className="text-xs text-pink-400 font-medium">
            Private Admin Console · Role: {adminUser.roleId} ·{' '}
            {unlockMethod === 'google'
              ? 'Google Verified'
              : unlockMethod === 'pin'
                ? 'Admin PIN Verified'
                : '2FA Verified'}
          </div>
          <h2 className="text-2xl font-semibold text-white">BOOSTORA Governance & Operations</h2>
        </div>
        <button
          type="button"
          onClick={loadSnapshot}
          className="px-4 min-h-[40px] rounded-xl bg-white/5 border border-white/15 text-xs text-white hover:border-purple-400/50 self-start sm:self-auto"
        >
          {loading ? t.common.loading : 'Refresh Live Data'}
        </button>
      </div>

      {/* Mobile Module Strip (< lg) */}
      <div className="no-print lg:hidden flex items-center gap-1.5 overflow-x-auto pb-1">
        {navItems.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`px-3 min-h-[38px] rounded-xl text-xs whitespace-nowrap shrink-0 border flex items-center gap-1.5 ${
              tab === id
                ? 'bg-gradient-to-r from-violet-600 to-pink-500 text-white border-transparent font-semibold'
                : 'bg-[#11111B] text-slate-300 border-white/10'
            }`}
          >
            <Icon className="w-3.5 h-3.5" />
            <span>{label}</span>
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Desktop Admin Sub-Rail */}
        <aside className="no-print hidden lg:flex lg:col-span-3 xl:col-span-2 flex-col gap-1 bg-[#11111B] border border-white/10 rounded-2xl p-2.5 sticky top-20">
          {navItems.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`w-full px-3 min-h-[40px] rounded-xl text-xs font-medium flex items-center gap-2.5 text-left transition-all ${
                tab === id
                  ? 'bg-gradient-to-r from-violet-600 to-pink-500 text-white font-semibold shadow-md shadow-purple-500/20'
                  : 'text-slate-300 hover:bg-white/5 hover:text-white'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span className="truncate">{label}</span>
            </button>
          ))}
        </aside>

        {/* Module Content */}
        <div className="lg:col-span-9 xl:col-span-10 min-w-0">
          {tab === 'overview' && (
            <AdminDashboardView
              users={snapshot.users}
              wallets={snapshot.wallets}
              orders={snapshot.orders}
              deposits={snapshot.deposits}
              tickets={snapshot.tickets}
              reports={snapshot.reports}
              rewards={snapshot.rewards}
              dateRangeDays={dateRangeDays}
              onChangeDateRangeDays={setDateRangeDays}
              onJumpToTab={(target) => setTab(target)}
            />
          )}

          {tab === 'users' && (
            <AdminUsersView
              adminUid={currentUid}
              adminRole={adminUser.roleId}
              users={snapshot.users}
              wallets={snapshot.wallets}
              orders={snapshot.orders}
              deposits={snapshot.deposits}
              ledger={snapshot.ledger}
              loginEvents={snapshot.loginEvents}
              onRefresh={refreshAllAdmin}
            />
          )}

          {tab === 'roles' && (
            <AdminRolesView
              currentUid={currentUid}
              adminUser={adminUser}
              admins={snapshot.admins}
              roles={snapshot.roles}
              onRefresh={refreshAllAdmin}
            />
          )}

          {tab === 'catalog' && (
            <AdminCatalogCouponsView
              adminUid={currentUid}
              adminRole={adminUser.roleId}
              platforms={platforms}
              categories={categories}
              services={services}
              coupons={snapshot.coupons}
              onRefresh={refreshAllAdmin}
            />
          )}

          {(tab === 'orders' ||
            tab === 'payments' ||
            tab === 'wallets' ||
            tab === 'referrals' ||
            tab === 'comms' ||
            tab === 'support') && (
            <AdminOperationsViews
              tab={tab}
              adminUid={currentUid}
              adminRole={adminUser.roleId}
              users={snapshot.users}
              wallets={snapshot.wallets}
              orders={snapshot.orders}
              deposits={snapshot.deposits}
              ledger={snapshot.ledger}
              referrals={snapshot.referrals}
              rewards={snapshot.rewards}
              referralSettings={referralSettings}
              announcements={announcements}
              notificationTemplates={snapshot.notificationTemplates}
              scheduledNotifications={snapshot.scheduledNotifications}
              tickets={snapshot.tickets}
              quickReplies={snapshot.quickReplies}
              reports={snapshot.reports}
              admins={snapshot.admins}
              onRefresh={refreshAllAdmin}
            />
          )}

          {(tab === 'content' || tab === 'settings' || tab === 'reports' || tab === 'security') && (
            <AdminContentReportsSecurityView
              tab={tab}
              currentUid={currentUid}
              adminRole={adminUser.roleId}
              publicSettings={publicSettings}
              paymentSettings={paymentSettings}
              legalSettings={legalSettings}
              users={snapshot.users}
              wallets={snapshot.wallets}
              orders={snapshot.orders}
              deposits={snapshot.deposits}
              ledger={snapshot.ledger}
              referrals={snapshot.referrals}
              rewards={snapshot.rewards}
              auditLogs={snapshot.auditLogs}
              contentVersions={snapshot.contentVersions}
              legalAcceptances={snapshot.legalAcceptances}
              loginEvents={snapshot.loginEvents}
              userSessions={snapshot.userSessions}
              blockedTargets={snapshot.blockedTargets}
              admins={snapshot.admins}
              onRefresh={refreshAllAdmin}
            />
          )}
        </div>
      </div>
    </div>
  );
};
