import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase.ts';
import type {
  AdminUser,
  AnnouncementItem,
  AppNotification,
  AuditLogItem,
  BlockedTargetItem,
  CategoryItem,
  ContentVersionItem,
  CouponItem,
  DepositItem,
  DepositMethod,
  Language,
  LedgerEntry,
  LegalAcceptanceItem,
  LegalSettings,
  LoginEventItem,
  NotificationTemplateItem,
  NotificationType,
  OrderEvent,
  OrderItem,
  OrderStatus,
  PaymentSettings,
  PlatformItem,
  PublicSettings,
  QuickReplyItem,
  ReferralItem,
  ReferralRewardItem,
  ReferralSettings,
  RoleDefinition,
  RoleId,
  ScheduledNotificationItem,
  ServiceItem,
  TicketCategory,
  TicketItem,
  TicketMessageItem,
  TicketStatus,
  UserProfile,
  UserReport,
  UserSessionItem,
  Wallet,
} from '../types/boostora.ts';
import { ALLOWED_ORDER_TRANSITIONS, makeId, makeReferralCode, normalizeDepositRef } from '../utils/format.ts';
import { DEFAULT_CATEGORIES, DEFAULT_LEGAL_CONTENT, DEFAULT_PLATFORMS, DEFAULT_ROLES, DEFAULT_SERVICES } from './catalogSeed.ts';

export function toBlockedDocId(targetType: 'email' | 'uid' | 'phone', value: string): string {
  const safe = value.trim().toLowerCase().replace(/[^a-z0-9_-]+/g, '_').slice(0, 100);
  return `${targetType}_${safe || 'unknown'}`;
}

export function getOrCreateSessionId(): string {
  try {
    const existing = sessionStorage.getItem('boostora_session_id');
    if (existing && /^[a-zA-Z0-9_-]{6,64}$/.test(existing)) return existing;
    const created = makeId('ses');
    sessionStorage.setItem('boostora_session_id', created);
    return created;
  } catch {
    return makeId('ses');
  }
}

// --- User & Wallet Initialization ---

export async function ensureUserProfileAndWallet(params: {
  uid: string;
  name: string;
  email: string;
  phone: string;
  emailVerified: boolean;
  language: Language;
  referralCodeUsed?: string;
  acceptedTermsVersion?: number;
  acceptedPrivacyVersion?: number;
  isRegistration?: boolean;
}): Promise<{ profile: UserProfile; wallet: Wallet; adminUser: AdminUser | null }> {
  const userRef = doc(db, 'users', params.uid);
  const walletRef = doc(db, 'wallets', params.uid);
  const adminRef = doc(db, 'admin_users', params.uid);

  try {
    const userSnap = await getDoc(userRef);
    if (!userSnap.exists()) {
      const code = makeReferralCode(params.name || params.email);
      let referredByUid: string | undefined;

      if (params.referralCodeUsed && params.referralCodeUsed.trim().length >= 4) {
        referredByUid = undefined;
      }

      const termsVer = Math.max(1, Math.trunc(params.acceptedTermsVersion ?? 1));
      const privacyVer = Math.max(1, Math.trunc(params.acceptedPrivacyVersion ?? 1));

      const batch = writeBatch(db);
      const profileData = {
        uid: params.uid,
        name: params.name.trim().slice(0, 100) || 'BOOSTORA User',
        email: params.email.trim().slice(0, 160),
        phone: params.phone,
        emailVerified: params.emailVerified,
        status: 'active',
        language: params.language,
        notifyInApp: true,
        notifyEmail: true,
        notifyTelegram: false,
        referralCode: code,
        ...(referredByUid ? { referredByUid } : {}),
        ...(params.acceptedTermsVersion ? { acceptedTermsVersion: termsVer } : {}),
        ...(params.acceptedPrivacyVersion ? { acceptedPrivacyVersion: privacyVer } : {}),
        ...(params.acceptedTermsVersion || params.acceptedPrivacyVersion ? { acceptedLegalAt: serverTimestamp() } : {}),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      batch.set(userRef, profileData);
      batch.set(walletRef, {
        uid: params.uid,
        balanceCents: 0,
        frozen: false,
        currency: 'ETB',
        lastLedgerEntryId: 'init',
        updatedAt: serverTimestamp(),
      });
      if (params.acceptedTermsVersion || params.acceptedPrivacyVersion) {
        const accId = makeId('acc');
        batch.set(doc(db, 'legal_acceptances', accId), {
          id: accId,
          uid: params.uid,
          termsVersion: termsVer,
          privacyVersion: privacyVer,
          source: params.isRegistration ? 'register' : 'reconsent',
          acceptedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    } else {
      const existing = userSnap.data() as UserProfile;
      if (params.emailVerified && !existing.emailVerified) {
        await updateDoc(userRef, {
          emailVerified: true,
          updatedAt: serverTimestamp(),
        });
      }
      const walletSnap = await getDoc(walletRef);
      if (!walletSnap.exists()) {
        await setDoc(walletRef, {
          uid: params.uid,
          balanceCents: 0,
          frozen: false,
          currency: 'ETB',
          lastLedgerEntryId: 'init',
          updatedAt: serverTimestamp(),
        });
      }
    }

    let freshAdmin = null;
    if (params.emailVerified) {
      freshAdmin = await getDoc(adminRef).catch(() => null);
    }

    const [freshUser, freshWallet] = await Promise.all([getDoc(userRef), getDoc(walletRef)]);

    return {
      profile: freshUser.data() as UserProfile,
      wallet: freshWallet.data() as Wallet,
      adminUser: freshAdmin && freshAdmin.exists() ? (freshAdmin.data() as AdminUser) : null,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${params.uid}`);
  }
}

export async function syncServerRole(idToken: string): Promise<{
  ok: boolean;
  isAdmin: boolean;
  emailVerified: boolean;
  roleId: RoleId | null;
}> {
  try {
    const res = await fetch('/api/auth/sync-role', {
      method: 'POST',
      headers: { Authorization: `Bearer ${idToken}` },
    });
    if (!res.ok) {
      return { ok: false, isAdmin: false, emailVerified: false, roleId: null };
    }
    return (await res.json()) as {
      ok: boolean;
      isAdmin: boolean;
      emailVerified: boolean;
      roleId: RoleId | null;
    };
  } catch {
    return { ok: false, isAdmin: false, emailVerified: false, roleId: null };
  }
}

export async function recordLegalAcceptance(params: {
  uid: string;
  termsVersion: number;
  privacyVersion: number;
  source: 'register' | 'reconsent';
}): Promise<void> {
  const accId = makeId('acc');
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'users', params.uid), {
      acceptedTermsVersion: params.termsVersion,
      acceptedPrivacyVersion: params.privacyVersion,
      acceptedLegalAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'legal_acceptances', accId), {
      id: accId,
      uid: params.uid,
      termsVersion: params.termsVersion,
      privacyVersion: params.privacyVersion,
      source: params.source,
      acceptedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `legal_acceptances/${accId}`);
  }
}

export async function recordLoginEvent(params: {
  uid: string;
  email: string;
  method: 'password' | 'google';
  success: boolean;
}): Promise<void> {
  const evId = makeId('lev');
  try {
    await setDoc(doc(db, 'login_events', evId), {
      id: evId,
      uid: params.uid,
      email: params.email.slice(0, 160),
      method: params.method,
      success: params.success,
      userAgent: (typeof navigator !== 'undefined' ? navigator.userAgent : 'web').slice(0, 300),
      createdAt: serverTimestamp(),
    });
  } catch {
    // Non-fatal telemetry write
  }
}

export async function upsertUserSession(params: {
  uid: string;
  email: string;
}): Promise<{ revoked: boolean; sessionId: string }> {
  const sessionId = getOrCreateSessionId();
  const sessRef = doc(db, 'user_sessions', sessionId);
  try {
    const existing = await getDoc(sessRef);
    const deviceLabel = (typeof navigator !== 'undefined' ? `${navigator.platform || 'Web'} · ${navigator.userAgent}` : 'Web').slice(0, 200);
    if (existing.exists()) {
      const data = existing.data() as UserSessionItem;
      if (!data.isActive) {
        return { revoked: true, sessionId };
      }
      await updateDoc(sessRef, {
        deviceLabel,
        lastSeenAt: serverTimestamp(),
      });
      return { revoked: false, sessionId };
    }
    await setDoc(sessRef, {
      id: sessionId,
      uid: params.uid,
      email: params.email.slice(0, 160),
      deviceLabel,
      isActive: true,
      lastSeenAt: serverTimestamp(),
      createdAt: serverTimestamp(),
    });
    return { revoked: false, sessionId };
  } catch {
    return { revoked: false, sessionId };
  }
}

export async function checkBlockedTarget(params: {
  uid?: string;
  email?: string;
  phone?: string;
}): Promise<BlockedTargetItem | null> {
  try {
    const checks: Promise<import('firebase/firestore').DocumentSnapshot>[] = [];
    if (params.uid) checks.push(getDoc(doc(db, 'blocked_targets', toBlockedDocId('uid', params.uid))));
    if (params.email) checks.push(getDoc(doc(db, 'blocked_targets', toBlockedDocId('email', params.email))));
    if (params.phone) checks.push(getDoc(doc(db, 'blocked_targets', toBlockedDocId('phone', params.phone))));
    const snaps = await Promise.all(checks);
    for (const s of snaps) {
      if (s.exists()) return s.data() as BlockedTargetItem;
    }
    return null;
  } catch {
    return null;
  }
}

export async function linkReferralByCode(referredUid: string, referredName: string, code: string): Promise<void> {
  const normalized = code.trim().toUpperCase();
  if (!normalized || normalized.length < 4) return;
  try {
    const q = query(collection(db, 'users'), where('referralCode', '==', normalized), limit(1));
    const snap = await getDocs(q);
    if (snap.empty) return;
    const referrer = snap.docs[0].data() as UserProfile;
    if (referrer.uid === referredUid) return;
    const refId = makeId('ref');
    await setDoc(doc(db, 'referrals', refId), {
      id: refId,
      referrerUid: referrer.uid,
      referredUid,
      referredName: referredName.slice(0, 100),
      codeUsed: normalized,
      status: 'pending',
      createdAt: serverTimestamp(),
    });
  } catch {
    // Normal users cannot list /users; referral code lookup can be gracefully skipped without blocking registration
  }
}

export async function updateUserProfile(
  uid: string,
  updates: Partial<Pick<UserProfile, 'name' | 'phone' | 'language' | 'notifyInApp' | 'notifyEmail' | 'notifyTelegram'>>,
): Promise<void> {
  try {
    await updateDoc(doc(db, 'users', uid), {
      ...updates,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${uid}`);
  }
}

export async function requestAccountDeletion(uid: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'users', uid), {
      status: 'deletion_requested',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${uid}`);
  }
}

export async function recordLogoutAll(uid: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'users', uid), {
      tokensRevokedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${uid}`);
  }
}

// --- Public Catalog & Settings ---

export async function fetchPublicCatalog(isAdmin = false): Promise<{
  platforms: PlatformItem[];
  categories: CategoryItem[];
  services: ServiceItem[];
  announcements: AnnouncementItem[];
}> {
  try {
    const platQ = isAdmin
      ? query(collection(db, 'platforms'), orderBy('sortOrder', 'asc'), limit(50))
      : query(collection(db, 'platforms'), where('isEnabled', '==', true), limit(50));
    const catQ = isAdmin
      ? query(collection(db, 'categories'), orderBy('sortOrder', 'asc'), limit(50))
      : query(collection(db, 'categories'), where('isEnabled', '==', true), limit(50));
    const svcQ = isAdmin
      ? query(collection(db, 'services'), orderBy('sortOrder', 'asc'), limit(200))
      : query(collection(db, 'services'), where('isEnabled', '==', true), limit(200));
    const annQ = isAdmin
      ? query(collection(db, 'announcements'), limit(30))
      : query(collection(db, 'announcements'), where('isPublished', '==', true), limit(20));

    const [platSnap, catSnap, svcSnap, annSnap] = await Promise.all([
      getDocs(platQ),
      getDocs(catQ),
      getDocs(svcQ),
      getDocs(annQ),
    ]);

    const platforms = platSnap.docs
      .map((d) => d.data() as PlatformItem)
      .filter((p) => (isAdmin ? true : !p.isArchived))
      .sort((a, b) => a.sortOrder - b.sortOrder);

    const categories = catSnap.docs
      .map((d) => d.data() as CategoryItem)
      .filter((c) => (isAdmin ? true : !c.isArchived))
      .sort((a, b) => a.sortOrder - b.sortOrder);

    const services = svcSnap.docs
      .map((d) => d.data() as ServiceItem)
      .filter((s) => (isAdmin ? true : !s.isArchived))
      .sort((a, b) => a.sortOrder - b.sortOrder);

    const announcements = annSnap.docs
      .map((d) => d.data() as AnnouncementItem)
      .sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));

    return { platforms, categories, services, announcements };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'services');
  }
}

