import type { Timestamp } from 'firebase/firestore';

export type Language = 'en' | 'am';

export type UserStatus = 'active' | 'suspended' | 'banned' | 'deletion_requested' | 'anonymized';
export type RoleId = 'super_admin' | 'finance' | 'operations' | 'support' | 'viewer';
export type ServiceType =
  | 'content_design'
  | 'video_editing'
  | 'ad_campaign_setup'
  | 'page_management'
  | 'community_bot_setup';

export type OrderStatus =
  | 'requested'
  | 'accepted'
  | 'in_progress'
  | 'completed'
  | 'rejected'
  | 'cancelled'
  | 'refunded';

export type DepositMethod = 'telebirr' | 'cbe';
export type DepositStatus = 'pending' | 'approved' | 'rejected';

export type LedgerEntryType =
  | 'deposit_credit'
  | 'order_hold_debit'
  | 'order_refund_credit'
  | 'referral_credit'
  | 'admin_credit'
  | 'admin_debit'
  | 'reversal';

export type NotificationType =
  | 'order'
  | 'deposit'
  | 'wallet'
  | 'referral'
  | 'support'
  | 'announcement';

export type TicketCategory = 'payment' | 'order' | 'account' | 'bug' | 'abuse_report' | 'other';
export type TicketStatus = 'open' | 'in_progress' | 'waiting_user' | 'closed';

export type LegalPageKey =
  | 'about'
  | 'terms'
  | 'privacy'
  | 'refund'
  | 'payment'
  | 'disclaimer'
  | 'legalInfo'
  | 'faq'
  | 'contact';

