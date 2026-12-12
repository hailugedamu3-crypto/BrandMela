import React, { useMemo, useState } from 'react';
import {
  Activity,
  Ban,
  CheckCircle2,
  Database,
  Download,
  FileSearch,
  FileText,
  History,
  Printer,
  RotateCcw,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { auth } from '../../firebase.ts';
import { DEFAULT_LEGAL_CONTENT } from '../../services/catalogSeed.ts';
import {
  adminBlockTarget,
  adminRemoveBlockedTarget,
  adminRevokeSession,
  adminSaveLegalWithVersion,
  adminSaveSettingsDoc,
  seedDefaultCatalogAndSettings,
} from '../../services/firestoreService.ts';
import type {
  AdminUser,
  AuditLogItem,
  BlockedTargetItem,
  ContentVersionItem,
  DepositItem,
  LedgerEntry,
  LegalAcceptanceItem,
  LegalPageKey,
  LegalSettings,
  LoginEventItem,
  OrderItem,
  PaymentSettings,
  PublicSettings,
  ReferralItem,
  ReferralRewardItem,
  RoleId,
  UserProfile,
  UserSessionItem,
  Wallet,
} from '../../types/boostora.ts';
import { downloadSafeCsv, formatDateTime, formatEtb, sanitizeExternalUrl } from '../../utils/format.ts';

interface AdminContentReportsSecurityProps {
  tab: 'content' | 'settings' | 'reports' | 'security';
  currentUid: string;
  adminRole: RoleId;
  publicSettings: PublicSettings | null;
  paymentSettings: PaymentSettings | null;
  legalSettings: LegalSettings | null;
  users: UserProfile[];
  wallets: Wallet[];
  orders: OrderItem[];
  deposits: DepositItem[];
  ledger: LedgerEntry[];
  referrals: ReferralItem[];
  rewards: ReferralRewardItem[];
  auditLogs: AuditLogItem[];
  contentVersions: ContentVersionItem[];
  legalAcceptances: LegalAcceptanceItem[];
  loginEvents: LoginEventItem[];
  userSessions: UserSessionItem[];
  blockedTargets: BlockedTargetItem[];
  admins: AdminUser[];
  onRefresh: () => Promise<void>;
}

export const AdminContentReportsSecurityView: React.FC<AdminContentReportsSecurityProps> = ({
  tab,
  currentUid,
  adminRole,
  publicSettings,
  paymentSettings,
  legalSettings,
  users,
  wallets,
  orders,
  deposits,
  ledger,
  referrals,
  rewards,
  auditLogs,
  contentVersions,
  legalAcceptances,
  loginEvents,
  userSessions,
  blockedTargets,
  admins,
  onRefresh,
}) => {
  const isSuper = adminRole === 'super_admin';
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const runAction = async (fn: () => Promise<void>, okText: string) => {
    setError(null);
    setFeedback(null);
    try {
      await fn();
      setFeedback(okText);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Action failed');
    }
  };

  // --- CONTENT CMS STATE ---
  const [cmsPage, setCmsPage] = useState<LegalPageKey>('about');
  const [cmsDraft, setCmsDraft] = useState<LegalSettings>(() => ({
    id: 'legal',
    ...(legalSettings || DEFAULT_LEGAL_CONTENT),
  }));
  const [bumpTerms, setBumpTerms] = useState(false);
  const [bumpPrivacy, setBumpPrivacy] = useState(false);
  const [cmsSummary, setCmsSummary] = useState('');

  // --- SETTINGS STATE ---
  const [telebirrNumber, setTelebirrNumber] = useState(paymentSettings?.telebirrAccountNumber || '');
  const [telebirrName, setTelebirrName] = useState(paymentSettings?.telebirrAccountName || '');
  const [telebirrEnabled, setTelebirrEnabled] = useState(paymentSettings?.telebirrEnabled ?? true);
  const [cbeNumber, setCbeNumber] = useState(paymentSettings?.cbeAccountNumber || '');
  const [cbeName, setCbeName] = useState(paymentSettings?.cbeAccountName || '');
  const [cbeEnabled, setCbeEnabled] = useState(paymentSettings?.cbeEnabled ?? true);

  const [brandName, setBrandName] = useState(publicSettings?.brandName || 'BOOSTORA');
  const [logoUrl, setLogoUrl] = useState(publicSettings?.logoUrl || '');
  const [primaryColor, setPrimaryColor] = useState(publicSettings?.primaryColor || '#7C3AED');
  const [secondaryColor, setSecondaryColor] = useState(publicSettings?.secondaryColor || '#EC4899');
  const [maintenanceMode, setMaintenanceMode] = useState(Boolean(publicSettings?.maintenanceMode));
  const [maintenanceEn, setMaintenanceEn] = useState(publicSettings?.maintenanceMessageEn || '');
  const [maintenanceAm, setMaintenanceAm] = useState(publicSettings?.maintenanceMessageAm || '');
  const [minDepBirr, setMinDepBirr] = useState(String((publicSettings?.minDepositCents ?? 10000) / 100));
  const [maxDepBirr, setMaxDepBirr] = useState(String((publicSettings?.maxDepositCents ?? 50000000) / 100));
  const [minOrderBirr, setMinOrderBirr] = useState(String((publicSettings?.minOrderCents ?? 5000) / 100));
  const [maxOrderBirr, setMaxOrderBirr] = useState(String((publicSettings?.maxOrderCents ?? 50000000) / 100));
  const [depositsEnabled, setDepositsEnabled] = useState(publicSettings?.depositsEnabled ?? true);
  const [ordersEnabled, setOrdersEnabled] = useState(publicSettings?.ordersEnabled ?? true);
  const [referralsEnabled, setReferralsEnabled] = useState(publicSettings?.referralsEnabled ?? true);
  const [couponsEnabled, setCouponsEnabled] = useState(publicSettings?.couponsEnabled ?? true);
  const [registrationEnabled, setRegistrationEnabled] = useState(publicSettings?.registrationEnabled ?? true);

  // --- REPORTS STATE ---
  const [reportType, setReportType] = useState<'sales' | 'deposits' | 'users' | 'referrals'>('sales');
  const [repFrom, setRepFrom] = useState('');
  const [repTo, setRepTo] = useState('');

  // --- SECURITY STATE ---
  const [secSubTab, setSecSubTab] = useState<'audit' | 'logins' | 'sessions' | 'blocklist' | 'backup'>('audit');
  const [auditSearch, setAuditSearch] = useState('');
  const [blockType, setBlockType] = useState<'email' | 'phone' | 'uid'>('email');
  const [blockValue, setBlockValue] = useState('');
  const [blockReason, setBlockReason] = useState('');
  const [healthData, setHealthData] = useState<Record<string, unknown> | null>(null);

  const userByUid = useMemo(() => new Map(users.map((u) => [u.uid, u])), [users]);
  const walletByUid = useMemo(() => new Map(wallets.map((w) => [w.uid, w])), [wallets]);

  const inReportWindow = (ms?: number) => {
    const val = ms ?? 0;
    const from = repFrom ? new Date(`${repFrom}T00:00:00`).getTime() : 0;
    const to = repTo ? new Date(`${repTo}T23:59:59`).getTime() : Date.now() + 86_400_000;
    return val >= (Number.isNaN(from) ? 0 : from) && val <= (Number.isNaN(to) ? Date.now() : to);
  };

  const filteredOrdersRep = useMemo(() => orders.filter((o) => inReportWindow(o.createdAt?.toMillis?.())), [orders, repFrom, repTo]);
  const filteredDepositsRep = useMemo(() => deposits.filter((d) => inReportWindow(d.createdAt?.toMillis?.())), [deposits, repFrom, repTo]);
  const filteredUsersRep = useMemo(() => users.filter((u) => inReportWindow(u.createdAt?.toMillis?.())), [users, repFrom, repTo]);
  const filteredReferralsRep = useMemo(() => referrals.filter((r) => inReportWindow(r.createdAt?.toMillis?.())), [referrals, repFrom, repTo]);

  const pageLabels: [LegalPageKey, string][] = [
    ['about', 'About Us'],
    ['terms', 'Terms of Service'],
    ['privacy', 'Privacy Policy'],
    ['refund', 'Refund Policy'],
    ['payment', 'Payment Policy'],
    ['disclaimer', 'Disclaimer'],
    ['legalInfo', 'Legal Business Info'],
    ['faq', 'FAQ'],
    ['contact', 'Contact Details'],
  ];

  const getFieldPairForPage = (page: LegalPageKey): [keyof LegalSettings, keyof LegalSettings] | null => {
    switch (page) {
      case 'about':
        return ['aboutEn', 'aboutAm'];
      case 'terms':
        return ['termsEn', 'termsAm'];
      case 'privacy':
        return ['privacyEn', 'privacyAm'];
      case 'refund':
        return ['refundEn', 'refundAm'];
      case 'payment':
        return ['paymentPolicyEn', 'paymentPolicyAm'];
      case 'disclaimer':
        return ['disclaimerEn', 'disclaimerAm'];
      case 'faq':
        return ['faqEn', 'faqAm'];
      case 'contact':
        return ['contactEn', 'contactAm'];
      default:
        return null;
    }
  };

  const handleSaveCms = async (e: React.FormEvent) => {
    e.preventDefault();
    await runAction(async () => {
      const updated = await adminSaveLegalWithVersion({
        legal: cmsDraft,
        pageKey: cmsPage,
        bumpTermsVersion: cmsPage === 'terms' && bumpTerms,
        bumpPrivacyVersion: cmsPage === 'privacy' && bumpPrivacy,
        summary: cmsSummary || `Updated ${cmsPage} content`,
        adminUid: currentUid,
        adminRole,
      });
      setCmsDraft(updated);
      setBumpTerms(false);
      setBumpPrivacy(false);
      setCmsSummary('');
    }, 'Content saved and version snapshot recorded');
  };

  return (
    <div className="space-y-5 text-xs">
      {feedback && <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-300">{feedback}</div>}
      {error && <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-red-300">{error}</div>}

      {/* CONTENT & LEGAL CMS */}
      {tab === 'content' && (
        <div className="space-y-5">
          <div className="flex flex-wrap gap-1.5">
            {pageLabels.map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setCmsPage(key)}
                className={`px-3 min-h-[36px] rounded-xl border transition-colors ${
                  cmsPage === key
                    ? 'bg-gradient-to-r from-violet-600 to-pink-500 text-white border-transparent font-semibold'
                    : 'bg-[#11111B] text-slate-300 border-white/10'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <form onSubmit={handleSaveCms} className="lg:col-span-8 bg-[#11111B] border border-white/10 rounded-2xl p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-semibold text-white">
                  <FileText className="w-4 h-4 text-pink-400" />
                  <span>Edit {pageLabels.find(([k]) => k === cmsPage)?.[1]} (EN & AM)</span>
                </div>
                <span className="font-mono-num text-slate-400">
                  Terms v{cmsDraft.termsVersion} · Privacy v{cmsDraft.privacyVersion}
                </span>
              </div>

              {cmsPage === 'legalInfo' && (
                <div className="space-y-3">
                  <p className="text-amber-200 bg-amber-500/10 border border-amber-500/25 rounded-xl p-3">
                    Only enter verified registration details that belong to your business. Leave blank if not yet registered.
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <input
                      placeholder="Registered Business Name"
                      value={cmsDraft.legalBusinessName}
                      onChange={(e) => setCmsDraft({ ...cmsDraft, legalBusinessName: e.target.value })}
                      className="min-h-[40px] px-3 rounded-xl bg-[#09090F] border border-white/10 text-white"
                    />
                    <input
                      placeholder="Business License / Registration Number"
                      value={cmsDraft.legalLicenseNumber}
                      onChange={(e) => setCmsDraft({ ...cmsDraft, legalLicenseNumber: e.target.value })}
                      className="min-h-[40px] px-3 rounded-xl bg-[#09090F] border border-white/10 text-white"
                    />
                    <input
                      placeholder="Tax Identification Number (TIN)"
                      value={cmsDraft.legalTin}
                      onChange={(e) => setCmsDraft({ ...cmsDraft, legalTin: e.target.value })}
                      className="min-h-[40px] px-3 rounded-xl bg-[#09090F] border border-white/10 text-white"
                    />
                    <input
                      placeholder="Registered Business Address"
                      value={cmsDraft.legalAddress}
                      onChange={(e) => setCmsDraft({ ...cmsDraft, legalAddress: e.target.value })}
                      className="min-h-[40px] px-3 rounded-xl bg-[#09090F] border border-white/10 text-white"
                    />
                  </div>
                </div>
              )}

              {cmsPage === 'contact' && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <input
                    placeholder="Support Email"
                    value={cmsDraft.contactEmail}
                    onChange={(e) => setCmsDraft({ ...cmsDraft, contactEmail: e.target.value })}
                    className="min-h-[40px] px-3 rounded-xl bg-[#09090F] border border-white/10 text-white"
                  />
                  <input
                    placeholder="Support Phone"
                    value={cmsDraft.contactPhone}
                    onChange={(e) => setCmsDraft({ ...cmsDraft, contactPhone: e.target.value })}
                    className="min-h-[40px] px-3 rounded-xl bg-[#09090F] border border-white/10 text-white"
                  />
                  <input
                    placeholder="Support Telegram (@...)"
                    value={cmsDraft.contactTelegram}
                    onChange={(e) => setCmsDraft({ ...cmsDraft, contactTelegram: e.target.value })}
                    className="min-h-[40px] px-3 rounded-xl bg-[#09090F] border border-white/10 text-white"
                  />
                </div>
              )}

              {getFieldPairForPage(cmsPage) && (() => {
                const [enKey, amKey] = getFieldPairForPage(cmsPage)!;
                return (
                  <div className="space-y-3">
                    <div>
                      <label className="block text-slate-400 mb-1">English Content</label>
                      <textarea
                        rows={7}
                        value={String(cmsDraft[enKey] || '')}
                        onChange={(e) => setCmsDraft({ ...cmsDraft, [enKey]: e.target.value })}
                        className="w-full p-3 rounded-xl bg-[#09090F] border border-white/10 text-white leading-relaxed"
                      />
                    </div>
                    <div>
                      <label className="block text-slate-400 mb-1">Amharic Content (አማርኛ)</label>
                      <textarea
                        rows={7}
                        value={String(cmsDraft[amKey] || '')}
                        onChange={(e) => setCmsDraft({ ...cmsDraft, [amKey]: e.target.value })}
                        className="w-full p-3 rounded-xl bg-[#09090F] border border-white/10 text-white leading-relaxed"
                      />
                    </div>
                  </div>
                );
              })()}

              {cmsPage === 'terms' && (
                <label className="flex items-center gap-2 text-amber-300 font-medium cursor-pointer">
                  <input type="checkbox" checked={bumpTerms} onChange={(e) => setBumpTerms(e.target.checked)} className="accent-purple-500" />
                  <span>Increment Terms Version (v{cmsDraft.termsVersion} → v{cmsDraft.termsVersion + 1}) & require user re-consent</span>
                </label>
              )}

              {cmsPage === 'privacy' && (
                <label className="flex items-center gap-2 text-amber-300 font-medium cursor-pointer">
                  <input type="checkbox" checked={bumpPrivacy} onChange={(e) => setBumpPrivacy(e.target.checked)} className="accent-purple-500" />
                  <span>Increment Privacy Version (v{cmsDraft.privacyVersion} → v{cmsDraft.privacyVersion + 1}) & require user re-consent</span>
                </label>
              )}

              <div className="flex flex-wrap gap-3 items-center">
                <input
                  type="text"
                  value={cmsSummary}
                  onChange={(e) => setCmsSummary(e.target.value)}
                  placeholder="Version change summary (e.g. Added refund clarification)"
                  className="flex-1 min-w-[200px] min-h-[40px] px-3 rounded-xl bg-[#09090F] border border-white/10 text-white"
                />
                {isSuper && (
                  <button type="submit" className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-violet-600 to-pink-500 text-white font-semibold">
                    Save & Record Version
                  </button>
                )}
              </div>
            </form>

            {/* Version History Panel */}
            <div className="lg:col-span-4 bg-[#11111B] border border-white/10 rounded-2xl p-5 space-y-3">
              <div className="flex items-center gap-2 text-sm font-semibold text-white">
                <History className="w-4 h-4 text-purple-400" />
                <span>Version History ({contentVersions.length})</span>
              </div>
              {contentVersions.length === 0 ? (
                <p className="text-slate-400">No saved revision snapshots yet.</p>
              ) : (
                <div className="divide-y divide-white/10 max-h-[520px] overflow-y-auto">
                  {contentVersions.map((ver) => (
                    <div key={ver.id} className="py-3 space-y-1.5">
                      <div className="flex justify-between items-center">
                        <span className="text-white font-medium">
                          {ver.pageKey} · v{ver.versionNumber}
                        </span>
                        <span className="text-[11px] text-slate-500">{formatDateTime(ver.createdAt)}</span>
                      </div>
                      <p className="text-slate-400">{ver.summary}</p>
                      {isSuper && (
                        <button
                          type="button"
                          onClick={() => {
                            try {
                              const parsed = JSON.parse(ver.snapshotJson) as LegalSettings;
                              setCmsDraft({ ...parsed, id: 'legal' });
                              setFeedback(`Loaded snapshot v${ver.versionNumber} into editor. Click "Save & Record Version" to publish.`);
                            } catch {
                              setError('Corrupt snapshot JSON');
                            }
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/5 border border-white/10 text-pink-300 hover:border-purple-400/50"
                        >
                          <RotateCcw className="w-3 h-3" />
                          <span>Restore into Editor</span>
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* SETTINGS & FEATURE TOGGLES */}
      {tab === 'settings' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                runAction(
                  () =>
                    adminSaveSettingsDoc({
                      docId: 'payments',
                      data: {
                        telebirrEnabled,
                        telebirrAccountNumber: telebirrNumber.trim(),
                        telebirrAccountName: telebirrName.trim(),
                        cbeEnabled,
                        cbeAccountNumber: cbeNumber.trim(),
                        cbeAccountName: cbeName.trim(),
                      },
                      adminUid: currentUid,
                      adminRole,
                      reason: 'Updated Telebirr & CBE payment accounts',
                    }),
                  'Payment accounts saved',
                );
              }}
              className="bg-[#11111B] border border-white/10 rounded-2xl p-5 space-y-3"
            >
              <div className="flex items-center gap-2 text-sm font-semibold text-white">
                <Settings className="w-4 h-4 text-pink-400" />
                <span>Telebirr & CBE Account Configuration</span>
              </div>
              <label className="flex items-center gap-2 text-slate-200">
                <input type="checkbox" checked={telebirrEnabled} onChange={(e) => setTelebirrEnabled(e.target.checked)} className="accent-purple-500" />
                <span>Enable Telebirr Deposits</span>
              </label>
              <input
                placeholder="Telebirr Number (e.g. 0911...)"
                value={telebirrNumber}
                onChange={(e) => setTelebirrNumber(e.target.value)}
                className="w-full min-h-[40px] px-3 rounded-xl bg-[#09090F] border border-white/10 text-white"
              />
              <input
                placeholder="Telebirr Account Name"
                value={telebirrName}
                onChange={(e) => setTelebirrName(e.target.value)}
                className="w-full min-h-[40px] px-3 rounded-xl bg-[#09090F] border border-white/10 text-white"
              />
              <label className="flex items-center gap-2 text-slate-200 pt-2">
                <input type="checkbox" checked={cbeEnabled} onChange={(e) => setCbeEnabled(e.target.checked)} className="accent-purple-500" />
                <span>Enable CBE Deposits</span>
              </label>
              <input
                placeholder="CBE Account Number (e.g. 1000...)"
                value={cbeNumber}
                onChange={(e) => setCbeNumber(e.target.value)}
                className="w-full min-h-[40px] px-3 rounded-xl bg-[#09090F] border border-white/10 text-white"
              />
              <input
                placeholder="CBE Account Name"
                value={cbeName}
                onChange={(e) => setCbeName(e.target.value)}
                className="w-full min-h-[40px] px-3 rounded-xl bg-[#09090F] border border-white/10 text-white"
              />
              {isSuper && (
                <button type="submit" className="px-4 py-2 rounded-xl bg-gradient-to-r from-violet-600 to-pink-500 text-white font-semibold">
                  Save Payment Accounts
                </button>
              )}
            </form>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (logoUrl.trim() && !sanitizeExternalUrl(logoUrl)) {
                  setError('Logo URL must start with https:// or http://');
                  return;
                }
                runAction(
                  () =>
                    adminSaveSettingsDoc({
                      docId: 'public',
                      data: {
                        brandName: brandName.trim() || 'BOOSTORA',
                        logoUrl: logoUrl.trim(),
                        primaryColor,
                        secondaryColor,
                        maintenanceMode,
                        maintenanceMessageEn: maintenanceEn,
                        maintenanceMessageAm: maintenanceAm,
                        minDepositCents: Math.round((Number(minDepBirr) || 100) * 100),
                        maxDepositCents: Math.round((Number(maxDepBirr) || 500000) * 100),
                        minOrderCents: Math.round((Number(minOrderBirr) || 50) * 100),
                        maxOrderCents: Math.round((Number(maxOrderBirr) || 500000) * 100),
                        depositsEnabled,
                        ordersEnabled,
                        referralsEnabled,
                        couponsEnabled,
                        registrationEnabled,
                      },
                      adminUid: currentUid,
                      adminRole,
                      reason: 'Updated branding, colors, limits & feature toggles',
                    }),
                  'Platform settings & feature toggles saved',
                );
              }}
              className="bg-[#11111B] border border-white/10 rounded-2xl p-5 space-y-3"
            >
              <h4 className="text-sm font-semibold text-white">Branding, Colors, Limits & Feature Switches</h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  placeholder="Brand Name"
                  value={brandName}
                  onChange={(e) => setBrandName(e.target.value)}
                  className="min-h-[40px] px-3 rounded-xl bg-[#09090F] border border-white/10 text-white"
                />
                <input
                  type="url"
                  placeholder="Custom Logo URL (https://...)"
                  value={logoUrl}
                  onChange={(e) => setLogoUrl(e.target.value)}
                  className="min-h-[40px] px-3 rounded-xl bg-[#09090F] border border-white/10 text-white"
                />
                <div className="flex items-center gap-2 bg-[#09090F] border border-white/10 rounded-xl px-3 min-h-[40px]">
                  <span className="text-slate-400">Primary:</span>
                  <input type="color" value={primaryColor} onChange={(e) => setPrimaryColor(e.target.value)} />
                  <span className="font-mono-num text-white">{primaryColor}</span>
                </div>
                <div className="flex items-center gap-2 bg-[#09090F] border border-white/10 rounded-xl px-3 min-h-[40px]">
                  <span className="text-slate-400">Secondary:</span>
                  <input type="color" value={secondaryColor} onChange={(e) => setSecondaryColor(e.target.value)} />
                  <span className="font-mono-num text-white">{secondaryColor}</span>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <input
                  type="number"
                  placeholder="Min Dep (ETB)"
                  value={minDepBirr}
                  onChange={(e) => setMinDepBirr(e.target.value)}
                  className="min-h-[38px] px-2.5 rounded-xl bg-[#09090F] border border-white/10 text-white"
                />
                <input
                  type="number"
                  placeholder="Max Dep (ETB)"
                  value={maxDepBirr}
                  onChange={(e) => setMaxDepBirr(e.target.value)}
                  className="min-h-[38px] px-2.5 rounded-xl bg-[#09090F] border border-white/10 text-white"
                />
                <input
                  type="number"
                  placeholder="Min Ord (ETB)"
                  value={minOrderBirr}
                  onChange={(e) => setMinOrderBirr(e.target.value)}
                  className="min-h-[38px] px-2.5 rounded-xl bg-[#09090F] border border-white/10 text-white"
                />
                <input
                  type="number"
                  placeholder="Max Ord (ETB)"
                  value={maxOrderBirr}
                  onChange={(e) => setMaxOrderBirr(e.target.value)}
                  className="min-h-[38px] px-2.5 rounded-xl bg-[#09090F] border border-white/10 text-white"
                />
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 pt-1 text-slate-200">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={depositsEnabled} onChange={(e) => setDepositsEnabled(e.target.checked)} className="accent-purple-500" />
                  <span>Deposits ON</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={ordersEnabled} onChange={(e) => setOrdersEnabled(e.target.checked)} className="accent-purple-500" />
                  <span>Orders ON</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={couponsEnabled} onChange={(e) => setCouponsEnabled(e.target.checked)} className="accent-purple-500" />
                  <span>Coupons ON</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={referralsEnabled} onChange={(e) => setReferralsEnabled(e.target.checked)} className="accent-purple-500" />
                  <span>Referrals ON</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={registrationEnabled} onChange={(e) => setRegistrationEnabled(e.target.checked)} className="accent-purple-500" />
                  <span>Registration ON</span>
                </label>
              </div>

              <label className="flex items-center gap-2 text-amber-300 font-medium pt-1">
                <input type="checkbox" checked={maintenanceMode} onChange={(e) => setMaintenanceMode(e.target.checked)} />
                <span>Enable Maintenance Mode (Admins retain access)</span>
              </label>
              <input
                placeholder="Maintenance Message (English)"
                value={maintenanceEn}
                onChange={(e) => setMaintenanceEn(e.target.value)}
                className="w-full min-h-[38px] px-3 rounded-xl bg-[#09090F] border border-white/10 text-white"
              />
              <input
                placeholder="Maintenance Message (Amharic)"
                value={maintenanceAm}
                onChange={(e) => setMaintenanceAm(e.target.value)}
                className="w-full min-h-[38px] px-3 rounded-xl bg-[#09090F] border border-white/10 text-white"
              />
              {isSuper && (
                <button type="submit" className="px-4 py-2 rounded-xl bg-gradient-to-r from-violet-600 to-pink-500 text-white font-semibold">
                  Save Platform Settings
                </button>
              )}
            </form>
          </div>

          {isSuper && (
            <div className="bg-[#11111B] border border-white/10 rounded-2xl p-5 flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-sm font-semibold text-white">Default Catalog & Legal Content</div>
                <p className="text-slate-400">Seeds or restores the 10 platforms, 5 categories, legitimate services, roles, and bilingual legal pages.</p>
              </div>
              <button
                type="button"
                onClick={() => runAction(() => seedDefaultCatalogAndSettings(currentUid, adminRole), 'Default catalog & settings initialized')}
                className="px-4 py-2.5 rounded-xl bg-white/10 text-white font-semibold shrink-0"
              >
                Initialize Defaults
              </button>
            </div>
          )}
        </div>
      )}

      {/* REPORTS (CSV + PRINTABLE PDF) */}
      {tab === 'reports' && (
        <div className="space-y-4">
          <div className="no-print bg-[#11111B] border border-white/10 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  ['sales', `Sales Report (${filteredOrdersRep.length})`],
                  ['deposits', `Deposits Report (${filteredDepositsRep.length})`],
                  ['users', `Users Report (${filteredUsersRep.length})`],
                  ['referrals', `Referrals Report (${filteredReferralsRep.length})`],
                ] as const
              ).map(([k, label]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setReportType(k)}
                  className={`px-3 py-2 rounded-xl border ${
                    reportType === k
                      ? 'bg-gradient-to-r from-violet-600 to-pink-500 text-white border-transparent font-semibold'
                      : 'bg-[#09090F] text-slate-300 border-white/10'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <input
                type="date"
                value={repFrom}
                onChange={(e) => setRepFrom(e.target.value)}
                className="min-h-[36px] px-2.5 rounded-xl bg-[#09090F] border border-white/10 text-white"
              />
              <span className="text-slate-500">to</span>
              <input
                type="date"
                value={repTo}
                onChange={(e) => setRepTo(e.target.value)}
                className="min-h-[36px] px-2.5 rounded-xl bg-[#09090F] border border-white/10 text-white"
              />
              <button
                type="button"
                onClick={async () => {
                  const token = await auth.currentUser?.getIdToken();
                  if (!token) return;
                  if (reportType === 'sales') {
                    await downloadSafeCsv(
                      token,
                      'boostora-sales-report',
                      ['OrderNumber', 'UID', 'Service', 'Qty', 'DiscountETB', 'TotalETB', 'RefundedETB', 'Status', 'CreatedAt'],
                      filteredOrdersRep.map((o) => [
                        o.orderNumber,
                        o.uid,
                        o.serviceNameEn,
                        o.quantity,
                        ((o.discountCents ?? 0) / 100).toFixed(2),
                        (o.totalCents / 100).toFixed(2),
                        (o.refundedCents / 100).toFixed(2),
                        o.status,
                        formatDateTime(o.createdAt),
                      ]),
                    );
                  } else if (reportType === 'deposits') {
                    await downloadSafeCsv(
                      token,
                      'boostora-deposits-report',
                      ['ID', 'UID', 'Method', 'Reference', 'AmountETB', 'Status', 'CreatedAt'],
                      filteredDepositsRep.map((d) => [
                        d.id,
                        d.uid,
                        d.method,
                        d.reference,
                        (d.amountCents / 100).toFixed(2),
                        d.status,
                        formatDateTime(d.createdAt),
                      ]),
                    );
                  } else if (reportType === 'users') {
                    await downloadSafeCsv(
                      token,
                      'boostora-users-report',
                      ['UID', 'Name', 'Email', 'Phone', 'Status', 'WalletETB', 'CreatedAt'],
                      filteredUsersRep.map((u) => [
                        u.uid,
                        u.name,
                        u.email,
                        u.phone,
                        u.status,
                        ((walletByUid.get(u.uid)?.balanceCents ?? 0) / 100).toFixed(2),
                        formatDateTime(u.createdAt),
                      ]),
                    );
                  } else {
                    await downloadSafeCsv(
                      token,
                      'boostora-referrals-report',
                      ['ID', 'ReferrerUID', 'ReferredUID', 'Code', 'Status', 'CreatedAt'],
                      filteredReferralsRep.map((r) => [
                        r.id,
                        r.referrerUid,
                        r.referredUid,
                        r.codeUsed,
                        r.status,
                        formatDateTime(r.createdAt),
                      ]),
                    );
                  }
                }}
                className="px-3.5 min-h-[38px] rounded-xl bg-white/5 border border-white/10 text-white flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export CSV</span>
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="px-3.5 min-h-[38px] rounded-xl bg-gradient-to-r from-violet-600 to-pink-500 text-white font-semibold flex items-center gap-1.5"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Print / Save PDF</span>
              </button>
            </div>
          </div>

          <div className="print-sheet bg-[#11111B] border border-white/10 rounded-2xl p-5 space-y-4">
            <div className="flex justify-between items-center border-b border-white/10 pb-3">
              <div>
                <h3 className="text-base font-semibold text-white">BOOSTORA {reportType.toUpperCase()} REPORT</h3>
                <div className="text-slate-400">
                  Generated {new Date().toLocaleString()} · Window: {repFrom || 'Start'} to {repTo || 'Now'}
                </div>
              </div>
              <div className="text-right font-mono-num text-pink-300 font-semibold">
                {reportType === 'sales' &&
                  `Net Sales: ${formatEtb(
                    filteredOrdersRep
                      .filter((o) => o.status !== 'rejected' && o.status !== 'cancelled')
                      .reduce((a, o) => a + (o.totalCents - o.refundedCents), 0),
                  )}`}
                {reportType === 'deposits' &&
                  `Approved: ${formatEtb(
                    filteredDepositsRep.filter((d) => d.status === 'approved').reduce((a, d) => a + d.amountCents, 0),
                  )}`}
                {reportType === 'users' && `Total Users: ${filteredUsersRep.length}`}
                {reportType === 'referrals' &&
                  `Approved Rewards: ${formatEtb(rewards.filter((r) => r.status === 'approved').reduce((a, r) => a + r.rewardCents, 0))}`}
              </div>
            </div>

            {reportType === 'sales' && (
              <div className="overflow-x-auto">
                <table className="w-full text-left">
                  <thead className="border-b border-white/10 text-slate-400">
                    <tr>
                      <th className="p-2">Order</th>
                      <th className="p-2">Service</th>
                      <th className="p-2">Status</th>
                      <th className="p-2 text-right">Total</th>
                      <th className="p-2 text-right">Refunded</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/10">
                    {filteredOrdersRep.map((o) => (
                      <tr key={o.id}>
                        <td className="p-2 font-mono-num text-white">{o.orderNumber}</td>
                        <td className="p-2 text-slate-300">{o.serviceNameEn}</td>
                        <td className="p-2 text-slate-300">{o.status}</td>
                        <td className="p-2 text-right tabular-nums text-white">{formatEtb(o.totalCents)}</td>
                        <td className="p-2 text-right tabular-nums text-red-300">{formatEtb(o.refundedCents)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {reportType === 'deposits' && (
              <div className="overflow-x-auto">
                <table className="w-full text-left">
                  <thead className="border-b border-white/10 text-slate-400">
                    <tr>
                      <th className="p-2">Reference</th>
                      <th className="p-2">Method</th>
                      <th className="p-2">User</th>
                      <th className="p-2">Status</th>
                      <th className="p-2 text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/10">
                    {filteredDepositsRep.map((d) => (
                      <tr key={d.id}>
                        <td className="p-2 font-mono-num text-white">{d.reference}</td>
                        <td className="p-2 text-slate-300">{d.method.toUpperCase()}</td>
                        <td className="p-2 text-slate-300">{userByUid.get(d.uid)?.email || d.uid}</td>
                        <td className="p-2 text-slate-300">{d.status}</td>
                        <td className="p-2 text-right tabular-nums text-emerald-400">{formatEtb(d.amountCents)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {reportType === 'users' && (
              <div className="overflow-x-auto">
                <table className="w-full text-left">
                  <thead className="border-b border-white/10 text-slate-400">
                    <tr>
                      <th className="p-2">Name</th>
                      <th className="p-2">Email</th>
                      <th className="p-2">Phone</th>
                      <th className="p-2">Status</th>
                      <th className="p-2 text-right">Wallet</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/10">
                    {filteredUsersRep.map((u) => (
                      <tr key={u.uid}>
                        <td className="p-2 text-white">{u.name}</td>
                        <td className="p-2 text-slate-300">{u.email}</td>
                        <td className="p-2 font-mono-num text-slate-300">{u.phone}</td>
                        <td className="p-2 text-slate-300">{u.status}</td>
                        <td className="p-2 text-right tabular-nums text-pink-300">{formatEtb(walletByUid.get(u.uid)?.balanceCents ?? 0)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {reportType === 'referrals' && (
              <div className="overflow-x-auto">
                <table className="w-full text-left">
                  <thead className="border-b border-white/10 text-slate-400">
                    <tr>
                      <th className="p-2">Referrer</th>
                      <th className="p-2">Referred User</th>
                      <th className="p-2">Code</th>
                      <th className="p-2">Status</th>
                      <th className="p-2 text-right">Date</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/10">
                    {filteredReferralsRep.map((r) => (
                      <tr key={r.id}>
                        <td className="p-2 text-white">{userByUid.get(r.referrerUid)?.email || r.referrerUid}</td>
                        <td className="p-2 text-slate-300">{r.referredName || r.referredUid}</td>
                        <td className="p-2 font-mono-num text-slate-300">{r.codeUsed}</td>
                        <td className="p-2 text-slate-300">{r.status}</td>
                        <td className="p-2 text-right text-slate-400">{formatDateTime(r.createdAt)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* SECURITY, AUDIT, SESSIONS, BLOCKLIST & BACKUPS */}
      {tab === 'security' && (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                ['audit', `Audit Log (${auditLogs.length})`],
                ['logins', `Login History (${loginEvents.length})`],
                ['sessions', `Active Sessions (${userSessions.length})`],
                ['blocklist', `Blocked Targets (${blockedTargets.length})`],
                ['backup', 'Health & Backups'],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                onClick={() => setSecSubTab(k)}
                className={`px-3 py-2 rounded-xl border ${
                  secSubTab === k
                    ? 'bg-gradient-to-r from-violet-600 to-pink-500 text-white border-transparent font-semibold'
                    : 'bg-[#11111B] text-slate-300 border-white/10'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {secSubTab === 'audit' && (
            <div className="space-y-3">
              <div className="flex flex-wrap justify-between gap-2">
                <div className="relative flex-1 max-w-sm">
                  <FileSearch className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="search"
                    value={auditSearch}
                    onChange={(e) => setAuditSearch(e.target.value)}
                    placeholder="Filter immutable audit logs..."
                    className="w-full min-h-[40px] pl-9 pr-3 rounded-xl bg-[#09090F] border border-white/10 text-white"
                  />
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    const token = await auth.currentUser?.getIdToken();
                    if (!token) return;
                    await downloadSafeCsv(
                      token,
                      'boostora-audit-logs',
                      ['Time', 'ActorUID', 'Role', 'Action', 'Collection', 'TargetID', 'Reason'],
                      auditLogs.map((a) => [
                        formatDateTime(a.createdAt),
                        a.actorUid,
                        a.actorRole,
                        a.action,
                        a.targetCollection,
                        a.targetId,
                        a.reason,
                      ]),
                    );
                  }}
                  className="px-3.5 min-h-[40px] rounded-xl bg-white/5 border border-white/10 text-white flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Export Audit CSV</span>
                </button>
              </div>

              <div className="bg-[#11111B] border border-white/10 rounded-2xl divide-y divide-white/10">
                {auditLogs
                  .filter((a) => `${a.action} ${a.actorUid} ${a.targetId} ${a.reason}`.toLowerCase().includes(auditSearch.toLowerCase()))
                  .map((a) => (
                    <div key={a.id} className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div>
                        <div className="text-white font-medium">
                          {a.action} · <span className="text-pink-400">{a.actorRole}</span>
                        </div>
                        <div className="text-slate-400">
                          Target: {a.targetCollection}/{a.targetId} · Reason: {a.reason}
                        </div>
                      </div>
                      <div className="text-slate-500 whitespace-nowrap">{formatDateTime(a.createdAt)}</div>
                    </div>
                  ))}
              </div>
            </div>
          )}

          {secSubTab === 'logins' && (
            <div className="bg-[#11111B] border border-white/10 rounded-2xl divide-y divide-white/10">
              {loginEvents.length === 0 ? (
                <p className="p-5 text-slate-400">No login events recorded yet.</p>
              ) : (
                loginEvents.map((ev) => (
                  <div key={ev.id} className="p-3.5 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="text-white font-medium">
                        {ev.email} · {ev.method} ·{' '}
                        <span className={ev.success ? 'text-emerald-400' : 'text-red-400'}>
                          {ev.success ? 'SUCCESS' : 'FAILED'}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500 truncate max-w-xl">{ev.userAgent}</div>
                    </div>
                    <div className="text-slate-400">{formatDateTime(ev.createdAt)}</div>
                  </div>
                ))
              )}
            </div>
          )}

          {secSubTab === 'sessions' && (
            <div className="space-y-3">
              <p className="text-amber-200 bg-amber-500/10 border border-amber-500/25 rounded-xl p-3">
                Revoking a session marks it inactive in Firestore and signs out the client on next check. Note: Server-side Firebase Auth refresh-token revocation requires Cloud Functions / Firebase Blaze IAM.
              </p>
              <div className="bg-[#11111B] border border-white/10 rounded-2xl divide-y divide-white/10">
                {userSessions.length === 0 ? (
                  <p className="p-5 text-slate-400">No active client sessions tracked yet.</p>
                ) : (
                  userSessions.map((ses) => (
                    <div key={ses.id} className="p-3.5 flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="text-white font-medium">
                          {ses.email} · <span className={ses.isActive ? 'text-emerald-400' : 'text-red-400'}>{ses.isActive ? 'ACTIVE' : 'REVOKED'}</span>
                        </div>
                        <div className="text-[11px] text-slate-400">
                          {ses.deviceLabel} · Last seen: {formatDateTime(ses.lastSeenAt)}
                        </div>
                      </div>
                      {ses.isActive && isSuper && (
                        <button
                          type="button"
                          onClick={() =>
                            runAction(
                              () => adminRevokeSession({ sessionId: ses.id, adminUid: currentUid, adminRole }),
                              'Session revoked',
                            )
                          }
                          className="px-3 py-1.5 rounded-lg bg-red-500/15 border border-red-500/30 text-red-300"
                        >
                          Revoke
                        </button>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {secSubTab === 'blocklist' && (
            <div className="space-y-4">
              {isSuper && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    runAction(async () => {
                      await adminBlockTarget({
                        targetType: blockType,
                        value: blockValue,
                        reason: blockReason,
                        adminUid: currentUid,
                        adminRole,
                      });
                      setBlockValue('');
                      setBlockReason('');
                    }, 'Target added to blocklist');
                  }}
                  className="bg-[#11111B] border border-white/10 rounded-2xl p-4 grid grid-cols-1 sm:grid-cols-4 gap-3"
                >
                  <select
                    value={blockType}
                    onChange={(e) => setBlockType(e.target.value as 'email' | 'phone' | 'uid')}
                    className="min-h-[40px] px-3 rounded-xl bg-[#09090F] border border-white/10 text-white"
                  >
                    <option value="email">Block Email</option>
                    <option value="phone">Block Phone</option>
                    <option value="uid">Block UID</option>
                  </select>
                  <input
                    required
                    placeholder="Email, +2519..., or UID"
                    value={blockValue}
                    onChange={(e) => setBlockValue(e.target.value)}
                    className="min-h-[40px] px-3 rounded-xl bg-[#09090F] border border-white/10 text-white"
                  />
                  <input
                    required
                    placeholder="Reason for blocking..."
                    value={blockReason}
                    onChange={(e) => setBlockReason(e.target.value)}
                    className="min-h-[40px] px-3 rounded-xl bg-[#09090F] border border-white/10 text-white"
                  />
                  <button type="submit" className="px-4 py-2 rounded-xl bg-red-600 text-white font-semibold flex items-center justify-center gap-1.5">
                    <Ban className="w-3.5 h-3.5" />
                    <span>Add Block</span>
                  </button>
                </form>
              )}

              <div className="bg-[#11111B] border border-white/10 rounded-2xl divide-y divide-white/10">
                {blockedTargets.length === 0 ? (
                  <p className="p-5 text-slate-400">No blocked emails, phones, or UIDs.</p>
                ) : (
                  blockedTargets.map((b) => (
                    <div key={b.id} className="p-3.5 flex items-center justify-between gap-3">
                      <div>
                        <div className="text-white font-medium font-mono-num">
                          [{b.targetType.toUpperCase()}] {b.value}
                        </div>
                        <div className="text-slate-400">
                          Reason: {b.reason} · {formatDateTime(b.createdAt)}
                        </div>
                      </div>
                      {isSuper && (
                        <button
                          type="button"
                          onClick={() =>
                            runAction(
                              () => adminRemoveBlockedTarget({ id: b.id, adminUid: currentUid, adminRole }),
                              'Removed from blocklist',
                            )
                          }
                          className="p-2 rounded-lg bg-white/5 text-slate-300 hover:text-white"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {secSubTab === 'backup' && (
            <div className="bg-[#11111B] border border-white/10 rounded-2xl p-5 space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-sm font-semibold text-white">
                  <Activity className="w-4 h-4 text-pink-400" />
                  <span>System Health & Integration Status</span>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    const res = await fetch('/api/health');
                    setHealthData((await res.json()) as Record<string, unknown>);
                  }}
                  className="px-3.5 py-2 rounded-xl bg-gradient-to-r from-violet-600 to-pink-500 text-white font-semibold"
                >
                  Run Health Check
                </button>
              </div>

              {healthData && (
                <pre className="p-4 rounded-xl bg-[#09090F] border border-white/10 text-emerald-300 font-mono-num overflow-x-auto">
                  {JSON.stringify(healthData, null, 2)}
                </pre>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                <div className="p-3.5 rounded-xl bg-[#09090F] border border-white/10 flex items-start gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                  <div>
                    <div className="font-semibold text-white">Firestore Rules & Immutable Records</div>
                    <p className="text-slate-400 mt-0.5">
                      Atomic integer-cent ledger, owner isolation, and append-only audit/ledger/login/legal_acceptances rules active.
                    </p>
                  </div>
                </div>
                <div className="p-3.5 rounded-xl bg-[#09090F] border border-white/10 flex items-start gap-2.5">
                  <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                  <div>
                    <div className="font-semibold text-white">Blocked Integrations (Pending Credentials / Blaze)</div>
                    <p className="text-slate-400 mt-0.5">
                      Official Telebirr/CBE webhooks, Telegram Bot alerts, and automated background scheduled pushes / Auth token revocation await merchant APIs & Cloud Functions.
                    </p>
                  </div>
                </div>
              </div>

              {isSuper && (
                <div className="pt-3 border-t border-white/10 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2 text-slate-300">
                    <Database className="w-4 h-4 text-pink-400" />
                    <span>Export Full JSON Snapshot Backup (Users, Admins, Wallets, Orders, Deposits, Ledger, Legal, Audit)</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const payload = {
                        exportedAt: new Date().toISOString(),
                        users,
                        admins,
                        wallets,
                        orders,
                        deposits,
                        ledger,
                        referrals,
                        rewards,
                        auditLogs,
                        legalAcceptances,
                        contentVersions,
                        blockedTargets,
                        publicSettings,
                        legalSettings,
                      };
                      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
                      const url = URL.createObjectURL(blob);
                      const a = document.createElement('a');
                      a.href = url;
                      a.download = `boostora-backup-${new Date().toISOString().slice(0, 10)}.json`;
                      a.click();
                      URL.revokeObjectURL(url);
                    }}
                    className="px-4 py-2 rounded-xl bg-white/10 text-white font-semibold flex items-center gap-1.5"
                  >
                    <ShieldCheck className="w-4 h-4 text-emerald-400" />
                    <span>Download Backup JSON</span>
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