export async function fetchPlatformSettings(isSignedIn: boolean): Promise<{
  publicSettings: PublicSettings | null;
  paymentSettings: PaymentSettings | null;
  referralSettings: ReferralSettings | null;
  legalSettings: LegalSettings | null;
}> {
  try {
    const [pubSnap, refSnap, legSnap, paySnap] = await Promise.all([
      getDoc(doc(db, 'settings', 'public')),
      getDoc(doc(db, 'settings', 'referrals')),
      getDoc(doc(db, 'settings', 'legal')),
      isSignedIn ? getDoc(doc(db, 'settings', 'payments')).catch(() => null) : Promise.resolve(null),
    ]);

    return {
      publicSettings: pubSnap.exists() ? (pubSnap.data() as PublicSettings) : null,
      paymentSettings: paySnap && paySnap.exists() ? (paySnap.data() as PaymentSettings) : null,
      referralSettings: refSnap.exists() ? (refSnap.data() as ReferralSettings) : null,
      legalSettings: legSnap.exists() ? (legSnap.data() as LegalSettings) : null,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, 'settings/public');
  }
}

// --- User Orders, Wallet, Deposits, Notifications, Support ---

export async function fetchUserWorkspaceData(uid: string): Promise<{
  wallet: Wallet | null;
  orders: OrderItem[];
  ledger: LedgerEntry[];
  deposits: DepositItem[];
  notifications: AppNotification[];
  tickets: TicketItem[];
  referrals: ReferralItem[];
  rewards: ReferralRewardItem[];
}> {
  try {
    const [walletSnap, ordSnap, ledSnap, depSnap, notifSnap, tickSnap, refSnap, rewSnap] = await Promise.all([
      getDoc(doc(db, 'wallets', uid)),
      getDocs(query(collection(db, 'orders'), where('uid', '==', uid), limit(100))),
      getDocs(query(collection(db, 'ledger_entries'), where('uid', '==', uid), limit(100))),
      getDocs(query(collection(db, 'deposits'), where('uid', '==', uid), limit(100))),
      getDocs(query(collection(db, 'notifications'), where('uid', '==', uid), limit(50))),
      getDocs(query(collection(db, 'tickets'), where('uid', '==', uid), limit(50))),
      getDocs(query(collection(db, 'referrals'), where('referrerUid', '==', uid), limit(50))),
      getDocs(query(collection(db, 'referral_rewards'), where('referrerUid', '==', uid), limit(50))),
    ]);

    const byTimeDesc = <T extends { createdAt?: Timestamp }>(items: T[]): T[] =>
      items.sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));

    return {
      wallet: walletSnap.exists() ? (walletSnap.data() as Wallet) : null,
      orders: byTimeDesc(ordSnap.docs.map((d) => d.data() as OrderItem)),
      ledger: byTimeDesc(ledSnap.docs.map((d) => d.data() as LedgerEntry)),
      deposits: byTimeDesc(depSnap.docs.map((d) => d.data() as DepositItem)),
      notifications: byTimeDesc(notifSnap.docs.map((d) => d.data() as AppNotification)),
      tickets: byTimeDesc(tickSnap.docs.map((d) => d.data() as TicketItem)),
      referrals: byTimeDesc(refSnap.docs.map((d) => d.data() as ReferralItem)),
      rewards: byTimeDesc(rewSnap.docs.map((d) => d.data() as ReferralRewardItem)),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `users/${uid}/workspace`);
  }
}

export async function validateAndFetchCoupon(codeRaw: string, grossCents: number): Promise<{
  coupon: CouponItem;
  discountCents: number;
  finalCents: number;
}> {
  const code = codeRaw.trim().toUpperCase();
  if (!/^[A-Z0-9_-]{3,32}$/.test(code)) {
    throw new Error('INVALID_COUPON_FORMAT');
  }
  const snap = await getDoc(doc(db, 'coupons', code));
  if (!snap.exists()) throw new Error('COUPON_NOT_FOUND');
  const coupon = snap.data() as CouponItem;
  if (!coupon.isEnabled) throw new Error('COUPON_DISABLED');
  if (coupon.usedCount >= coupon.maxUses) throw new Error('COUPON_LIMIT_REACHED');
  if (coupon.expiresAt && coupon.expiresAt.toMillis() < Date.now()) throw new Error('COUPON_EXPIRED');
  if (grossCents < coupon.minOrderCents) throw new Error('COUPON_MIN_ORDER');

  const rawDiscount =
    coupon.discountType === 'fixed'
      ? coupon.discountValue
      : Math.floor((grossCents * coupon.discountValue) / 100);
  const discountCents = Math.max(0, Math.min(rawDiscount, Math.max(0, grossCents - 100)));
  const finalCents = Math.max(100, grossCents - discountCents);
  return { coupon, discountCents, finalCents };
}

