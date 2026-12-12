import React, { useMemo, useState } from 'react';
import {
  GoogleAuthProvider,
  createUserWithEmailAndPassword,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
} from 'firebase/auth';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  Gift,
  Globe,
  Loader2,
  Lock,
  Mail,
  Phone,
  ShieldCheck,
  User,
} from 'lucide-react';
import { auth } from '../firebase.ts';
import { getCopy } from '../i18n/translations.ts';
import { checkBlockedTarget, linkReferralByCode, recordLoginEvent } from '../services/firestoreService.ts';
import type { Language, LegalPageKey, LegalSettings, PublicSettings } from '../types/boostora.ts';
import { isValidEthiopianPhone, normalizeEthiopianPhone, sanitizeExternalUrl } from '../utils/format.ts';
import { LegalModalViewer } from './LegalPagesView.tsx';

interface AuthViewProps {
  lang: Language;
  initialReferralCode?: string;
  brandName?: string;
  legalSettings?: LegalSettings | null;
  publicSettings?: PublicSettings | null;
  onChangeLang: (lang: Language) => void;
  onSuccess: (phoneOverride?: string, referralCodeUsed?: string, isRegistration?: boolean) => Promise<void>;
  onBrowseServices?: () => void;
}

type FieldKey = 'name' | 'email' | 'phone' | 'password' | 'confirmPassword' | 'terms';

const BRAND_EMBLEM = '/src/assets/images/boostora_brand_emblem_1797076496570.jpg';

function computePasswordStrength(pw: string): { score: number; level: 'weak' | 'fair' | 'good' | 'strong' } {
  if (!pw) return { score: 0, level: 'weak' };
  let score = 0;
  if (pw.length >= 8) score += 1;
  if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) score += 1;
  if (/\d/.test(pw)) score += 1;
  if (/[^A-Za-z0-9]/.test(pw) && pw.length >= 10) score += 1;
  const level = score <= 1 ? 'weak' : score === 2 ? 'fair' : score === 3 ? 'good' : 'strong';
  return { score, level };
}

