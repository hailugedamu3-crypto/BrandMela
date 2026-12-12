import React, { useState } from 'react';
import { sendEmailVerification, signOut, updatePassword } from 'firebase/auth';
import { AlertCircle, CheckCircle2, FileText, LogOut, Shield, ShieldCheck, Trash2 } from 'lucide-react';
import { auth } from '../firebase.ts';
import { getCopy } from '../i18n/translations.ts';
import { recordLogoutAll, requestAccountDeletion, updateUserProfile } from '../services/firestoreService.ts';
import type { Language, LegalPageKey, LegalSettings, RoleId, UserProfile } from '../types/boostora.ts';
import { formatDateTime, isValidEthiopianPhone } from '../utils/format.ts';

interface ProfileViewProps {
  lang: Language;
  user: UserProfile;
  emailVerified: boolean;
  isAdmin?: boolean;
  adminRole?: RoleId;
  legalSettings?: LegalSettings | null;
  onChangeLang: (lang: Language) => void;
  onRefresh: () => Promise<void>;
  onOpenLegalPage?: (page: LegalPageKey) => void;
  onOpenAdminPanel?: () => void;
}

export const ProfileView: React.FC<ProfileViewProps> = ({
  lang,
  user,
  emailVerified,
  isAdmin = false,
  adminRole,
  legalSettings,
  onChangeLang,
  onRefresh,
  onOpenLegalPage,
  onOpenAdminPanel,
}) => {
  const t = getCopy(lang);
  const [name, setName] = useState(user.name);
  const [phone, setPhone] = useState(user.phone);
  const [notifyInApp, setNotifyInApp] = useState(user.notifyInApp);
  const [notifyEmail, setNotifyEmail] = useState(user.notifyEmail);
  const [notifyTelegram, setNotifyTelegram] = useState(user.notifyTelegram);
  const [newPassword, setNewPassword] = useState('');
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setMessage(null);
    if (!isValidEthiopianPhone(phone)) {
      setError(t.auth.invalidPhone);
      return;
    }
    setSaving(true);
    try {
      await updateUserProfile(user.uid, {
        name: name.trim(),
        phone: phone.trim(),
        language: lang,
        notifyInApp,
        notifyEmail,
        notifyTelegram,
      });
      setMessage(t.profile.savedMsg);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Update failed');
    } finally {
      setSaving(false);
    }
  };

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setMessage(null);
    if (!auth.currentUser || newPassword.length < 8) {
      setError(lang === 'am' ? 'ቢያንስ 8 ፊደላት ያስገቡ።' : 'Password must be at least 8 characters.');
      return;
    }
    try {
      await updatePassword(auth.currentUser, newPassword);
      setNewPassword('');
      setMessage(lang === 'am' ? 'የይለፍ ቃልዎ ተቀይሯል።' : 'Password updated.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Re-sign in recently to update password.');
    }
  };

  const legalPageKeys: LegalPageKey[] = [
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
    <div className="max-w-3xl space-y-6">
      <h2 className="text-2xl font-semibold text-white tracking-tight">{t.profile.title}</h2>

      {!emailVerified && auth.currentUser && (
        <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-xs text-amber-200 space-y-0.5">
            <div className="font-semibold">{t.auth.verifyBannerTitle}</div>
            <div>{t.auth.verifyBannerBody}</div>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={async () => {
                if (auth.currentUser) {
                  await sendEmailVerification(auth.currentUser);
                  setMessage(t.auth.verifySent);
                }
              }}
              className="px-3 py-2 min-h-[38px] rounded-xl bg-amber-500 text-slate-950 font-semibold text-xs whitespace-nowrap"
            >
              {t.auth.resendVerify}
            </button>
            <button
              type="button"
              onClick={async () => {
                await auth.currentUser?.reload();
                await auth.currentUser?.getIdToken(true);
                await onRefresh();
              }}
              className="px-3 py-2 min-h-[38px] rounded-xl border border-amber-400/40 text-amber-200 text-xs whitespace-nowrap"
            >
              {t.auth.refreshVerify}
            </button>
          </div>
        </div>
      )}

      {isAdmin && onOpenAdminPanel && (
        <div className="bg-[#11111B] border border-amber-400/40 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-[0_14px_40px_-20px_rgba(245,158,11,0.3)]">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-amber-200 font-semibold text-sm">
              <ShieldCheck className="w-4 h-4 text-amber-400 shrink-0" />
              <span>{t.nav.adminPanel}</span>
              {adminRole && (
                <span className="px-2 py-0.5 rounded bg-amber-500/20 text-amber-200 text-[10px] font-mono-num">
                  {adminRole}
                </span>
              )}
            </div>
            <p className="text-xs text-slate-300">{t.profile.adminPanelDesc}</p>
          </div>
          <button
            type="button"
            onClick={onOpenAdminPanel}
            className="px-4 py-2.5 min-h-[42px] rounded-xl bg-gradient-to-r from-amber-500 to-pink-500 text-slate-950 font-semibold text-xs whitespace-nowrap hover:opacity-95"
          >
            {t.profile.openAdminPanelBtn}
          </button>
        </div>
      )}

      {message && (
        <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-300 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{message}</span>
        </div>
      )}

      {error && (
        <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-300 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <form onSubmit={handleSaveProfile} className="bg-[#11111B] border border-white/10 rounded-2xl p-5 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs text-slate-300 mb-1.5">{t.auth.nameLabel}</label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full min-h-[44px] px-3 rounded-xl bg-[#09090F] border border-white/10 text-sm text-white focus:outline-none focus:border-purple-500"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-300 mb-1.5">{t.auth.phoneLabel}</label>
            <input
              type="tel"
              required
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="w-full min-h-[44px] px-3 rounded-xl bg-[#09090F] border border-white/10 text-sm text-white focus:outline-none focus:border-purple-500"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs text-slate-300 mb-1.5">{t.profile.languageLabel}</label>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => onChangeLang('en')}
              className={`px-4 min-h-[40px] rounded-xl text-xs font-medium border transition-all ${
                lang === 'en'
                  ? 'bg-gradient-to-r from-violet-600 to-pink-500 text-white border-transparent font-semibold'
                  : 'bg-[#09090F] text-slate-300 border-white/10 hover:border-purple-400/40'
              }`}
            >
              English
            </button>
            <button
              type="button"
              onClick={() => onChangeLang('am')}
              className={`px-4 min-h-[40px] rounded-xl text-xs font-medium border transition-all ${
                lang === 'am'
                  ? 'bg-gradient-to-r from-violet-600 to-pink-500 text-white border-transparent font-semibold'
                  : 'bg-[#09090F] text-slate-300 border-white/10 hover:border-purple-400/40'
              }`}
            >
              አማርኛ
            </button>
          </div>
        </div>

        <div className="space-y-2 pt-2 border-t border-white/10">
          <div className="text-xs font-medium text-slate-300">{t.profile.notificationsLabel}</div>
          <label className="flex items-center gap-2.5 text-xs text-slate-300 cursor-pointer">
            <input type="checkbox" checked={notifyInApp} onChange={(e) => setNotifyInApp(e.target.checked)} className="accent-purple-500" />
            <span>{t.profile.inApp}</span>
          </label>
          <label className="flex items-center gap-2.5 text-xs text-slate-300 cursor-pointer">
            <input type="checkbox" checked={notifyEmail} onChange={(e) => setNotifyEmail(e.target.checked)} className="accent-purple-500" />
            <span>{t.profile.emailNotif}</span>
          </label>
          <label className="flex items-center gap-2.5 text-xs text-slate-400 cursor-pointer">
            <input type="checkbox" checked={notifyTelegram} onChange={(e) => setNotifyTelegram(e.target.checked)} className="accent-purple-500" />
            <span>{t.profile.telegramNotif}</span>
          </label>
        </div>

        <button
          type="submit"
          disabled={saving}
          className="px-5 py-2.5 min-h-[44px] rounded-xl bg-gradient-to-r from-violet-600 to-pink-500 text-white font-semibold text-xs hover:opacity-95 shadow-md shadow-purple-500/20"
        >
          {saving ? t.common.loading : t.profile.saveProfile}
        </button>
      </form>

      {/* Legal Acceptance Record & Quick Links */}
      <div className="bg-[#11111B] border border-white/10 rounded-2xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <FileText className="w-4 h-4 text-pink-400" />
            <h3 className="text-sm font-semibold text-white">{t.legal.centerTitle}</h3>
          </div>
          <div className="text-xs text-slate-400 font-mono-num">
            {t.legal.acceptedVersionLabel}: Terms v{user.acceptedTermsVersion ?? legalSettings?.termsVersion ?? 1} · Privacy v
            {user.acceptedPrivacyVersion ?? legalSettings?.privacyVersion ?? 1}
            {user.acceptedLegalAt ? ` · ${formatDateTime(user.acceptedLegalAt)}` : ''}
          </div>
        </div>
        {onOpenLegalPage && (
          <div className="flex flex-wrap gap-2">
            {legalPageKeys.map((pk) => (
              <button
                key={pk}
                type="button"
                onClick={() => onOpenLegalPage(pk)}
                className="px-3 py-1.5 rounded-lg bg-[#09090F] border border-white/10 text-xs text-slate-300 hover:text-white hover:border-purple-400/50 transition-colors"
              >
                {t.legal.pages[pk]}
              </button>
            ))}
          </div>
        )}
      </div>

      <form onSubmit={handlePasswordChange} className="bg-[#11111B] border border-white/10 rounded-2xl p-5 space-y-3">
        <h3 className="text-base font-semibold text-white">{t.profile.changePasswordTitle}</h3>
        <div className="flex flex-col sm:flex-row gap-2.5">
          <input
            type="password"
            minLength={8}
            required
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            placeholder={t.profile.newPasswordLabel}
            className="flex-1 min-h-[44px] px-3 rounded-xl bg-[#09090F] border border-white/10 text-sm text-white focus:outline-none focus:border-purple-500"
          />
          <button
            type="submit"
            className="px-4 min-h-[44px] rounded-xl bg-white/10 hover:bg-purple-500/20 text-white font-medium text-xs whitespace-nowrap border border-white/10"
          >
            {t.profile.updatePasswordBtn}
          </button>
        </div>
      </form>

      <div className="bg-[#11111B] border border-white/10 rounded-2xl p-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            onClick={() => signOut(auth)}
            className="px-4 py-2.5 min-h-[44px] rounded-xl bg-white/5 border border-white/10 text-slate-200 text-xs font-medium flex items-center gap-1.5 hover:border-purple-400/40"
          >
            <LogOut className="w-4 h-4" />
            <span>{t.profile.logoutBtn}</span>
          </button>
          <button
            type="button"
            onClick={async () => {
              await recordLogoutAll(user.uid);
              await signOut(auth);
            }}
            className="px-4 py-2.5 min-h-[44px] rounded-xl bg-white/5 border border-white/10 text-slate-200 text-xs font-medium flex items-center gap-1.5 hover:border-purple-400/40"
          >
            <Shield className="w-4 h-4" />
            <span>{t.profile.logoutAllBtn}</span>
          </button>
        </div>

        {confirmDelete ? (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-red-300">{t.profile.deleteConfirm}</span>
            <button
              type="button"
              onClick={async () => {
                await requestAccountDeletion(user.uid);
                setConfirmDelete(false);
                setMessage(lang === 'am' ? 'የስረዛ ጥያቄዎ ተመዝግቧል።' : 'Account deletion request recorded.');
                await onRefresh();
              }}
              className="px-3 py-2 rounded-xl bg-red-500 text-white text-xs font-semibold"
            >
              {t.common.confirm}
            </button>
            <button type="button" onClick={() => setConfirmDelete(false)} className="px-3 py-2 rounded-xl border border-white/10 text-xs text-slate-300">
              {t.common.cancel}
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setConfirmDelete(true)}
            disabled={user.status === 'deletion_requested'}
            className="px-4 py-2.5 min-h-[44px] rounded-xl bg-red-500/10 border border-red-500/30 text-red-300 text-xs font-medium flex items-center gap-1.5 disabled:opacity-50"
          >
            <Trash2 className="w-4 h-4" />
            <span>{t.profile.deleteAccountBtn}</span>
          </button>
        )}
      </div>
    </div>
  );
};