export async function placeOrderTransaction(params: {
  uid: string;
  serviceId: string;
  quantity: number;
  targetUrlOrHandle: string;
  briefNotes: string;
  idempotencyKey: string;
  couponCode?: string;
}): Promise<string> {
  const orderId = makeId('ord');
  const entryId = makeId('led');
  const eventId = makeId('oev');
  const notifId = makeId('ntf');
  const orderNumber = `BST-${Date.now().toString(36).toUpperCase().slice(-6)}`;
  const normalizedCoupon = params.couponCode?.trim().toUpperCase() || '';

  try {
    await runTransaction(db, async (tx) => {
      const reads: Promise<import('firebase/firestore').DocumentSnapshot>[] = [
        tx.get(doc(db, 'users', params.uid)),
        tx.get(doc(db, 'services', params.serviceId)),
        tx.get(doc(db, 'wallets', params.uid)),
        tx.get(doc(db, 'settings', 'public')),
      ];
      if (normalizedCoupon) {
        reads.push(tx.get(doc(db, 'coupons', normalizedCoupon)));
      }
      const snaps = await Promise.all(reads);
      const [userSnap, svcSnap, walletSnap, pubSnap, couponSnap] = snaps;

      if (!userSnap.exists()) throw new Error('User profile missing');
      const user = userSnap.data() as UserProfile;
      if (user.status !== 'active') throw new Error('Account is suspended or inactive');

      const pub = pubSnap.exists() ? (pubSnap.data() as PublicSettings) : null;
      if (pub?.maintenanceMode) throw new Error('Platform is in maintenance mode');
      if (pub && pub.ordersEnabled === false) throw new Error('Orders are currently paused');

      if (!svcSnap.exists()) throw new Error('Service not found');
      const svc = svcSnap.data() as ServiceItem;
      if (!svc.isEnabled || svc.isArchived) throw new Error('Service is unavailable');

      const qty = Math.trunc(params.quantity);
      if (qty < svc.minQty || qty > svc.maxQty) {
        throw new Error(`Quantity must be between ${svc.minQty} and ${svc.maxQty}`);
      }

      if (!walletSnap.exists()) throw new Error('Wallet missing');
      const wallet = walletSnap.data() as Wallet;
      if (wallet.frozen) throw new Error('Wallet is frozen');

      const grossCents = svc.priceCents * qty;
      let discountCents = 0;
      let appliedCoupon: CouponItem | null = null;

      if (normalizedCoupon) {
        if (pub && pub.couponsEnabled === false) throw new Error('Coupons are disabled');
        if (!couponSnap || !couponSnap.exists()) throw new Error('Coupon not found');
        const c = couponSnap.data() as CouponItem;
        if (!c.isEnabled || c.usedCount >= c.maxUses) throw new Error('Coupon is invalid or exhausted');
        if (c.expiresAt && c.expiresAt.toMillis() < Date.now()) throw new Error('Coupon expired');
        if (grossCents < c.minOrderCents) throw new Error('Order below coupon minimum');
        const rawDiscount =
          c.discountType === 'fixed'
            ? c.discountValue
            : Math.floor((grossCents * c.discountValue) / 100);
        discountCents = Math.max(0, Math.min(rawDiscount, Math.max(0, grossCents - 100)));
        appliedCoupon = c;
      }

      const totalCents = grossCents - discountCents;
      if (wallet.balanceCents < totalCents) {
        throw new Error('INSUFFICIENT_BALANCE');
      }

      const newBalance = wallet.balanceCents - totalCents;

      tx.update(doc(db, 'wallets', params.uid), {
        balanceCents: newBalance,
        lastLedgerEntryId: entryId,
        updatedAt: serverTimestamp(),
      });

      if (appliedCoupon) {
        tx.update(doc(db, 'coupons', appliedCoupon.code), {
          usedCount: appliedCoupon.usedCount + 1,
          updatedAt: serverTimestamp(),
        });
      }

      tx.set(doc(db, 'ledger_entries', entryId), {
        id: entryId,
        uid: params.uid,
        type: 'order_hold_debit',
        amountCents: -totalCents,
        balanceAfterCents: newBalance,
        referenceType: 'order',
        referenceId: orderId,
        reason: `Order ${orderNumber}: ${svc.nameEn}${appliedCoupon ? ` (Coupon ${appliedCoupon.code})` : ''}`,
        idempotencyKey: params.idempotencyKey,
        createdByUid: params.uid,
        createdAt: serverTimestamp(),
      });

      tx.set(doc(db, 'orders', orderId), {
        id: orderId,
        orderNumber,
        uid: params.uid,
        serviceId: svc.id,
        serviceNameEn: svc.nameEn,
        serviceNameAm: svc.nameAm,
        platformId: svc.platformId,
        unitPriceCents: svc.priceCents,
        quantity: qty,
        ...(discountCents > 0 && appliedCoupon ? { discountCents, couponCode: appliedCoupon.code } : {}),
        totalCents,
        refundedCents: 0,
        targetUrlOrHandle: params.targetUrlOrHandle.trim().slice(0, 300),
        briefNotes: params.briefNotes.trim().slice(0, 2000),
        status: 'requested',
        deliveryLinks: [],
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      tx.set(doc(db, 'order_events', eventId), {
        id: eventId,
        orderId,
        uid: params.uid,
        fromStatus: 'new',
        toStatus: 'requested',
        actorUid: params.uid,
        note: 'Order submitted and paid from wallet',
        createdAt: serverTimestamp(),
      });

      tx.set(doc(db, 'notifications', notifId), {
        id: notifId,
        uid: params.uid,
        type: 'order',
        titleEn: `Order ${orderNumber} placed`,
        titleAm: `ትዕዛዝ ${orderNumber} ተልኳል`,
        bodyEn: `${svc.nameEn} (${qty}x) is awaiting operations review.`,
        bodyAm: `${svc.nameAm} (${qty}x) ግምገማ በመጠባበቅ ላይ ነው።`,
        linkTab: 'orders',
        isRead: false,
        createdAt: serverTimestamp(),
      });
    });

    return orderId;
  } catch (error) {
    if (error instanceof Error && error.message === 'INSUFFICIENT_BALANCE') {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, 'orders');
  }
}

export async function cancelOwnOrderTransaction(uid: string, orderId: string): Promise<void> {
  const entryId = makeId('led');
  const eventId = makeId('oev');
  const notifId = makeId('ntf');

  try {
    await runTransaction(db, async (tx) => {
      const [orderSnap, walletSnap] = await Promise.all([
        tx.get(doc(db, 'orders', orderId)),
        tx.get(doc(db, 'wallets', uid)),
      ]);
      if (!orderSnap.exists() || !walletSnap.exists()) throw new Error('Order or wallet not found');
      const order = orderSnap.data() as OrderItem;
      const wallet = walletSnap.data() as Wallet;

      if (order.uid !== uid) throw new Error('Unauthorized');
      if (order.status !== 'requested') throw new Error('Only requested orders can be cancelled');

      const newBalance = wallet.balanceCents + order.totalCents;

      tx.update(doc(db, 'orders', orderId), {
        status: 'cancelled',
        refundedCents: order.totalCents,
        updatedAt: serverTimestamp(),
      });

      tx.update(doc(db, 'wallets', uid), {
        balanceCents: newBalance,
        lastLedgerEntryId: entryId,
        updatedAt: serverTimestamp(),
      });

      tx.set(doc(db, 'ledger_entries', entryId), {
        id: entryId,
        uid,
        type: 'order_refund_credit',
        amountCents: order.totalCents,
        balanceAfterCents: newBalance,
        referenceType: 'order',
        referenceId: orderId,
        reason: `Customer cancelled ${order.orderNumber} before work started`,
        idempotencyKey: `cancel_${orderId}`,
        createdByUid: uid,
        createdAt: serverTimestamp(),
      });

      tx.set(doc(db, 'order_events', eventId), {
        id: eventId,
        orderId,
        uid,
        fromStatus: 'requested',
        toStatus: 'cancelled',
        actorUid: uid,
        note: 'Cancelled by customer with automatic full refund',
        createdAt: serverTimestamp(),
      });

      tx.set(doc(db, 'notifications', notifId), {
        id: notifId,
        uid,
        type: 'wallet',
        titleEn: `Order ${order.orderNumber} cancelled`,
        titleAm: `ትዕዛዝ ${order.orderNumber} ተሰርዟል`,
        bodyEn: 'Full order amount refunded to your wallet.',
        bodyAm: 'ሙሉ የትዕዛዙ ክፍያ ወደ ዋሌትዎ ተመልሷል።',
        linkTab: 'wallet',
        isRead: false,
        createdAt: serverTimestamp(),
      });
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `orders/${orderId}`);
  }
}

export async function submitDepositTransaction(params: {
  uid: string;
  method: DepositMethod;
  amountCents: number;
  reference: string;
  receiptUrl?: string;
}): Promise<string> {
  const cleanRef = normalizeDepositRef(params.reference);
  if (cleanRef.length < 4) throw new Error('Invalid transaction reference');
  const lockId = `${params.method}_${cleanRef}`;
  const depositId = makeId('dep');
  const payEventId = makeId('pev');
  const notifId = makeId('ntf');

  try {
    await runTransaction(db, async (tx) => {
      const [lockSnap, userSnap, pubSnap] = await Promise.all([
        tx.get(doc(db, 'deposit_uniqueness', lockId)),
        tx.get(doc(db, 'users', params.uid)),
        tx.get(doc(db, 'settings', 'public')),
      ]);

      if (!userSnap.exists() || (userSnap.data() as UserProfile).status !== 'active') {
        throw new Error('Account is not active');
      }
      if (pubSnap.exists() && (pubSnap.data() as PublicSettings).maintenanceMode) {
        throw new Error('Platform is in maintenance mode');
      }
      if (lockSnap.exists()) {
        throw new Error('DUPLICATE_DEPOSIT_REF');
      }

      tx.set(doc(db, 'deposit_uniqueness', lockId), {
        depositId,
        uid: params.uid,
        method: params.method,
        reference: cleanRef,
        createdAt: serverTimestamp(),
      });

      tx.set(doc(db, 'deposits', depositId), {
        id: depositId,
        uid: params.uid,
        method: params.method,
        amountCents: Math.trunc(params.amountCents),
        reference: cleanRef,
        ...(params.receiptUrl?.trim() ? { receiptUrl: params.receiptUrl.trim().slice(0, 500) } : {}),
        status: 'pending',
        verificationMode: 'manual',
        createdAt: serverTimestamp(),
      });

      tx.set(doc(db, 'payment_events', payEventId), {
        id: payEventId,
        depositId,
        method: params.method,
        eventType: 'submitted',
        actorUid: params.uid,
        summary: `Manual ${params.method.toUpperCase()} deposit submitted (ref ${cleanRef})`,
        createdAt: serverTimestamp(),
      });

      tx.set(doc(db, 'notifications', notifId), {
        id: notifId,
        uid: params.uid,
        type: 'deposit',
        titleEn: 'Deposit pending verification',
        titleAm: 'ተቀማጭዎ ማረጋገጫ በመጠባበቅ ላይ ነው',
        bodyEn: `Reference ${cleanRef} submitted for Finance Admin statement check.`,
        bodyAm: `መለያ ${cleanRef} በፋይናንስ አስተዳዳሪ እንዲረጋገጥ ተልኳል።`,
        linkTab: 'wallet',
        isRead: false,
        createdAt: serverTimestamp(),
      });
    });

    return depositId;
  } catch (error) {
    if (error instanceof Error && error.message === 'DUPLICATE_DEPOSIT_REF') {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, 'deposits');
  }
}

export async function fetchOrderEvents(orderId: string, uid: string, isAdmin = false): Promise<OrderEvent[]> {
  try {
    const q = isAdmin
      ? query(collection(db, 'order_events'), where('orderId', '==', orderId), limit(50))
      : query(collection(db, 'order_events'), where('orderId', '==', orderId), where('uid', '==', uid), limit(50));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as OrderEvent)
      .sort((a, b) => (a.createdAt?.toMillis?.() ?? 0) - (b.createdAt?.toMillis?.() ?? 0));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'order_events');
  }
}

export async function markNotificationsRead(uid: string, ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  try {
    const batch = writeBatch(db);
    ids.slice(0, 50).forEach((id) => {
      batch.update(doc(db, 'notifications', id), { isRead: true });
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, 'notifications');
  }
}

export async function createSupportTicket(params: {
  uid: string;
  category: TicketCategory;
  subject: string;
  body: string;
}): Promise<string> {
  const ticketId = makeId('tkt');
  const msgId = makeId('msg');
  const ticketNumber = `TKT-${Date.now().toString(36).toUpperCase().slice(-6)}`;
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'tickets', ticketId), {
      id: ticketId,
      ticketNumber,
      uid: params.uid,
      category: params.category,
      subject: params.subject.trim().slice(0, 160),
      status: 'open',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'ticket_messages', msgId), {
      id: msgId,
      ticketId,
      uid: params.uid,
      senderUid: params.uid,
      senderType: 'user',
      body: params.body.trim().slice(0, 2000),
      createdAt: serverTimestamp(),
    });
    await batch.commit();
    return ticketId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'tickets');
  }
}

export async function fetchTicketMessages(ticketId: string, uid: string, isAdmin = false): Promise<TicketMessageItem[]> {
  try {
    const q = isAdmin
      ? query(collection(db, 'ticket_messages'), where('ticketId', '==', ticketId), limit(100))
      : query(collection(db, 'ticket_messages'), where('ticketId', '==', ticketId), where('uid', '==', uid), limit(100));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as TicketMessageItem)
      .sort((a, b) => (a.createdAt?.toMillis?.() ?? 0) - (b.createdAt?.toMillis?.() ?? 0));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'ticket_messages');
  }
}