export const AuthView: React.FC<AuthViewProps> = ({
  lang,
  initialReferralCode = '',
  brandName = 'BOOSTORA',
  legalSettings,
  publicSettings,
  onChangeLang,
  onSuccess,
  onBrowseServices,
}) => {
  const t = getCopy(lang);
  const [mode, setMode] = useState<'login' | 'register' | 'reset'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [referralCode, setReferralCode] = useState(initialReferralCode);
  const [acceptedTerms, setAcceptedTerms] = useState(false);

  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [legalModalPage, setLegalModalPage] = useState<LegalPageKey | null>(null);
  const [logoError, setLogoError] = useState(false);

  const registrationAllowed = publicSettings?.registrationEnabled !== false;
  const customLogoUrl = sanitizeExternalUrl(publicSettings?.logoUrl || '') || BRAND_EMBLEM;

  const [loading, setLoading] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<FieldKey, string>>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const pwStrength = useMemo(() => computePasswordStrength(password), [password]);

  const strengthLabelMap = {
    weak: t.auth.strengthWeak,
    fair: t.auth.strengthFair,
    good: t.auth.strengthGood,
    strong: t.auth.strengthStrong,
  };

  const strengthColorMap = {
    weak: 'bg-red-500 text-red-400',
    fair: 'bg-amber-500 text-amber-300',
    good: 'bg-violet-400 text-violet-300',
    strong: 'bg-pink-500 text-pink-300',
  };

  const clearFeedback = () => {
    setFieldErrors({});
    setFormError(null);
    setSuccessMsg(null);
  };

  const switchMode = (next: 'login' | 'register' | 'reset') => {
    clearFeedback();
    setMode(next);
  };

  const handleInputFocus = (e: React.FocusEvent<HTMLInputElement>) => {
    const target = e.currentTarget;
    setTimeout(() => {
      target.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 150);
  };

  const validateFields = (): boolean => {
    const nextErrors: Partial<Record<FieldKey, string>> = {};
    const cleanEmail = email.trim().toLowerCase();

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      nextErrors.email = t.auth.invalidEmail;
    }

    if (mode === 'login') {
      if (password.length < 8) {
        nextErrors.password = t.auth.passwordTooShort;
      }
    }

    if (mode === 'register') {
      if (name.trim().length < 2) {
        nextErrors.name = t.auth.invalidName;
      }
      if (!isValidEthiopianPhone(phone)) {
        nextErrors.phone = t.auth.invalidPhone;
      }
      if (password.length < 8) {
        nextErrors.password = t.auth.passwordTooShort;
      }
      if (confirmPassword !== password || !confirmPassword) {
        nextErrors.confirmPassword = t.auth.passwordMismatch;
      }
      if (!acceptedTerms) {
        nextErrors.terms = t.auth.termsRequired;
      }
    }

    setFieldErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setSuccessMsg(null);

    if (!validateFields()) return;
    const normalizedEmail = email.trim().toLowerCase();

    if (mode === 'reset') {
      setLoading(true);
      try {
        await sendPasswordResetEmail(auth, normalizedEmail);
        setSuccessMsg(t.auth.resetSent);
      } catch (err) {
        setFormError(err instanceof Error ? err.message : 'Password reset failed');
      } finally {
        setLoading(false);
      }
      return;
    }

    if (mode === 'register') {
      if (!registrationAllowed) {
        setFormError(t.legal.registrationPaused);
        return;
      }
      setLoading(true);
      try {
        const cred = await createUserWithEmailAndPassword(auth, normalizedEmail, password);
        const blocked = await checkBlockedTarget({
          uid: cred.user.uid,
          email: normalizedEmail,
          phone: normalizeEthiopianPhone(phone),
        });
        if (blocked) {
          await signOut(auth);
          setFormError(t.auth.blockedTarget);
          setLoading(false);
          return;
        }
        await updateProfile(cred.user, { displayName: name.trim() });
        await sendEmailVerification(cred.user).catch(() => undefined);
        if (referralCode.trim()) {
          await linkReferralByCode(cred.user.uid, name.trim(), referralCode.trim());
        }
        await recordLoginEvent({ uid: cred.user.uid, email: normalizedEmail, method: 'password', success: true });
        setSuccessMsg(t.auth.registerSuccess);
        await onSuccess(normalizeEthiopianPhone(phone.trim()), referralCode.trim(), true);
      } catch (err: unknown) {
        const code = (err as { code?: string })?.code || '';
        if (code === 'auth/operation-not-allowed') {
          setFormError(t.auth.providerDisabledHint);
        } else {
          setFormError(err instanceof Error ? err.message : 'Registration failed');
        }
      } finally {
        setLoading(false);
      }
      return;
    }

    // Login with brute-force server rate limiting
    setLoading(true);
    try {
      const rlRes = await fetch('/api/auth/rate-limit/check', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: normalizedEmail }),
      });
      if (rlRes.status === 429) {
        const rlData = (await rlRes.json()) as { retryAfterSec?: number };
        setFormError(`${t.auth.rateLimited} (${Math.ceil((rlData.retryAfterSec || 60) / 60)}m)`);
        setLoading(false);
        return;
      }

      const cred = await signInWithEmailAndPassword(auth, normalizedEmail, password);
      const blocked = await checkBlockedTarget({ uid: cred.user.uid, email: normalizedEmail });
      if (blocked) {
        await signOut(auth);
        setFormError(t.auth.blockedTarget);
        setLoading(false);
        return;
      }
      const idToken = await cred.user.getIdToken();
      await fetch('/api/auth/rate-limit/reset', {
        method: 'POST',
        headers: { Authorization: `Bearer ${idToken}` },
      }).catch(() => undefined);

      await recordLoginEvent({ uid: cred.user.uid, email: normalizedEmail, method: 'password', success: true });
      setSuccessMsg(t.auth.loginSuccess);
      await onSuccess(undefined, undefined, false);
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/operation-not-allowed') {
        setFormError(t.auth.providerDisabledHint);
      } else {
        await fetch('/api/auth/rate-limit/fail', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: normalizedEmail }),
        }).catch(() => undefined);
        setFormError(err instanceof Error ? err.message : 'Sign in failed');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleSignIn = async () => {
    clearFeedback();
    setLoading(true);
    try {
      const provider = new GoogleAuthProvider();
      const cred = await signInWithPopup(auth, provider);
      const blocked = await checkBlockedTarget({ uid: cred.user.uid, email: cred.user.email || undefined });
      if (blocked) {
        await signOut(auth);
        setFormError(t.auth.blockedTarget);
        setLoading(false);
        return;
      }
      await recordLoginEvent({
        uid: cred.user.uid,
        email: cred.user.email || '',
        method: 'google',
        success: true,
      });
      setSuccessMsg(t.auth.loginSuccess);
      await onSuccess('+251900000000', referralCode.trim(), true);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Google Sign-In failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="relative min-h-[100dvh] w-full bg-[#09090F] text-[#F3F4F6] overflow-y-auto flex flex-col">
      {/* Soft ambient purple-to-pink gradient backdrop */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 overflow-hidden"
      >
        <div className="absolute -top-32 -left-24 w-96 h-96 rounded-full bg-purple-600/20 blur-[120px]" />
        <div className="absolute -bottom-32 -right-24 w-96 h-96 rounded-full bg-pink-500/18 blur-[120px]" />
      </div>

      {/* Top Action Strip: Back to Services + Language Switcher */}
      <header className="relative z-10 w-full max-w-5xl mx-auto px-3 sm:px-4 pt-3.5 sm:pt-4 pb-2 flex flex-wrap items-center justify-between gap-2">
        {onBrowseServices ? (
          <button
            type="button"
            onClick={onBrowseServices}
            className="inline-flex items-center gap-1.5 min-h-[40px] px-2.5 sm:px-3 py-2 rounded-xl bg-white/[0.04] border border-white/10 text-[11px] sm:text-xs font-medium text-slate-300 hover:text-white hover:border-white/25 transition-colors whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5 shrink-0" />
            <span>{t.auth.backToCatalog}</span>
          </button>
        ) : (
          <div />
        )}

        <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-[#11111B]/90 border border-white/10 shrink-0">
          <Globe className="w-3.5 h-3.5 text-purple-400 ml-1.5 mr-0.5 shrink-0" />
          <button
            type="button"
            onClick={() => onChangeLang('en')}
            className={`min-h-[34px] px-2.5 rounded-lg text-xs font-medium whitespace-nowrap transition-all ${
              lang === 'en'
                ? 'bg-gradient-to-r from-violet-600 to-pink-500 text-white shadow-sm'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            EN
          </button>
          <button
            type="button"
            onClick={() => onChangeLang('am')}
            className={`min-h-[34px] px-2.5 rounded-lg text-xs font-medium whitespace-nowrap transition-all ${
              lang === 'am'
                ? 'bg-gradient-to-r from-violet-600 to-pink-500 text-white shadow-sm'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            አማ
          </button>
        </div>
      </header>

      {/* Main Centered Auth Experience */}
      <main className="relative z-10 flex-1 flex flex-col justify-start sm:justify-center items-center px-3.5 sm:px-6 pt-3 pb-14">
        <div className="w-full max-w-[440px] space-y-5">
          {/* Logo & Welcome Header */}
          <div className="text-center space-y-2.5">
            <div className="inline-flex items-center justify-center gap-2.5">
              <div className="w-11 h-11 rounded-2xl overflow-hidden border border-purple-400/30 bg-[#141422] shadow-lg shadow-purple-500/20 flex items-center justify-center shrink-0">
                {!logoError ? (
                  <img
                    src={customLogoUrl}
                    alt="BOOSTORA logo"
                    referrerPolicy="no-referrer"
                    onError={() => setLogoError(true)}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <ShieldCheck className="w-5 h-5 text-pink-400" />
                )}
              </div>
              <span className="text-xl font-bold tracking-tight text-white font-display">{brandName}</span>
            </div>

            <div className="space-y-1 px-2">
              <h1 className="text-xl sm:text-2xl font-semibold text-white tracking-tight text-balance">
                {mode === 'reset' ? t.auth.resetTitle : t.auth.welcomeTitle}
              </h1>
              <p className="text-xs sm:text-sm text-slate-400 leading-relaxed">
                {mode === 'reset' ? t.auth.resetSubtitle : t.auth.welcomeSubtitle}
              </p>
            </div>
          </div>

          {/* Auth Card */}
          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            className="bg-[#11111B]/90 backdrop-blur-xl border border-white/10 rounded-3xl p-4 sm:p-6 shadow-[0_24px_70px_-20px_rgba(168,85,247,0.28)] space-y-4"
          >
            {/* Segmented Switcher for Log in / Create account */}
            {mode !== 'reset' && (
              <div className="grid grid-cols-2 gap-1 p-1 rounded-2xl bg-[#09090F] border border-white/10">
                <button
                  type="button"
                  onClick={() => switchMode('login')}
                  className={`min-h-[42px] px-3 rounded-xl text-xs sm:text-sm font-semibold whitespace-nowrap transition-all ${
                    mode === 'login'
                      ? 'bg-gradient-to-r from-violet-600 to-pink-500 text-white shadow-md shadow-purple-500/25'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {t.auth.loginTab}
                </button>
                <button
                  type="button"
                  onClick={() => switchMode('register')}
                  className={`min-h-[42px] px-3 rounded-xl text-xs sm:text-sm font-semibold whitespace-nowrap transition-all ${
                    mode === 'register'
                      ? 'bg-gradient-to-r from-violet-600 to-pink-500 text-white shadow-md shadow-purple-500/25'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {t.auth.registerTab}
                </button>
              </div>
            )}

            {/* Global Form Error & Success Banners */}
            {formError && (
              <div
                role="alert"
                className="flex items-start gap-2.5 p-3 rounded-2xl bg-red-500/10 border border-red-500/30 text-red-200 text-xs leading-relaxed"
              >
                <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                <span>{formError}</span>
              </div>
            )}

            {successMsg && (
              <div
                role="status"
                className="flex items-start gap-2.5 p-3 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-200 text-xs leading-relaxed"
              >
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                <span>{successMsg}</span>
              </div>
            )}

            <AnimatePresence mode="wait">
              <motion.form
                key={mode}
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.16 }}
                onSubmit={handleSubmit}
                noValidate
                className="space-y-3.5"
              >
                {mode === 'register' && (
                  <div>
                    <label htmlFor="auth-name" className="block text-xs font-medium text-slate-300 mb-1.5">
                      {t.auth.nameLabel}
                    </label>
                    <div className="relative">
                      <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="auth-name"
                        type="text"
                        autoComplete="name"
                        maxLength={100}
                        value={name}
                        onFocus={handleInputFocus}
                        onChange={(e) => {
                          setName(e.target.value);
                          if (fieldErrors.name) setFieldErrors((p) => ({ ...p, name: undefined }));
                        }}
                        placeholder="Abebe Kebede"
                        className={`w-full min-h-[46px] pl-10 pr-3.5 rounded-2xl bg-[#09090F] border text-sm text-white placeholder:text-slate-600 focus:outline-none transition-colors ${
                          fieldErrors.name
                            ? 'border-red-500/60 focus:border-red-400'
                            : 'border-white/10 focus:border-purple-500'
                        }`}
                      />
                    </div>
                    {fieldErrors.name && <p className="mt-1.5 text-[11px] text-red-400">{fieldErrors.name}</p>}
                  </div>
                )}

                <div>
                  <label htmlFor="auth-email" className="block text-xs font-medium text-slate-300 mb-1.5">
                    {t.auth.emailLabel}
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="auth-email"
                      type="email"
                      autoComplete="email"
                      inputMode="email"
                      maxLength={160}
                      value={email}
                      onFocus={handleInputFocus}
                      onChange={(e) => {
                        setEmail(e.target.value);
                        if (fieldErrors.email) setFieldErrors((p) => ({ ...p, email: undefined }));
                      }}
                      placeholder="name@example.com"
                      className={`w-full min-h-[46px] pl-10 pr-3.5 rounded-2xl bg-[#09090F] border text-sm text-white placeholder:text-slate-600 focus:outline-none transition-colors ${
                        fieldErrors.email
                          ? 'border-red-500/60 focus:border-red-400'
                          : 'border-white/10 focus:border-purple-500'
                      }`}
                    />
                  </div>
                  {fieldErrors.email && <p className="mt-1.5 text-[11px] text-red-400">{fieldErrors.email}</p>}
                </div>

                {mode === 'register' && (
                  <div>
                    <label htmlFor="auth-phone" className="block text-xs font-medium text-slate-300 mb-1.5">
                      {t.auth.phoneLabel}
                    </label>
                    <div className="relative">
                      <Phone className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="auth-phone"
                        type="tel"
                        autoComplete="tel"
                        inputMode="tel"
                        value={phone}
                        onFocus={handleInputFocus}
                        onChange={(e) => {
                          setPhone(e.target.value);
                          if (fieldErrors.phone) setFieldErrors((p) => ({ ...p, phone: undefined }));
                        }}
                        placeholder="+251911223344"
                        className={`w-full min-h-[46px] pl-10 pr-3.5 rounded-2xl bg-[#09090F] border text-sm text-white font-mono-num placeholder:text-slate-600 focus:outline-none transition-colors ${
                          fieldErrors.phone
                            ? 'border-red-500/60 focus:border-red-400'
                            : 'border-white/10 focus:border-purple-500'
                        }`}
                      />
                    </div>
                    {fieldErrors.phone && <p className="mt-1.5 text-[11px] text-red-400">{fieldErrors.phone}</p>}
                  </div>
                )}

                {mode !== 'reset' && (
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 mb-1.5">
                      <label htmlFor="auth-password" className="block text-xs font-medium text-slate-300">
                        {t.auth.passwordLabel}
                      </label>
                      {mode === 'login' && (
                        <button
                          type="button"
                          onClick={() => switchMode('reset')}
                          className="text-xs font-medium text-pink-400 hover:text-pink-300 whitespace-nowrap py-0.5"
                        >
                          {t.auth.forgotLink}
                        </button>
                      )}
                    </div>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="auth-password"
                        type={showPassword ? 'text' : 'password'}
                        autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                        value={password}
                        onFocus={handleInputFocus}
                        onChange={(e) => {
                          setPassword(e.target.value);
                          if (fieldErrors.password) setFieldErrors((p) => ({ ...p, password: undefined }));
                        }}
                        placeholder="••••••••"
                        className={`w-full min-h-[46px] pl-10 pr-12 rounded-2xl bg-[#09090F] border text-sm text-white placeholder:text-slate-600 focus:outline-none transition-colors ${
                          fieldErrors.password
                            ? 'border-red-500/60 focus:border-red-400'
                            : 'border-white/10 focus:border-purple-500'
                        }`}
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        aria-label={showPassword ? t.auth.hidePassword : t.auth.showPassword}
                        className="absolute right-1 top-1/2 -translate-y-1/2 min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl text-slate-400 hover:text-white transition-colors"
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                    {fieldErrors.password && <p className="mt-1.5 text-[11px] text-red-400">{fieldErrors.password}</p>}

                    {/* Password Strength Indicator on Registration */}
                    {mode === 'register' && password.length > 0 && (
                      <div className="mt-2 space-y-1.5">
                        <div className="grid grid-cols-4 gap-1.5">
                          {[1, 2, 3, 4].map((step) => (
                            <div
                              key={step}
                              className={`h-1.5 rounded-full transition-colors ${
                                pwStrength.score >= step
                                  ? strengthColorMap[pwStrength.level].split(' ')[0]
                                  : 'bg-white/10'
                              }`}
                            />
                          ))}
                        </div>
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="text-slate-400">{t.auth.strengthLabel}</span>
                          <span className={`font-medium ${strengthColorMap[pwStrength.level].split(' ')[1]}`}>
                            {strengthLabelMap[pwStrength.level]}
                          </span>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {mode === 'register' && (
                  <>
                    <div>
                      <label htmlFor="auth-confirm-password" className="block text-xs font-medium text-slate-300 mb-1.5">
                        {t.auth.confirmPasswordLabel}
                      </label>
                      <div className="relative">
                        <ShieldCheck className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          id="auth-confirm-password"
                          type={showConfirmPassword ? 'text' : 'password'}
                          autoComplete="new-password"
                          value={confirmPassword}
                          onFocus={handleInputFocus}
                          onChange={(e) => {
                            setConfirmPassword(e.target.value);
                            if (fieldErrors.confirmPassword) {
                              setFieldErrors((p) => ({ ...p, confirmPassword: undefined }));
                            }
                          }}
                          placeholder="••••••••"
                          className={`w-full min-h-[46px] pl-10 pr-12 rounded-2xl bg-[#09090F] border text-sm text-white placeholder:text-slate-600 focus:outline-none transition-colors ${
                            fieldErrors.confirmPassword
                              ? 'border-red-500/60 focus:border-red-400'
                              : 'border-white/10 focus:border-purple-500'
                          }`}
                        />
                        <button
                          type="button"
                          onClick={() => setShowConfirmPassword((prev) => !prev)}
                          aria-label={showConfirmPassword ? t.auth.hidePassword : t.auth.showPassword}
                          className="absolute right-1 top-1/2 -translate-y-1/2 min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl text-slate-400 hover:text-white transition-colors"
                        >
                          {showConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                      {fieldErrors.confirmPassword && (
                        <p className="mt-1.5 text-[11px] text-red-400">{fieldErrors.confirmPassword}</p>
                      )}
                    </div>

                    <div>
                      <label htmlFor="auth-referral" className="block text-xs font-medium text-slate-300 mb-1.5">
                        {t.auth.referralLabel}
                      </label>
                      <div className="relative">
                        <Gift className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          id="auth-referral"
                          type="text"
                          maxLength={24}
                          value={referralCode}
                          onFocus={handleInputFocus}
                          onChange={(e) => setReferralCode(e.target.value.toUpperCase())}
                          placeholder="BST1234"
                          className="w-full min-h-[46px] pl-10 pr-3.5 rounded-2xl bg-[#09090F] border border-white/10 text-sm text-white uppercase font-mono-num placeholder:text-slate-600 focus:outline-none focus:border-purple-500 transition-colors"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="flex items-start gap-2.5 min-h-[44px] py-1 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={acceptedTerms}
                          onChange={(e) => {
                            setAcceptedTerms(e.target.checked);
                            if (fieldErrors.terms) setFieldErrors((p) => ({ ...p, terms: undefined }));
                          }}
                          className="mt-0.5 w-4 h-4 rounded border-white/20 bg-[#09090F] accent-pink-500 shrink-0"
                        />
                        <span className="text-xs text-slate-300 leading-relaxed">
                          {t.auth.termsPrefix}{' '}
                          <button
                            type="button"
                            onClick={(ev) => {
                              ev.preventDefault();
                              setLegalModalPage('terms');
                            }}
                            className="text-pink-400 hover:text-pink-300 underline font-medium"
                          >
                            {t.legal.pages.terms}
                          </button>{' '}
                          &amp;{' '}
                          <button
                            type="button"
                            onClick={(ev) => {
                              ev.preventDefault();
                              setLegalModalPage('privacy');
                            }}
                            className="text-purple-300 hover:text-purple-200 underline font-medium"
                          >
                            {t.legal.pages.privacy}
                          </button>
                          <span className="text-slate-500 ml-1">
                            (v{legalSettings?.termsVersion || 1} / v{legalSettings?.privacyVersion || 1})
                          </span>
                        </span>
                      </label>
                      {fieldErrors.terms && <p className="mt-1 text-[11px] text-red-400">{fieldErrors.terms}</p>}
                    </div>
                  </>
                )}

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full min-h-[48px] px-4 rounded-2xl bg-gradient-to-r from-violet-600 via-purple-600 to-pink-500 hover:from-violet-500 hover:to-pink-400 text-white font-semibold text-sm shadow-lg shadow-purple-500/25 disabled:opacity-60 transition-all flex items-center justify-center gap-2"
                >
                  {loading && <Loader2 className="w-4 h-4 animate-spin shrink-0" />}
                  <span>
                    {loading
                      ? t.common.loading
                      : mode === 'login'
                        ? t.auth.loginBtn
                        : mode === 'register'
                          ? t.auth.registerBtn
                          : t.auth.resetBtn}
                  </span>
                </button>
              </motion.form>
            </AnimatePresence>

            {mode === 'reset' ? (
              <div className="pt-2 border-t border-white/10">
                <button
                  type="button"
                  onClick={() => switchMode('login')}
                  className="w-full min-h-[44px] rounded-2xl bg-white/[0.04] border border-white/10 text-xs font-medium text-slate-200 hover:bg-white/[0.08] flex items-center justify-center gap-2 transition-colors"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>{t.auth.backToLogin}</span>
                </button>
              </div>
            ) : (
              <>
                <div className="flex items-center gap-3 text-[11px] text-slate-500">
                  <div className="h-px flex-1 bg-white/10" />
                  <span>OR</span>
                  <div className="h-px flex-1 bg-white/10" />
                </div>

                {/* Google Sign-In is genuinely configured in firebase-applet-config.json */}
                <button
                  type="button"
                  disabled={loading}
                  onClick={handleGoogleSignIn}
                  className="w-full min-h-[46px] px-4 rounded-2xl bg-[#181826] border border-white/15 text-white font-medium text-sm hover:border-purple-400/50 hover:bg-[#1E1E30] disabled:opacity-60 transition-colors flex items-center justify-center gap-2.5"
                >
                  <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                    <path
                      fill="#EA4335"
                      d="M12 10.2v3.9h5.5c-.2 1.3-1.5 3.9-5.5 3.9-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.7 3.5 14.6 2.5 12 2.5 6.8 2.5 2.5 6.8 2.5 12s4.3 9.5 9.5 9.5c5.5 0 9.1-3.8 9.1-9.2 0-.6-.1-1.1-.2-1.6H12z"
                    />
                  </svg>
                  <span className="whitespace-nowrap">{t.auth.googleBtn}</span>
                </button>
              </>
            )}
          </motion.div>

          <div className="space-y-3 pt-1">
            <p className="text-center text-[11px] text-slate-500 leading-relaxed px-3">{t.complianceNote}</p>
            <nav aria-label="Legal and support links" className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1.5 text-[11px] text-slate-400 px-2">
              {(['about', 'terms', 'privacy', 'refund', 'disclaimer', 'faq', 'contact'] as LegalPageKey[]).map((key) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setLegalModalPage(key)}
                  className="hover:text-pink-300 underline-offset-2 hover:underline py-1"
                >
                  {t.legal.pages[key]}
                </button>
              ))}
            </nav>
          </div>
        </div>
      </main>

      {legalModalPage && (
        <LegalModalViewer
          lang={lang}
          page={legalModalPage}
          legalSettings={legalSettings ?? null}
          onSelectPage={setLegalModalPage}
          onClose={() => setLegalModalPage(null)}
        />
      )}
    </div>
  );
};