export interface UserProfile {
  uid: string;
  name: string;
  email: string;
  phone: string;
  emailVerified: boolean;
  status: UserStatus;
  language: Language;
  notifyInApp: boolean;
  notifyEmail: boolean;
  notifyTelegram: boolean;
  referralCode: string;
  referredByUid?: string;
  internalNotes?: string;
  acceptedTermsVersion?: number;
  acceptedPrivacyVersion?: number;
  acceptedLegalAt?: Timestamp;
  tokensRevokedAt?: Timestamp;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface RoleDefinition {
  id: RoleId;
  name: string;
  description: string;
  permissionKeys: string[];
  updatedAt?: Timestamp;
}

export interface AdminUser {
  uid: string;
  email: string;
  roleId: RoleId;
  isActive: boolean;
  totpEnabled: boolean;
  totpSecretHash?: string;
  addedByUid: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface PlatformItem {
  id: string;
  slug: string;
  nameEn: string;
  nameAm: string;
  iconKey: string;
  sortOrder: number;
  isEnabled: boolean;
  isArchived: boolean;
  updatedAt: Timestamp;
}

export interface CategoryItem {
  id: string;
  slug: string;
  nameEn: string;
  nameAm: string;
  descriptionEn?: string;
  descriptionAm?: string;
  iconKey: string;
  sortOrder: number;
  isEnabled: boolean;
  isArchived: boolean;
  updatedAt: Timestamp;
}

export interface ServiceItem {
  id: string;
  platformId: string;
  categoryId: string;
  serviceType: ServiceType;
  nameEn: string;
  nameAm: string;
  descriptionEn: string;
  descriptionAm: string;
  requirementsEn: string;
  requirementsAm: string;
  priceCents: number;
  minQty: number;
  maxQty: number;
  deliveryTimeHours: number;
  isEnabled: boolean;
  isArchived: boolean;
  sortOrder: number;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface CouponItem {
  id: string;
  code: string;
  discountType: 'percent' | 'fixed';
  discountValue: number;
  minOrderCents: number;
  maxUses: number;
  usedCount: number;
  isEnabled: boolean;
  expiresAt?: Timestamp;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface Wallet {
  uid: string;
  balanceCents: number;
  frozen: boolean;
  freezeReason?: string;
  currency: 'ETB';
  lastLedgerEntryId: string;
  updatedAt: Timestamp;
}

export interface LedgerEntry {
  id: string;
  uid: string;
  type: LedgerEntryType;
  amountCents: number;
  balanceAfterCents: number;
  referenceType: 'deposit' | 'order' | 'referral_reward' | 'manual';
  referenceId: string;
  reason: string;
  idempotencyKey: string;
  createdByUid: string;
  createdAt: Timestamp;
}

export interface OrderItem {
  id: string;
  orderNumber: string;
  uid: string;
  serviceId: string;
  serviceNameEn: string;
  serviceNameAm: string;
  platformId: string;
  unitPriceCents: number;
  quantity: number;
  discountCents?: number;
  couponCode?: string;
  totalCents: number;
  refundedCents: number;
  targetUrlOrHandle: string;
  briefNotes: string;
  status: OrderStatus;
  assignedAdminUid?: string;
  deliveryLinks: string[];
  deliveryNotes?: string;
  adminNotes?: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface OrderEvent {
  id: string;
  orderId: string;
  uid: string;
  fromStatus: string;
  toStatus: OrderStatus;
  actorUid: string;
  note: string;
  createdAt: Timestamp;
}

export interface DepositItem {
  id: string;
  uid: string;
  method: DepositMethod;
  amountCents: number;
  reference: string;
  receiptUrl?: string;
  status: DepositStatus;
  verificationMode: 'manual';
  reviewedByUid?: string;
  rejectionReason?: string;
  createdAt: Timestamp;
  reviewedAt?: Timestamp;
}

export interface PaymentEvent {
  id: string;
  depositId: string;
  method: DepositMethod;
  eventType: 'submitted' | 'approved' | 'rejected' | 'duplicate_blocked';
  actorUid: string;
  summary: string;
  createdAt: Timestamp;
}

export interface ReferralItem {
  id: string;
  referrerUid: string;
  referredUid: string;
  referredName?: string;
  codeUsed: string;
  status: 'pending' | 'qualified' | 'rejected';
  createdAt: Timestamp;
}

export interface ReferralRewardItem {
  id: string;
  referralId: string;
  referrerUid: string;
  rewardCents: number;
  status: 'pending' | 'approved' | 'reversed';
  reviewedByUid?: string;
  createdAt: Timestamp;
}

export interface AppNotification {
  id: string;
  uid: string;
  type: NotificationType;
  titleEn: string;
  titleAm: string;
  bodyEn: string;
  bodyAm: string;
  linkTab?: string;
  isRead: boolean;
  createdAt: Timestamp;
}

export interface NotificationTemplateItem {
  id: string;
  name: string;
  type: NotificationType;
  titleEn: string;
  titleAm: string;
  bodyEn: string;
  bodyAm: string;
  updatedAt: Timestamp;
}

export interface ScheduledNotificationItem {
  id: string;
  audience: 'all' | 'active' | 'with_orders' | 'single';
  targetUid?: string;
  titleEn: string;
  titleAm: string;
  bodyEn: string;
  bodyAm: string;
  scheduledAt: Timestamp;
  status: 'scheduled' | 'sent' | 'cancelled';
  createdByUid: string;
  createdAt: Timestamp;
  sentAt?: Timestamp;
}

export interface AnnouncementItem {
  id: string;
  titleEn: string;
  titleAm: string;
  bodyEn: string;
  bodyAm: string;
  targetAudience: 'all' | 'active_users';
  isPublished: boolean;
  createdByUid: string;
  createdAt: Timestamp;
}

export interface TicketItem {
  id: string;
  ticketNumber: string;
  uid: string;
  category: TicketCategory;
  subject: string;
  status: TicketStatus;
  assignedAdminUid?: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface TicketMessageItem {
  id: string;
  ticketId: string;
  uid: string;
  senderUid: string;
  senderType: 'user' | 'admin';
  body: string;
  attachmentUrl?: string;
  createdAt: Timestamp;
}

export interface QuickReplyItem {
  id: string;
  title: string;
  bodyEn: string;
  bodyAm: string;
  updatedAt: Timestamp;
}

export interface UserReport {
  id: string;
  reporterUid: string;
  targetType: 'order' | 'service' | 'payment' | 'other';
  targetId?: string;
  reason: string;
  status: 'open' | 'reviewed' | 'resolved';
  createdAt: Timestamp;
}

export interface PublicSettings {
  id: 'public';
  brandName: string;
  logoUrl?: string;
  accentColor: string;
  primaryColor?: string;
  secondaryColor?: string;
  supportTelegram: string;
  supportEmail: string;
  maintenanceMode: boolean;
  maintenanceMessageEn: string;
  maintenanceMessageAm: string;
  minDepositCents: number;
  maxDepositCents: number;
  minOrderCents: number;
  maxOrderCents: number;
  depositsEnabled: boolean;
  ordersEnabled: boolean;
  referralsEnabled: boolean;
  couponsEnabled?: boolean;
  registrationEnabled?: boolean;
  updatedAt?: Timestamp;
}

export interface PaymentSettings {
  id: 'payments';
  telebirrEnabled: boolean;
  telebirrAccountNumber: string;
  telebirrAccountName: string;
  cbeEnabled: boolean;
  cbeAccountNumber: string;
  cbeAccountName: string;
  updatedAt?: Timestamp;
}

export interface ReferralSettings {
  id: 'referrals';
  enabled: boolean;
  rewardCents: number;
  qualifyingMinOrderCents: number;
  maxRewardsPerUser: number;
  updatedAt?: Timestamp;
}

export interface LegalSettings {
  id: 'legal';
  aboutEn: string;
  aboutAm: string;
  termsEn: string;
  termsAm: string;
  termsVersion: number;
  privacyEn: string;
  privacyAm: string;
  privacyVersion: number;
  refundEn: string;
  refundAm: string;
  paymentPolicyEn: string;
  paymentPolicyAm: string;
  disclaimerEn: string;
  disclaimerAm: string;
  faqEn: string;
  faqAm: string;
  contactEn: string;
  contactAm: string;
  contactEmail: string;
  contactPhone: string;
  contactTelegram: string;
  legalBusinessName: string;
  legalLicenseNumber: string;
  legalTin: string;
  legalAddress: string;
  updatedAt?: Timestamp;
}

export interface ContentVersionItem {
  id: string;
  pageKey: string;
  versionNumber: number;
  summary: string;
  snapshotJson: string;
  actorUid: string;
  createdAt: Timestamp;
}

export interface LegalAcceptanceItem {
  id: string;
  uid: string;
  termsVersion: number;
  privacyVersion: number;
  source: 'register' | 'reconsent';
  acceptedAt: Timestamp;
}

export interface LoginEventItem {
  id: string;
  uid: string;
  email: string;
  method: 'password' | 'google';
  success: boolean;
  userAgent: string;
  createdAt: Timestamp;
}

export interface UserSessionItem {
  id: string;
  uid: string;
  email: string;
  deviceLabel: string;
  isActive: boolean;
  lastSeenAt: Timestamp;
  revokedAt?: Timestamp;
  createdAt: Timestamp;
}

export interface BlockedTargetItem {
  id: string;
  targetType: 'email' | 'uid' | 'phone';
  value: string;
  reason: string;
  blockedByUid: string;
  createdAt: Timestamp;
}

export interface AuditLogItem {
  id: string;
  actorUid: string;
  actorRole: RoleId;
  action: string;
  targetCollection: string;
  targetId: string;
  oldValue?: string;
  newValue?: string;
  reason: string;
  createdAt: Timestamp;
}