export async function sendTicketMessage(params: {
  ticketId: string;
  ticketOwnerUid: string;
  senderUid: string;
  senderType: 'user' | 'admin';
  body: string;
  newStatus?: TicketStatus;
}): Promise<void> {
  const msgId = makeId('msg');
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'ticket_messages', msgId), {
      id: msgId,
      ticketId: params.ticketId,
      uid: params.ticketOwnerUid,
      senderUid: params.senderUid,
      senderType: params.senderType,
      body: params.body.trim().slice(0, 2000),
      createdAt: serverTimestamp(),
    });
    batch.update(doc(db, 'tickets', params.ticketId), {
      status: params.newStatus ?? (params.senderType === 'admin' ? 'waiting_user' : 'open'),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'ticket_messages');
  }
}

export async function updateTicketStatus(ticketId: string, status: TicketStatus): Promise<void> {
  try {
    await updateDoc(doc(db, 'tickets', ticketId), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `tickets/${ticketId}`);
  }
}

export async function submitUserReport(params: {
  uid: string;
  targetType: 'order' | 'service' | 'payment' | 'other';
  targetId?: string;
  reason: string;
}): Promise<void> {
  const reportId = makeId('rep');
  try {
    await setDoc(doc(db, 'reports', reportId), {
      id: reportId,
      reporterUid: params.uid,
      targetType: params.targetType,
      ...(params.targetId ? { targetId: params.targetId } : {}),
      reason: params.reason.trim().slice(0, 1000),
      status: 'open',
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, 'reports');
  }
}

// --- Admin Operations (Strictly Role-Guarded & Audit Logged) ---

export async function seedDefaultCatalogAndSettings(adminUid: string, adminRole: RoleId): Promise<void> {
  try {
    const batch = writeBatch(db);

    DEFAULT_PLATFORMS.forEach((p) => {
      batch.set(doc(db, 'platforms', p.id), {
        ...p,
        isEnabled: true,
        isArchived: false,
        updatedAt: serverTimestamp(),
      });
    });

    DEFAULT_CATEGORIES.forEach((c) => {
      batch.set(doc(db, 'categories', c.id), {
        ...c,
        isEnabled: true,
        isArchived: false,
        updatedAt: serverTimestamp(),
      });
    });

    DEFAULT_SERVICES.forEach((s) => {
      batch.set(doc(db, 'services', s.id), {
        ...s,
        isEnabled: true,
        isArchived: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });

    DEFAULT_ROLES.forEach((r) => {
      batch.set(doc(db, 'roles', r.id), {
        ...r,
        updatedAt: serverTimestamp(),
      });
    });

    batch.set(
      doc(db, 'settings', 'public'),
      {
        id: 'public',
        brandName: 'BOOSTORA',
        logoUrl: '',
        accentColor: '#A855F7',
        primaryColor: '#A855F7',
        secondaryColor: '#EC4899',
        supportTelegram: '@boostora_support',
        supportEmail: 'yonigedamu92@gmail.com',
        maintenanceMode: false,
        maintenanceMessageEn: 'Scheduled maintenance is underway. Normal service will resume shortly.',
        maintenanceMessageAm: 'የሲስተም ጥገና እየተካሄደ ነው። በቅርቡ ይመለሳል።',
        minDepositCents: 10000,
        maxDepositCents: 50000000,
        minOrderCents: 5000,
        maxOrderCents: 50000000,
        depositsEnabled: true,
        ordersEnabled: true,
        referralsEnabled: true,
        couponsEnabled: true,
        registrationEnabled: true,
        updatedAt: serverTimestamp(),
      },
      { merge: true },
    );

    batch.set(
      doc(db, 'settings', 'payments'),
      {
        id: 'payments',
        telebirrEnabled: true,
        telebirrAccountNumber: '',
        telebirrAccountName: '',
        cbeEnabled: true,
        cbeAccountNumber: '',
        cbeAccountName: '',
        updatedAt: serverTimestamp(),
      },
      { merge: true },
    );

    batch.set(
      doc(db, 'settings', 'referrals'),
      {
        id: 'referrals',
        enabled: true,
        rewardCents: 5000,
        qualifyingMinOrderCents: 50000,
        maxRewardsPerUser: 20,
        updatedAt: serverTimestamp(),
      },
      { merge: true },
    );

    batch.set(
      doc(db, 'settings', 'legal'),
      {
        id: 'legal',
        ...DEFAULT_LEGAL_CONTENT,
        updatedAt: serverTimestamp(),
      },
      { merge: true },
    );

    const logId = makeId('aud');
    batch.set(doc(db, 'audit_logs', logId), {
      id: logId,
      actorUid: adminUid,
      actorRole: adminRole,
      action: 'catalog.seed_defaults',
      targetCollection: 'services',
      targetId: 'default_catalog',
      reason: 'Initialized default legitimate social service catalog and platform settings',
      createdAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'catalog_seed');
  }
}

export interface AdminSnapshotData {
  users: UserProfile[];
  admins: AdminUser[];
  roles: RoleDefinition[];
  wallets: Wallet[];
  orders: OrderItem[];
  deposits: DepositItem[];
  ledger: LedgerEntry[];
  coupons: CouponItem[];
  tickets: TicketItem[];
  reports: UserReport[];
  referrals: ReferralItem[];
  rewards: ReferralRewardItem[];
  auditLogs: AuditLogItem[];
  contentVersions: ContentVersionItem[];
  legalAcceptances: LegalAcceptanceItem[];
  notificationTemplates: NotificationTemplateItem[];
  scheduledNotifications: ScheduledNotificationItem[];
  quickReplies: QuickReplyItem[];
  loginEvents: LoginEventItem[];
  userSessions: UserSessionItem[];
  blockedTargets: BlockedTargetItem[];
}

export async function fetchAdminSnapshot(): Promise<AdminSnapshotData> {
  try {
    const [
      uSnap,
      aSnap,
      roleSnap,
      wSnap,
      oSnap,
      dSnap,
      lSnap,
      cSnap,
      tSnap,
      rSnap,
      refSnap,
      rewSnap,
      audSnap,
      cvSnap,
      laSnap,
      ntSnap,
      snSnap,
      qrSnap,
      leSnap,
      usSnap,
      btSnap,
    ] = await Promise.all([
      getDocs(query(collection(db, 'users'), limit(300))),
      getDocs(query(collection(db, 'admin_users'), limit(100))),
      getDocs(query(collection(db, 'roles'), limit(20))).catch(() => ({ docs: [] })),
      getDocs(query(collection(db, 'wallets'), limit(300))),
      getDocs(query(collection(db, 'orders'), limit(300))),
      getDocs(query(collection(db, 'deposits'), limit(300))),
      getDocs(query(collection(db, 'ledger_entries'), limit(300))),
      getDocs(query(collection(db, 'coupons'), limit(100))).catch(() => ({ docs: [] })),
      getDocs(query(collection(db, 'tickets'), limit(200))),
      getDocs(query(collection(db, 'reports'), limit(150))),
      getDocs(query(collection(db, 'referrals'), limit(200))),
      getDocs(query(collection(db, 'referral_rewards'), limit(200))),
      getDocs(query(collection(db, 'audit_logs'), limit(300))),
      getDocs(query(collection(db, 'content_versions'), limit(100))).catch(() => ({ docs: [] })),
      getDocs(query(collection(db, 'legal_acceptances'), limit(200))).catch(() => ({ docs: [] })),
      getDocs(query(collection(db, 'notification_templates'), limit(100))).catch(() => ({ docs: [] })),
      getDocs(query(collection(db, 'scheduled_notifications'), limit(100))).catch(() => ({ docs: [] })),
      getDocs(query(collection(db, 'quick_replies'), limit(100))).catch(() => ({ docs: [] })),
      getDocs(query(collection(db, 'login_events'), limit(200))).catch(() => ({ docs: [] })),
      getDocs(query(collection(db, 'user_sessions'), limit(200))).catch(() => ({ docs: [] })),
      getDocs(query(collection(db, 'blocked_targets'), limit(200))).catch(() => ({ docs: [] })),
    ]);

    const sortDesc = <T extends { createdAt?: Timestamp }>(arr: T[]) =>
      arr.sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));

    return {
      users: sortDesc(uSnap.docs.map((d) => d.data() as UserProfile)),
      admins: aSnap.docs.map((d) => d.data() as AdminUser),
      roles: roleSnap.docs.map((d) => d.data() as RoleDefinition),
      wallets: wSnap.docs.map((d) => d.data() as Wallet),
      orders: sortDesc(oSnap.docs.map((d) => d.data() as OrderItem)),
      deposits: sortDesc(dSnap.docs.map((d) => d.data() as DepositItem)),
      ledger: sortDesc(lSnap.docs.map((d) => d.data() as LedgerEntry)),
      coupons: sortDesc(cSnap.docs.map((d) => d.data() as CouponItem)),
      tickets: sortDesc(tSnap.docs.map((d) => d.data() as TicketItem)),
      reports: sortDesc(rSnap.docs.map((d) => d.data() as UserReport)),
      referrals: sortDesc(refSnap.docs.map((d) => d.data() as ReferralItem)),
      rewards: sortDesc(rewSnap.docs.map((d) => d.data() as ReferralRewardItem)),
      auditLogs: sortDesc(audSnap.docs.map((d) => d.data() as AuditLogItem)),
      contentVersions: sortDesc(cvSnap.docs.map((d) => d.data() as ContentVersionItem)),
      legalAcceptances: laSnap.docs
        .map((d) => d.data() as LegalAcceptanceItem)
        .sort((a, b) => (b.acceptedAt?.toMillis?.() ?? 0) - (a.acceptedAt?.toMillis?.() ?? 0)),
      notificationTemplates: ntSnap.docs.map((d) => d.data() as NotificationTemplateItem),
      scheduledNotifications: sortDesc(snSnap.docs.map((d) => d.data() as ScheduledNotificationItem)),
      quickReplies: qrSnap.docs.map((d) => d.data() as QuickReplyItem),
      loginEvents: sortDesc(leSnap.docs.map((d) => d.data() as LoginEventItem)),
      userSessions: sortDesc(usSnap.docs.map((d) => d.data() as UserSessionItem)),
      blockedTargets: sortDesc(btSnap.docs.map((d) => d.data() as BlockedTargetItem)),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'admin_snapshot');
  }
}

export async function adminReviewDepositTransaction(params: {
  depositId: string;
  adminUid: string;
  adminRole: RoleId;
  decision: 'approved' | 'rejected';
  reason: string;
}): Promise<void> {
  if (!params.reason.trim()) throw new Error('Reason is required');
  const entryId = makeId('led');
  const payEventId = makeId('pev');
  const notifId = makeId('ntf');
  const logId = makeId('aud');

  try {
    await runTransaction(db, async (tx) => {
      const depSnap = await tx.get(doc(db, 'deposits', params.depositId));
      if (!depSnap.exists()) throw new Error('Deposit not found');
      const dep = depSnap.data() as DepositItem;
      if (dep.status !== 'pending') throw new Error('Deposit has already been processed');

      const walletSnap = await tx.get(doc(db, 'wallets', dep.uid));
      if (!walletSnap.exists()) throw new Error('User wallet not found');
      const wallet = walletSnap.data() as Wallet;

      if (params.decision === 'approved') {
        const newBalance = wallet.balanceCents + dep.amountCents;

        tx.update(doc(db, 'deposits', params.depositId), {
          status: 'approved',
          reviewedByUid: params.adminUid,
          reviewedAt: serverTimestamp(),
        });

        tx.update(doc(db, 'wallets', dep.uid), {
          balanceCents: newBalance,
          lastLedgerEntryId: entryId,
          updatedAt: serverTimestamp(),
        });

        tx.set(doc(db, 'ledger_entries', entryId), {
          id: entryId,
          uid: dep.uid,
          type: 'deposit_credit',
          amountCents: dep.amountCents,
          balanceAfterCents: newBalance,
          referenceType: 'deposit',
          referenceId: dep.id,
          reason: `Verified ${dep.method.toUpperCase()} deposit (${dep.reference}): ${params.reason.trim()}`,
          idempotencyKey: `dep_approve_${dep.id}`,
          createdByUid: params.adminUid,
          createdAt: serverTimestamp(),
        });

        tx.set(doc(db, 'notifications', notifId), {
          id: notifId,
          uid: dep.uid,
          type: 'deposit',
          titleEn: 'Deposit Approved',
          titleAm: 'ተቀማጭዎ ጸድቋል',
          bodyEn: `Reference ${dep.reference} was verified and credited to your wallet.`,
          bodyAm: `መለያ ${dep.reference} ተረጋግጦ ወደ ዋሌትዎ ገብቷል።`,
          linkTab: 'wallet',
          isRead: false,
          createdAt: serverTimestamp(),
        });
      } else {
        tx.update(doc(db, 'deposits', params.depositId), {
          status: 'rejected',
          reviewedByUid: params.adminUid,
          rejectionReason: params.reason.trim().slice(0, 400),
          reviewedAt: serverTimestamp(),
        });

        tx.set(doc(db, 'notifications', notifId), {
          id: notifId,
          uid: dep.uid,
          type: 'deposit',
          titleEn: 'Deposit Rejected',
          titleAm: 'ተቀማጭዎ ውድቅ ተደርጓል',
          bodyEn: `Reference ${dep.reference} rejected: ${params.reason.trim()}`,
          bodyAm: `መለያ ${dep.reference} ውድቅ ተደርጓል: ${params.reason.trim()}`,
          linkTab: 'wallet',
          isRead: false,
          createdAt: serverTimestamp(),
        });
      }

      tx.set(doc(db, 'payment_events', payEventId), {
        id: payEventId,
        depositId: dep.id,
        method: dep.method,
        eventType: params.decision,
        actorUid: params.adminUid,
        summary: `${params.decision.toUpperCase()} by ${params.adminRole}: ${params.reason.trim()}`,
        createdAt: serverTimestamp(),
      });

      tx.set(doc(db, 'audit_logs', logId), {
        id: logId,
        actorUid: params.adminUid,
        actorRole: params.adminRole,
        action: `deposit.${params.decision}`,
        targetCollection: 'deposits',
        targetId: dep.id,
        oldValue: JSON.stringify({ status: 'pending' }),
        newValue: JSON.stringify({ status: params.decision, amountCents: dep.amountCents }),
        reason: params.reason.trim().slice(0, 400),
        createdAt: serverTimestamp(),
      });
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `deposits/${params.depositId}`);
  }
}

export async function adminAdjustWalletTransaction(params: {
  targetUid: string;
  adminUid: string;
  adminRole: RoleId;
  deltaCents: number;
  type: 'admin_credit' | 'admin_debit' | 'reversal';
  reason: string;
  freeze?: boolean;
  freezeReason?: string;
}): Promise<void> {
  if (!params.reason.trim()) throw new Error('Reason is required');
  const entryId = makeId('led');
  const notifId = makeId('ntf');
  const logId = makeId('aud');

  try {
    await runTransaction(db, async (tx) => {
      const walletSnap = await tx.get(doc(db, 'wallets', params.targetUid));
      if (!walletSnap.exists()) throw new Error('Wallet not found');
      const wallet = walletSnap.data() as Wallet;

      const delta = Math.trunc(params.deltaCents);
      const newBalance = wallet.balanceCents + delta;
      if (newBalance < 0) throw new Error('Wallet balance cannot become negative');

      const updatePayload: Record<string, unknown> = {
        balanceCents: newBalance,
        updatedAt: serverTimestamp(),
      };
      if (typeof params.freeze === 'boolean') {
        updatePayload.frozen = params.freeze;
        updatePayload.freezeReason = params.freeze ? (params.freezeReason || params.reason).slice(0, 300) : '';
      }
      if (delta !== 0) {
        updatePayload.lastLedgerEntryId = entryId;
      }

      tx.update(doc(db, 'wallets', params.targetUid), updatePayload);

      if (delta !== 0) {
        tx.set(doc(db, 'ledger_entries', entryId), {
          id: entryId,
          uid: params.targetUid,
          type: params.type,
          amountCents: delta,
          balanceAfterCents: newBalance,
          referenceType: 'manual',
          referenceId: logId,
          reason: params.reason.trim().slice(0, 400),
          idempotencyKey: `adj_${logId}`,
          createdByUid: params.adminUid,
          createdAt: serverTimestamp(),
        });
      }

      tx.set(doc(db, 'notifications', notifId), {
        id: notifId,
        uid: params.targetUid,
        type: 'wallet',
        titleEn: 'Wallet Updated',
        titleAm: 'የዋሌት ሂሳብ ተዘምኗል',
        bodyEn: params.reason.trim().slice(0, 300),
        bodyAm: params.reason.trim().slice(0, 300),
        linkTab: 'wallet',
        isRead: false,
        createdAt: serverTimestamp(),
      });

      tx.set(doc(db, 'audit_logs', logId), {
        id: logId,
        actorUid: params.adminUid,
        actorRole: params.adminRole,
        action: 'wallet.adjust',
        targetCollection: 'wallets',
        targetId: params.targetUid,
        oldValue: JSON.stringify({ balanceCents: wallet.balanceCents, frozen: wallet.frozen }),
        newValue: JSON.stringify({ balanceCents: newBalance, frozen: params.freeze ?? wallet.frozen }),
        reason: params.reason.trim().slice(0, 400),
        createdAt: serverTimestamp(),
      });
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `wallets/${params.targetUid}`);
  }
}

export async function adminUpdateOrderTransaction(params: {
  orderId: string;
  adminUid: string;
  adminRole: RoleId;
  nextStatus: OrderStatus;
  reason: string;
  assignedAdminUid?: string;
  deliveryLinks?: string[];
  deliveryNotes?: string;
  adminNotes?: string;
  refundAmountCents?: number;
}): Promise<void> {
  if (!params.reason.trim()) throw new Error('Reason is required');
  const entryId = makeId('led');
  const eventId = makeId('oev');
  const notifId = makeId('ntf');
  const logId = makeId('aud');

  try {
    await runTransaction(db, async (tx) => {
      const orderSnap = await tx.get(doc(db, 'orders', params.orderId));
      if (!orderSnap.exists()) throw new Error('Order not found');
      const order = orderSnap.data() as OrderItem;

      const isSameStatusReassign =
        order.status === params.nextStatus &&
        (order.status === 'requested' || order.status === 'accepted' || order.status === 'in_progress');
      const allowed = ALLOWED_ORDER_TRANSITIONS[order.status] || [];
      if (!isSameStatusReassign && !allowed.includes(params.nextStatus)) {
        throw new Error(`Invalid status transition ${order.status} -> ${params.nextStatus}`);
      }

      const isRefundTransition =
        params.nextStatus === 'rejected' ||
        params.nextStatus === 'cancelled' ||
        params.nextStatus === 'refunded';

      let refundDelta = 0;
      let newRefundedCents = order.refundedCents;

      if (params.nextStatus === 'rejected' || params.nextStatus === 'cancelled') {
        refundDelta = order.totalCents - order.refundedCents;
        newRefundedCents = order.totalCents;
      } else if (params.nextStatus === 'refunded') {
        const requestedRefund = Math.trunc(params.refundAmountCents ?? order.totalCents - order.refundedCents);
        if (requestedRefund <= 0 || order.refundedCents + requestedRefund > order.totalCents) {
          throw new Error('Invalid refund amount');
        }
        refundDelta = requestedRefund;
        newRefundedCents = order.refundedCents + requestedRefund;
      }

      if (isRefundTransition && refundDelta > 0) {
        const walletSnap = await tx.get(doc(db, 'wallets', order.uid));
        if (!walletSnap.exists()) throw new Error('User wallet missing');
        const wallet = walletSnap.data() as Wallet;
        const newBalance = wallet.balanceCents + refundDelta;

        tx.update(doc(db, 'wallets', order.uid), {
          balanceCents: newBalance,
          lastLedgerEntryId: entryId,
          updatedAt: serverTimestamp(),
        });

        tx.set(doc(db, 'ledger_entries', entryId), {
          id: entryId,
          uid: order.uid,
          type: 'order_refund_credit',
          amountCents: refundDelta,
          balanceAfterCents: newBalance,
          referenceType: 'order',
          referenceId: order.id,
          reason: `Order ${order.orderNumber} ${params.nextStatus}: ${params.reason.trim()}`,
          idempotencyKey: `ord_ref_${order.id}_${logId}`,
          createdByUid: params.adminUid,
          createdAt: serverTimestamp(),
        });
      }

      const orderUpdate: Record<string, unknown> = {
        status: params.nextStatus,
        refundedCents: newRefundedCents,
        updatedAt: serverTimestamp(),
      };
      if (params.nextStatus !== 'refunded') {
        orderUpdate.assignedAdminUid = params.assignedAdminUid || order.assignedAdminUid || params.adminUid;
      }
      if (params.deliveryLinks && params.nextStatus !== 'refunded' && params.nextStatus !== 'rejected' && params.nextStatus !== 'cancelled') {
        orderUpdate.deliveryLinks = params.deliveryLinks.slice(0, 10);
      }
      if (params.deliveryNotes !== undefined && params.nextStatus !== 'refunded') {
        orderUpdate.deliveryNotes = params.deliveryNotes.slice(0, 1500);
      }
      if (params.adminNotes !== undefined) {
        orderUpdate.adminNotes = params.adminNotes.slice(0, 1500);
      }

      tx.update(doc(db, 'orders', params.orderId), orderUpdate);

      tx.set(doc(db, 'order_events', eventId), {
        id: eventId,
        orderId: order.id,
        uid: order.uid,
        fromStatus: order.status,
        toStatus: params.nextStatus,
        actorUid: params.adminUid,
        note: params.reason.trim().slice(0, 500),
        createdAt: serverTimestamp(),
      });

      tx.set(doc(db, 'notifications', notifId), {
        id: notifId,
        uid: order.uid,
        type: 'order',
        titleEn: `Order ${order.orderNumber} -> ${params.nextStatus}`,
        titleAm: `ትዕዛዝ ${order.orderNumber} ሁኔታ ተዘምኗል`,
        bodyEn: params.reason.trim().slice(0, 300),
        bodyAm: params.reason.trim().slice(0, 300),
        linkTab: 'orders',
        isRead: false,
        createdAt: serverTimestamp(),
      });

      tx.set(doc(db, 'audit_logs', logId), {
        id: logId,
        actorUid: params.adminUid,
        actorRole: params.adminRole,
        action: isSameStatusReassign ? 'order.assign' : `order.${params.nextStatus}`,
        targetCollection: 'orders',
        targetId: order.id,
        oldValue: JSON.stringify({ status: order.status, refundedCents: order.refundedCents, assignedAdminUid: order.assignedAdminUid }),
        newValue: JSON.stringify({ status: params.nextStatus, refundedCents: newRefundedCents, assignedAdminUid: orderUpdate.assignedAdminUid }),
        reason: params.reason.trim().slice(0, 400),
        createdAt: serverTimestamp(),
      });
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `orders/${params.orderId}`);
  }
}

export async function adminBulkUpdateOrders(params: {
  orderIds: string[];
  adminUid: string;
  adminRole: RoleId;
  nextStatus?: OrderStatus;
  assignedAdminUid?: string;
  reason: string;
}): Promise<{ succeeded: number; skipped: number }> {
  let succeeded = 0;
  let skipped = 0;
  for (const orderId of params.orderIds.slice(0, 25)) {
    try {
      const snap = await getDoc(doc(db, 'orders', orderId));
      if (!snap.exists()) {
        skipped += 1;
        continue;
      }
      const order = snap.data() as OrderItem;
      await adminUpdateOrderTransaction({
        orderId,
        adminUid: params.adminUid,
        adminRole: params.adminRole,
        nextStatus: params.nextStatus || order.status,
        assignedAdminUid: params.assignedAdminUid,
        reason: params.reason,
      });
      succeeded += 1;
    } catch {
      skipped += 1;
    }
  }
  return { succeeded, skipped };
}

export async function adminManageUser(params: {
  targetUid: string;
  adminUid: string;
  adminRole: RoleId;
  action: 'suspend' | 'ban' | 'activate' | 'anonymize' | 'update_notes' | 'force_logout' | 'edit_profile';
  reason: string;
  internalNotes?: string;
  editName?: string;
  editPhone?: string;
}): Promise<void> {
  if (!params.reason.trim()) throw new Error('Reason is required');
  const logId = makeId('aud');
  try {
    const userRef = doc(db, 'users', params.targetUid);
    const snap = await getDoc(userRef);
    if (!snap.exists()) throw new Error('User not found');
    const existing = snap.data() as UserProfile;

    const batch = writeBatch(db);
    if (params.action === 'suspend') {
      batch.update(userRef, { status: 'suspended', updatedAt: serverTimestamp() });
    } else if (params.action === 'ban') {
      batch.update(userRef, { status: 'banned', tokensRevokedAt: serverTimestamp(), updatedAt: serverTimestamp() });
    } else if (params.action === 'activate') {
      batch.update(userRef, { status: 'active', updatedAt: serverTimestamp() });
    } else if (params.action === 'anonymize') {
      batch.update(userRef, {
        name: 'Deleted User',
        email: `deleted_${params.targetUid.slice(0, 8)}@anonymized.local`,
        phone: '+251900000000',
        status: 'anonymized',
        updatedAt: serverTimestamp(),
      });
    } else if (params.action === 'update_notes') {
      batch.update(userRef, {
        internalNotes: (params.internalNotes || '').slice(0, 1000),
        updatedAt: serverTimestamp(),
      });
    } else if (params.action === 'force_logout') {
      batch.update(userRef, { tokensRevokedAt: serverTimestamp(), updatedAt: serverTimestamp() });
    } else if (params.action === 'edit_profile') {
      batch.update(userRef, {
        name: (params.editName || existing.name).trim().slice(0, 100),
        phone: (params.editPhone || existing.phone).trim().slice(0, 20),
        updatedAt: serverTimestamp(),
      });
    }

    batch.set(doc(db, 'audit_logs', logId), {
      id: logId,
      actorUid: params.adminUid,
      actorRole: params.adminRole,
      action: `user.${params.action}`,
      targetCollection: 'users',
      targetId: params.targetUid,
      oldValue: JSON.stringify({ status: existing.status, name: existing.name }),
      newValue: JSON.stringify({ action: params.action, name: params.editName }),
      reason: params.reason.trim().slice(0, 400),
      createdAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${params.targetUid}`);
  }
}

export async function adminUpsertAdminUser(params: {
  targetUid: string;
  email: string;
  roleId: RoleId;
  isActive: boolean;
  adminUid: string;
  adminRole: RoleId;
  reason: string;
  remove?: boolean;
}): Promise<void> {
  if (params.adminRole !== 'super_admin') throw new Error('Only super_admin can modify roles');
  if (!params.reason.trim()) throw new Error('Reason is required');

  const allAdminsSnap = await getDocs(query(collection(db, 'admin_users'), limit(100)));
  const activeSuperAdmins = allAdminsSnap.docs
    .map((d) => d.data() as AdminUser)
    .filter((a) => a.roleId === 'super_admin' && a.isActive);

  const isTargetLastSuperAdmin =
    activeSuperAdmins.length <= 1 && activeSuperAdmins.some((a) => a.uid === params.targetUid);

  if (isTargetLastSuperAdmin && (params.remove || !params.isActive || params.roleId !== 'super_admin')) {
    throw new Error('Cannot remove or demote the last active super_admin');
  }

  const logId = makeId('aud');
  try {
    const batch = writeBatch(db);
    const ref = doc(db, 'admin_users', params.targetUid);
    const existingSnap = await getDoc(ref);

    if (params.remove) {
      batch.delete(ref);
    } else if (existingSnap.exists()) {
      batch.update(ref, {
        roleId: params.roleId,
        isActive: params.isActive,
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.set(ref, {
        uid: params.targetUid,
        email: params.email.trim(),
        roleId: params.roleId,
        isActive: params.isActive,
        totpEnabled: false,
        addedByUid: params.adminUid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    batch.set(doc(db, 'audit_logs', logId), {
      id: logId,
      actorUid: params.adminUid,
      actorRole: params.adminRole,
      action: params.remove ? 'admin.remove' : 'admin.upsert',
      targetCollection: 'admin_users',
      targetId: params.targetUid,
      newValue: JSON.stringify({ roleId: params.roleId, isActive: params.isActive, removed: Boolean(params.remove) }),
      reason: params.reason.trim().slice(0, 400),
      createdAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `admin_users/${params.targetUid}`);
  }
}

export async function adminSaveService(params: {
  service: Omit<ServiceItem, 'createdAt' | 'updatedAt'>;
  isNew: boolean;
  adminUid: string;
  adminRole: RoleId;
  reason: string;
}): Promise<void> {
  const logId = makeId('aud');
  try {
    const batch = writeBatch(db);
    const ref = doc(db, 'services', params.service.id);
    if (params.isNew) {
      batch.set(ref, {
        ...params.service,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.update(ref, {
        ...params.service,
        updatedAt: serverTimestamp(),
      });
    }
    batch.set(doc(db, 'audit_logs', logId), {
      id: logId,
      actorUid: params.adminUid,
      actorRole: params.adminRole,
      action: params.isNew ? 'service.create' : 'service.update',
      targetCollection: 'services',
      targetId: params.service.id,
      newValue: JSON.stringify({ priceCents: params.service.priceCents, isEnabled: params.service.isEnabled }),
      reason: params.reason.trim() || 'Catalog update',
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `services/${params.service.id}`);
  }
}

export async function adminTogglePlatform(params: {
  platform: PlatformItem;
  adminUid: string;
  adminRole: RoleId;
}): Promise<void> {
  const logId = makeId('aud');
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'platforms', params.platform.id), {
      isEnabled: !params.platform.isEnabled,
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'audit_logs', logId), {
      id: logId,
      actorUid: params.adminUid,
      actorRole: params.adminRole,
      action: 'platform.toggle',
      targetCollection: 'platforms',
      targetId: params.platform.id,
      newValue: JSON.stringify({ isEnabled: !params.platform.isEnabled }),
      reason: 'Platform visibility toggle',
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `platforms/${params.platform.id}`);
  }
}

export async function adminSaveSettingsDoc(params: {
  docId: 'public' | 'payments' | 'referrals' | 'legal';
  data: Record<string, unknown>;
  adminUid: string;
  adminRole: RoleId;
  reason: string;
}): Promise<void> {
  const logId = makeId('aud');
  try {
    const batch = writeBatch(db);
    batch.set(
      doc(db, 'settings', params.docId),
      {
        ...params.data,
        id: params.docId,
        updatedAt: serverTimestamp(),
      },
      { merge: true },
    );
    batch.set(doc(db, 'audit_logs', logId), {
      id: logId,
      actorUid: params.adminUid,
      actorRole: params.adminRole,
      action: `settings.update_${params.docId}`,
      targetCollection: 'settings',
      targetId: params.docId,
      reason: params.reason.trim() || 'Settings updated',
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `settings/${params.docId}`);
  }
}

export async function adminPublishAnnouncement(params: {
  titleEn: string;
  titleAm: string;
  bodyEn: string;
  bodyAm: string;
  targetAudience: 'all' | 'active_users';
  adminUid: string;
  adminRole: RoleId;
}): Promise<void> {
  const id = makeId('ann');
  const logId = makeId('aud');
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'announcements', id), {
      id,
      titleEn: params.titleEn.trim().slice(0, 140),
      titleAm: params.titleAm.trim().slice(0, 140),
      bodyEn: params.bodyEn.trim().slice(0, 1200),
      bodyAm: params.bodyAm.trim().slice(0, 1200),
      targetAudience: params.targetAudience,
      isPublished: true,
      createdByUid: params.adminUid,
      createdAt: serverTimestamp(),
    });
    batch.set(doc(db, 'audit_logs', logId), {
      id: logId,
      actorUid: params.adminUid,
      actorRole: params.adminRole,
      action: 'announcement.publish',
      targetCollection: 'announcements',
      targetId: id,
      reason: 'Published platform announcement',
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, 'announcements');
  }
}

export async function adminSendDirectNotification(params: {
  targetUid: string;
  titleEn: string;
  titleAm: string;
  bodyEn: string;
  bodyAm: string;
  adminUid: string;
  adminRole: RoleId;
}): Promise<void> {
  const id = makeId('ntf');
  const logId = makeId('aud');
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'notifications', id), {
      id,
      uid: params.targetUid,
      type: 'announcement',
      titleEn: params.titleEn.trim().slice(0, 140),
      titleAm: params.titleAm.trim().slice(0, 140),
      bodyEn: params.bodyEn.trim().slice(0, 500),
      bodyAm: params.bodyAm.trim().slice(0, 500),
      isRead: false,
      createdAt: serverTimestamp(),
    });
    batch.set(doc(db, 'audit_logs', logId), {
      id: logId,
      actorUid: params.adminUid,
      actorRole: params.adminRole,
      action: 'notification.direct_send',
      targetCollection: 'notifications',
      targetId: id,
      reason: `Direct notification to ${params.targetUid}`,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, 'notifications');
  }
}

export async function adminSaveTotpConfig(uid: string, sealedSecret: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'admin_users', uid), {
      totpEnabled: true,
      totpSecretHash: sealedSecret,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `admin_users/${uid}`);
  }
}

export async function adminReviewReferralReward(params: {
  rewardId: string;
  referralId: string;
  referrerUid: string;
  rewardCents: number;
  decision: 'approved' | 'reversed';
  adminUid: string;
  adminRole: RoleId;
  reason: string;
}): Promise<void> {
  const logId = makeId('aud');
  const entryId = makeId('led');
  try {
    await runTransaction(db, async (tx) => {
      const rewRef = doc(db, 'referral_rewards', params.rewardId);
      const rewSnap = await tx.get(rewRef);
      if (!rewSnap.exists()) throw new Error('Referral reward not found');
      const rew = rewSnap.data() as ReferralRewardItem;

      if (params.decision === 'approved' && rew.status === 'pending') {
        const walletSnap = await tx.get(doc(db, 'wallets', params.referrerUid));
        if (!walletSnap.exists()) throw new Error('Referrer wallet missing');
        const wallet = walletSnap.data() as Wallet;
        const newBal = wallet.balanceCents + params.rewardCents;

        tx.update(doc(db, 'wallets', params.referrerUid), {
          balanceCents: newBal,
          lastLedgerEntryId: entryId,
          updatedAt: serverTimestamp(),
        });
        tx.set(doc(db, 'ledger_entries', entryId), {
          id: entryId,
          uid: params.referrerUid,
          type: 'referral_credit',
          amountCents: params.rewardCents,
          balanceAfterCents: newBal,
          referenceType: 'referral_reward',
          referenceId: params.rewardId,
          reason: `Referral reward approved: ${params.reason}`,
          idempotencyKey: `ref_app_${params.rewardId}`,
          createdByUid: params.adminUid,
          createdAt: serverTimestamp(),
        });
        tx.update(rewRef, { status: 'approved', reviewedByUid: params.adminUid });
        tx.update(doc(db, 'referrals', params.referralId), { status: 'qualified' });
      } else if (params.decision === 'reversed' && rew.status === 'approved') {
        const walletSnap = await tx.get(doc(db, 'wallets', params.referrerUid));
        if (!walletSnap.exists()) throw new Error('Referrer wallet missing');
        const wallet = walletSnap.data() as Wallet;
        const newBal = Math.max(0, wallet.balanceCents - params.rewardCents);
        const debit = newBal - wallet.balanceCents;

        if (debit !== 0) {
          tx.update(doc(db, 'wallets', params.referrerUid), {
            balanceCents: newBal,
            lastLedgerEntryId: entryId,
            updatedAt: serverTimestamp(),
          });
          tx.set(doc(db, 'ledger_entries', entryId), {
            id: entryId,
            uid: params.referrerUid,
            type: 'reversal',
            amountCents: debit,
            balanceAfterCents: newBal,
            referenceType: 'referral_reward',
            referenceId: params.rewardId,
            reason: `Referral reward reversed: ${params.reason}`,
            idempotencyKey: `ref_rev_${params.rewardId}`,
            createdByUid: params.adminUid,
            createdAt: serverTimestamp(),
          });
        }
        tx.update(rewRef, { status: 'reversed', reviewedByUid: params.adminUid });
        tx.update(doc(db, 'referrals', params.referralId), { status: 'rejected' });
      }

      tx.set(doc(db, 'audit_logs', logId), {
        id: logId,
        actorUid: params.adminUid,
        actorRole: params.adminRole,
        action: `referral.${params.decision}`,
        targetCollection: 'referral_rewards',
        targetId: params.rewardId,
        reason: params.reason.trim().slice(0, 400),
        createdAt: serverTimestamp(),
      });
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `referral_rewards/${params.rewardId}`);
  }
}

// --- Extended Admin Operations: Roles, Catalog, Coupons, Content CMS, Support, Notifications, Security ---

export async function adminSaveRolePermissions(params: {
  role: RoleDefinition;
  adminUid: string;
  adminRole: RoleId;
  reason: string;
}): Promise<void> {
  if (params.adminRole !== 'super_admin') throw new Error('Only super_admin can edit role permissions');
  const logId = makeId('aud');
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'roles', params.role.id), {
      id: params.role.id,
      name: params.role.name.trim().slice(0, 64),
      description: params.role.description.trim().slice(0, 300),
      permissionKeys: params.role.permissionKeys.slice(0, 50),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'audit_logs', logId), {
      id: logId,
      actorUid: params.adminUid,
      actorRole: params.adminRole,
      action: 'role.update_permissions',
      targetCollection: 'roles',
      targetId: params.role.id,
      newValue: JSON.stringify({ permissionKeys: params.role.permissionKeys }),
      reason: params.reason.trim() || 'Role permissions updated',
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `roles/${params.role.id}`);
  }
}

export async function adminSavePlatform(params: {
  platform: Omit<PlatformItem, 'updatedAt'>;
  isNew: boolean;
  adminUid: string;
  adminRole: RoleId;
}): Promise<void> {
  const logId = makeId('aud');
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'platforms', params.platform.id), {
      ...params.platform,
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'audit_logs', logId), {
      id: logId,
      actorUid: params.adminUid,
      actorRole: params.adminRole,
      action: params.isNew ? 'platform.create' : 'platform.update',
      targetCollection: 'platforms',
      targetId: params.platform.id,
      reason: `Saved platform ${params.platform.nameEn}`,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `platforms/${params.platform.id}`);
  }
}

export async function adminSaveCategory(params: {
  category: Omit<CategoryItem, 'updatedAt'>;
  isNew: boolean;
  adminUid: string;
  adminRole: RoleId;
}): Promise<void> {
  const logId = makeId('aud');
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'categories', params.category.id), {
      ...params.category,
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'audit_logs', logId), {
      id: logId,
      actorUid: params.adminUid,
      actorRole: params.adminRole,
      action: params.isNew ? 'category.create' : 'category.update',
      targetCollection: 'categories',
      targetId: params.category.id,
      reason: `Saved category ${params.category.nameEn}`,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `categories/${params.category.id}`);
  }
}

export async function adminDeleteCatalogDoc(params: {
  collectionName: 'platforms' | 'categories' | 'services' | 'coupons' | 'announcements';
  docId: string;
  adminUid: string;
  adminRole: RoleId;
  reason: string;
}): Promise<void> {
  const logId = makeId('aud');
  try {
    await deleteDoc(doc(db, params.collectionName, params.docId));
    await setDoc(doc(db, 'audit_logs', logId), {
      id: logId,
      actorUid: params.adminUid,
      actorRole: params.adminRole,
      action: `${params.collectionName}.delete`,
      targetCollection: params.collectionName,
      targetId: params.docId,
      reason: params.reason.trim() || 'Deleted catalog item',
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `${params.collectionName}/${params.docId}`);
  }
}

export async function adminBulkAdjustServicePrices(params: {
  serviceIds: string[];
  mode: 'percent' | 'fixed_cents';
  deltaValue: number;
  adminUid: string;
  adminRole: RoleId;
  reason: string;
}): Promise<number> {
  const logId = makeId('aud');
  try {
    const batch = writeBatch(db);
    let updated = 0;
    for (const id of params.serviceIds.slice(0, 100)) {
      const snap = await getDoc(doc(db, 'services', id));
      if (!snap.exists()) continue;
      const svc = snap.data() as ServiceItem;
      const nextPrice =
        params.mode === 'percent'
          ? Math.max(100, Math.round(svc.priceCents * (1 + params.deltaValue / 100)))
          : Math.max(100, svc.priceCents + Math.round(params.deltaValue));
      batch.update(doc(db, 'services', id), {
        priceCents: nextPrice,
        updatedAt: serverTimestamp(),
      });
      updated += 1;
    }
    batch.set(doc(db, 'audit_logs', logId), {
      id: logId,
      actorUid: params.adminUid,
      actorRole: params.adminRole,
      action: 'services.bulk_price_adjust',
      targetCollection: 'services',
      targetId: `${updated}_services`,
      newValue: JSON.stringify({ mode: params.mode, deltaValue: params.deltaValue }),
      reason: params.reason.trim() || 'Bulk price adjustment',
      createdAt: serverTimestamp(),
    });
    await batch.commit();
    return updated;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, 'services/bulk');
  }
}

export async function adminSaveCoupon(params: {
  coupon: Omit<CouponItem, 'createdAt' | 'updatedAt'>;
  isNew: boolean;
  adminUid: string;
  adminRole: RoleId;
}): Promise<void> {
  const code = params.coupon.code.trim().toUpperCase();
  const logId = makeId('aud');
  try {
    const batch = writeBatch(db);
    const ref = doc(db, 'coupons', code);
    const payload = {
      ...params.coupon,
      id: code,
      code,
      updatedAt: serverTimestamp(),
    };
    if (params.isNew) {
      batch.set(ref, { ...payload, createdAt: serverTimestamp() });
    } else {
      batch.update(ref, payload);
    }
    batch.set(doc(db, 'audit_logs', logId), {
      id: logId,
      actorUid: params.adminUid,
      actorRole: params.adminRole,
      action: params.isNew ? 'coupon.create' : 'coupon.update',
      targetCollection: 'coupons',
      targetId: code,
      newValue: JSON.stringify({ discountType: params.coupon.discountType, discountValue: params.coupon.discountValue, isEnabled: params.coupon.isEnabled }),
      reason: `Saved coupon ${code}`,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `coupons/${code}`);
  }
}

export async function adminSaveLegalWithVersion(params: {
  legal: LegalSettings;
  pageKey: string;
  bumpTermsVersion?: boolean;
  bumpPrivacyVersion?: boolean;
  summary: string;
  adminUid: string;
  adminRole: RoleId;
}): Promise<LegalSettings> {
  const logId = makeId('aud');
  const verId = makeId('ver');
  const nextTerms = (params.legal.termsVersion || 1) + (params.bumpTermsVersion ? 1 : 0);
  const nextPrivacy = (params.legal.privacyVersion || 1) + (params.bumpPrivacyVersion ? 1 : 0);
  const nextLegal: LegalSettings = {
    ...params.legal,
    id: 'legal',
    termsVersion: nextTerms,
    privacyVersion: nextPrivacy,
  };
  const versionNumber = nextTerms + nextPrivacy;
  const snapshotJson = JSON.stringify(nextLegal).slice(0, 49000);

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'settings', 'legal'), {
      ...nextLegal,
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'content_versions', verId), {
      id: verId,
      pageKey: params.pageKey.slice(0, 40),
      versionNumber,
      summary: params.summary.trim().slice(0, 300) || `Updated ${params.pageKey}`,
      snapshotJson,
      actorUid: params.adminUid,
      createdAt: serverTimestamp(),
    });
    batch.set(doc(db, 'audit_logs', logId), {
      id: logId,
      actorUid: params.adminUid,
      actorRole: params.adminRole,
      action: 'legal.update_with_version',
      targetCollection: 'settings',
      targetId: 'legal',
      newValue: JSON.stringify({ pageKey: params.pageKey, termsVersion: nextTerms, privacyVersion: nextPrivacy }),
      reason: params.summary.trim().slice(0, 400) || `Updated ${params.pageKey}`,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
    return nextLegal;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'settings/legal');
  }
}

export async function adminSaveNotificationTemplate(params: {
  template: Omit<NotificationTemplateItem, 'updatedAt'>;
}): Promise<void> {
  try {
    await setDoc(doc(db, 'notification_templates', params.template.id), {
      ...params.template,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `notification_templates/${params.template.id}`);
  }
}

export async function adminDeleteNotificationTemplate(id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'notification_templates', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `notification_templates/${id}`);
  }
}

export async function adminSendGroupNotification(params: {
  targetUids: string[];
  type: NotificationType;
  titleEn: string;
  titleAm: string;
  bodyEn: string;
  bodyAm: string;
  adminUid: string;
  adminRole: RoleId;
  reason: string;
}): Promise<number> {
  const uniqueUids = Array.from(new Set(params.targetUids)).slice(0, 400);
  if (uniqueUids.length === 0) return 0;
  const logId = makeId('aud');
  try {
    const batch = writeBatch(db);
    uniqueUids.forEach((uid) => {
      const id = makeId('ntf');
      batch.set(doc(db, 'notifications', id), {
        id,
        uid,
        type: params.type,
        titleEn: params.titleEn.trim().slice(0, 140),
        titleAm: params.titleAm.trim().slice(0, 140),
        bodyEn: params.bodyEn.trim().slice(0, 500),
        bodyAm: params.bodyAm.trim().slice(0, 500),
        isRead: false,
        createdAt: serverTimestamp(),
      });
    });
    batch.set(doc(db, 'audit_logs', logId), {
      id: logId,
      actorUid: params.adminUid,
      actorRole: params.adminRole,
      action: 'notification.group_send',
      targetCollection: 'notifications',
      targetId: `${uniqueUids.length}_users`,
      reason: params.reason.trim().slice(0, 400) || `Sent notification to ${uniqueUids.length} users`,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
    return uniqueUids.length;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, 'notifications');
  }
}

export async function adminScheduleNotification(params: {
  audience: 'all' | 'active' | 'with_orders' | 'single';
  targetUid?: string;
  titleEn: string;
  titleAm: string;
  bodyEn: string;
  bodyAm: string;
  scheduledAtDate: Date;
  adminUid: string;
}): Promise<string> {
  const id = makeId('sch');
  try {
    await setDoc(doc(db, 'scheduled_notifications', id), {
      id,
      audience: params.audience,
      ...(params.targetUid ? { targetUid: params.targetUid } : {}),
      titleEn: params.titleEn.trim().slice(0, 140),
      titleAm: params.titleAm.trim().slice(0, 140),
      bodyEn: params.bodyEn.trim().slice(0, 500),
      bodyAm: params.bodyAm.trim().slice(0, 500),
      scheduledAt: Timestamp.fromDate(params.scheduledAtDate),
      status: 'scheduled',
      createdByUid: params.adminUid,
      createdAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, 'scheduled_notifications');
  }
}

export async function adminDispatchScheduledNotification(params: {
  item: ScheduledNotificationItem;
  targetUids: string[];
  adminUid: string;
  adminRole: RoleId;
}): Promise<number> {
  const sentCount = await adminSendGroupNotification({
    targetUids: params.targetUids,
    type: 'announcement',
    titleEn: params.item.titleEn,
    titleAm: params.item.titleAm,
    bodyEn: params.item.bodyEn,
    bodyAm: params.item.bodyAm,
    adminUid: params.adminUid,
    adminRole: params.adminRole,
    reason: `Dispatched scheduled notification ${params.item.id}`,
  });
  await updateDoc(doc(db, 'scheduled_notifications', params.item.id), {
    status: 'sent',
    sentAt: serverTimestamp(),
  });
  return sentCount;
}

export async function adminSaveQuickReply(params: {
  reply: Omit<QuickReplyItem, 'updatedAt'>;
}): Promise<void> {
  try {
    await setDoc(doc(db, 'quick_replies', params.reply.id), {
      ...params.reply,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `quick_replies/${params.reply.id}`);
  }
}

export async function adminDeleteQuickReply(id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'quick_replies', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `quick_replies/${id}`);
  }
}

export async function adminAssignTicket(params: {
  ticketId: string;
  assignedAdminUid: string;
  adminUid: string;
  adminRole: RoleId;
}): Promise<void> {
  const logId = makeId('aud');
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'tickets', params.ticketId), {
      assignedAdminUid: params.assignedAdminUid,
      status: 'in_progress',
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'audit_logs', logId), {
      id: logId,
      actorUid: params.adminUid,
      actorRole: params.adminRole,
      action: 'ticket.assign',
      targetCollection: 'tickets',
      targetId: params.ticketId,
      newValue: JSON.stringify({ assignedAdminUid: params.assignedAdminUid }),
      reason: 'Assigned support ticket to staff',
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `tickets/${params.ticketId}`);
  }
}

export async function adminUpdateReportStatus(params: {
  reportId: string;
  status: 'open' | 'reviewed' | 'resolved';
  adminUid: string;
  adminRole: RoleId;
}): Promise<void> {
  const logId = makeId('aud');
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'reports', params.reportId), { status: params.status });
    batch.set(doc(db, 'audit_logs', logId), {
      id: logId,
      actorUid: params.adminUid,
      actorRole: params.adminRole,
      action: `report.${params.status}`,
      targetCollection: 'reports',
      targetId: params.reportId,
      reason: `Updated report status to ${params.status}`,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `reports/${params.reportId}`);
  }
}

export async function adminBlockTarget(params: {
  targetType: 'email' | 'uid' | 'phone';
  value: string;
  reason: string;
  adminUid: string;
  adminRole: RoleId;
}): Promise<void> {
  const id = toBlockedDocId(params.targetType, params.value);
  const logId = makeId('aud');
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'blocked_targets', id), {
      id,
      targetType: params.targetType,
      value: params.value.trim().slice(0, 160),
      reason: params.reason.trim().slice(0, 400),
      blockedByUid: params.adminUid,
      createdAt: serverTimestamp(),
    });
    batch.set(doc(db, 'audit_logs', logId), {
      id: logId,
      actorUid: params.adminUid,
      actorRole: params.adminRole,
      action: 'security.block_target',
      targetCollection: 'blocked_targets',
      targetId: id,
      reason: params.reason.trim().slice(0, 400),
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `blocked_targets/${id}`);
  }
}

export async function adminRemoveBlockedTarget(params: {
  id: string;
  adminUid: string;
  adminRole: RoleId;
}): Promise<void> {
  const logId = makeId('aud');
  try {
    await deleteDoc(doc(db, 'blocked_targets', params.id));
    await setDoc(doc(db, 'audit_logs', logId), {
      id: logId,
      actorUid: params.adminUid,
      actorRole: params.adminRole,
      action: 'security.unblock_target',
      targetCollection: 'blocked_targets',
      targetId: params.id,
      reason: 'Removed target from blocklist',
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `blocked_targets/${params.id}`);
  }
}

export async function adminRevokeSession(params: {
  sessionId: string;
  adminUid: string;
  adminRole: RoleId;
}): Promise<void> {
  const logId = makeId('aud');
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'user_sessions', params.sessionId), {
      isActive: false,
      revokedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'audit_logs', logId), {
      id: logId,
      actorUid: params.adminUid,
      actorRole: params.adminRole,
      action: 'security.revoke_session',
      targetCollection: 'user_sessions',
      targetId: params.sessionId,
      reason: 'Admin revoked active session',
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `user_sessions/${params.sessionId}`);
  }
}

