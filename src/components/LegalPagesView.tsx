import React from 'react';
import {
  AlertTriangle,
  Building2,
  CreditCard,
  FileText,
  HelpCircle,
  Info,
  Mail,
  MessageSquare,
  Phone,
  RotateCcw,
  ShieldCheck,
  X,
} from 'lucide-react';
import { getCopy } from '../i18n/translations.ts';
import { DEFAULT_LEGAL_CONTENT } from '../services/catalogSeed.ts';
import type { Language, LegalPageKey, LegalSettings } from '../types/boostora.ts';

interface LegalPagesViewProps {
  lang: Language;
  activePage: LegalPageKey;
  legalSettings: LegalSettings | null;
  brandName?: string;
  isSignedIn?: boolean;
  onSelectPage: (page: LegalPageKey) => void;
  onOpenSupportTicket?: () => void;
}

const PAGE_ICONS: Record<LegalPageKey, React.ComponentType<{ className?: string }>> = {
  about: Info,
  terms: FileText,
  privacy: ShieldCheck,
  refund: RotateCcw,
  payment: CreditCard,
  disclaimer: AlertTriangle,
  legalInfo: Building2,
  faq: HelpCircle,
  contact: Mail,
};

export const LegalPagesView: React.FC<LegalPagesViewProps> = ({
  lang,
  activePage,
  legalSettings,
  brandName = 'BOOSTORA',
  isSignedIn,
  onSelectPage,
  onOpenSupportTicket,
}) => {
  const t = getCopy(lang);
  const legal = legalSettings ?? { id: 'legal' as const, ...DEFAULT_LEGAL_CONTENT };
  const pageKeys: LegalPageKey[] = [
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

  const renderPageBody = () => {
    switch (activePage) {
      case 'about':
        return (
          <div className="space-y-4">
            <h3 className="text-lg font-semibold text-white">{t.legal.pages.about}</h3>
            <p className="text-sm text-slate-300 leading-relaxed whitespace-pre-wrap">
              {lang === 'am' ? legal.aboutAm : legal.aboutEn}
            </p>
          </div>
        );
      case 'terms':
        return (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-lg font-semibold text-white">{t.legal.pages.terms}</h3>
              <span className="text-xs font-mono-num text-purple-300">
                {t.legal.versionBadge} v{legal.termsVersion || 1}
              </span>
            </div>
            <p className="text-sm text-slate-300 leading-relaxed whitespace-pre-wrap">
              {lang === 'am' ? legal.termsAm : legal.termsEn}
            </p>
          </div>
        );
      case 'privacy':
        return (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-lg font-semibold text-white">{t.legal.pages.privacy}</h3>
              <span className="text-xs font-mono-num text-pink-300">
                {t.legal.versionBadge} v{legal.privacyVersion || 1}
              </span>
            </div>
            <p className="text-sm text-slate-300 leading-relaxed whitespace-pre-wrap">
              {lang === 'am' ? legal.privacyAm : legal.privacyEn}
            </p>
          </div>
        );
      case 'refund':
        return (
          <div className="space-y-4">
            <h3 className="text-lg font-semibold text-white">{t.legal.pages.refund}</h3>
            <p className="text-sm text-slate-300 leading-relaxed whitespace-pre-wrap">
              {lang === 'am' ? legal.refundAm : legal.refundEn}
            </p>
          </div>
        );
      case 'payment':
        return (
          <div className="space-y-4">
            <h3 className="text-lg font-semibold text-white">{t.legal.pages.payment}</h3>
            <p className="text-sm text-slate-300 leading-relaxed whitespace-pre-wrap">
              {lang === 'am' ? legal.paymentPolicyAm : legal.paymentPolicyEn}
            </p>
          </div>
        );
      case 'disclaimer':
        return (
          <div className="space-y-4">
            <h3 className="text-lg font-semibold text-amber-300 flex items-center gap-2">
              <AlertTriangle className="w-5 h-5 shrink-0" />
              <span>{t.legal.pages.disclaimer}</span>
            </h3>
            <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/25 text-sm text-amber-100 leading-relaxed whitespace-pre-wrap">
              {lang === 'am' ? legal.disclaimerAm : legal.disclaimerEn}
            </div>
          </div>
        );
      case 'legalInfo':
        return (
          <div className="space-y-4">
            <h3 className="text-lg font-semibold text-white">{t.legal.pages.legalInfo}</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="p-4 rounded-2xl bg-[#09090F] border border-white/10 space-y-1">
                <div className="text-xs text-slate-400">{t.legal.businessNameLabel}</div>
                <div className="text-sm font-medium text-white">
                  {legal.legalBusinessName.trim() || <span className="text-slate-500">{t.legal.notConfigured}</span>}
                </div>
              </div>
              <div className="p-4 rounded-2xl bg-[#09090F] border border-white/10 space-y-1">
                <div className="text-xs text-slate-400">{t.legal.licenseNumberLabel}</div>
                <div className="text-sm font-medium text-white font-mono-num">
                  {legal.legalLicenseNumber.trim() || <span className="text-slate-500">{t.legal.notConfigured}</span>}
                </div>
              </div>
              <div className="p-4 rounded-2xl bg-[#09090F] border border-white/10 space-y-1">
                <div className="text-xs text-slate-400">{t.legal.tinLabel}</div>
                <div className="text-sm font-medium text-white font-mono-num">
                  {legal.legalTin.trim() || <span className="text-slate-500">{t.legal.notConfigured}</span>}
                </div>
              </div>
              <div className="p-4 rounded-2xl bg-[#09090F] border border-white/10 space-y-1">
                <div className="text-xs text-slate-400">{t.legal.addressLabel}</div>
                <div className="text-sm font-medium text-white">
                  {legal.legalAddress.trim() || <span className="text-slate-500">{t.legal.notConfigured}</span>}
                </div>
              </div>
            </div>
          </div>
        );
      case 'faq':
        return (
          <div className="space-y-4">
            <h3 className="text-lg font-semibold text-white">{t.legal.pages.faq}</h3>
            <p className="text-sm text-slate-300 leading-relaxed whitespace-pre-wrap">
              {lang === 'am' ? legal.faqAm : legal.faqEn}
            </p>
          </div>
        );
      case 'contact':
        return (
          <div className="space-y-5">
            <h3 className="text-lg font-semibold text-white">{t.legal.pages.contact}</h3>
            <p className="text-sm text-slate-300 leading-relaxed whitespace-pre-wrap">
              {lang === 'am' ? legal.contactAm : legal.contactEn}
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="p-4 rounded-2xl bg-[#09090F] border border-white/10 space-y-1.5">
                <div className="flex items-center gap-1.5 text-xs text-slate-400">
                  <Mail className="w-3.5 h-3.5 text-purple-400" />
                  <span>{t.legal.contactEmailLabel}</span>
                </div>
                <div className="text-xs font-medium text-white break-all">
                  {legal.contactEmail.trim() || <span className="text-slate-500">{t.legal.notConfigured}</span>}
                </div>
              </div>
              <div className="p-4 rounded-2xl bg-[#09090F] border border-white/10 space-y-1.5">
                <div className="flex items-center gap-1.5 text-xs text-slate-400">
                  <Phone className="w-3.5 h-3.5 text-pink-400" />
                  <span>{t.legal.contactPhoneLabel}</span>
                </div>
                <div className="text-xs font-medium text-white font-mono-num">
                  {legal.contactPhone.trim() || <span className="text-slate-500">{t.legal.notConfigured}</span>}
                </div>
              </div>
              <div className="p-4 rounded-2xl bg-[#09090F] border border-white/10 space-y-1.5">
                <div className="flex items-center gap-1.5 text-xs text-slate-400">
                  <MessageSquare className="w-3.5 h-3.5 text-purple-400" />
                  <span>{t.legal.contactTelegramLabel}</span>
                </div>
                <div className="text-xs font-medium text-white">
                  {legal.contactTelegram.trim() || <span className="text-slate-500">{t.legal.notConfigured}</span>}
                </div>
              </div>
            </div>
            {isSignedIn && onOpenSupportTicket && (
              <button
                type="button"
                onClick={onOpenSupportTicket}
                className="px-4 py-2.5 min-h-[44px] rounded-xl bg-gradient-to-r from-violet-600 to-pink-500 text-white font-semibold text-xs hover:opacity-95"
              >
                {t.legal.openTicketCta}
              </button>
            )}
          </div>
        );
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-semibold text-white tracking-tight">
          {brandName} — {t.legal.centerTitle}
        </h2>
        <p className="text-xs text-slate-400 mt-1">{t.legal.centerSubtitle}</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <aside className="lg:col-span-4 xl:col-span-3 flex lg:flex-col gap-1.5 overflow-x-auto pb-1">
          {pageKeys.map((key) => {
            const Icon = PAGE_ICONS[key];
            const isActive = activePage === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => onSelectPage(key)}
                className={`min-h-[44px] px-3.5 py-2.5 rounded-xl text-xs font-medium flex items-center gap-2.5 whitespace-nowrap shrink-0 border transition-all text-left ${
                  isActive
                    ? 'bg-gradient-to-r from-violet-600/25 to-pink-500/20 border-purple-500/50 text-white font-semibold'
                    : 'bg-[#11111B] border-white/10 text-slate-300 hover:border-white/25 hover:text-white'
                }`}
              >
                <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-pink-400' : 'text-slate-400'}`} />
                <span>{t.legal.pages[key]}</span>
              </button>
            );
          })}
        </aside>

        <section className="lg:col-span-8 xl:col-span-9 bg-[#11111B] border border-white/10 rounded-3xl p-5 sm:p-7">
          {renderPageBody()}
        </section>
      </div>
    </div>
  );
};

interface LegalModalViewerProps {
  lang: Language;
  page: LegalPageKey;
  legalSettings: LegalSettings | null;
  onSelectPage: (page: LegalPageKey) => void;
  onClose: () => void;
}

export const LegalModalViewer: React.FC<LegalModalViewerProps> = ({
  lang,
  page,
  legalSettings,
  onSelectPage,
  onClose,
}) => {
  const t = getCopy(lang);
  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="w-full sm:max-w-4xl max-h-[88dvh] overflow-y-auto bg-[#0D0D16] border border-white/15 rounded-t-3xl sm:rounded-3xl p-5 sm:p-6 space-y-5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-sm font-semibold text-white">{t.legal.centerTitle}</span>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.common.close}
            className="min-w-[40px] min-h-[40px] rounded-xl bg-white/5 hover:bg-white/10 flex items-center justify-center text-slate-300"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <LegalPagesView
          lang={lang}
          activePage={page}
          legalSettings={legalSettings}
          onSelectPage={onSelectPage}
        />
      </div>
    </div>
  );
};
