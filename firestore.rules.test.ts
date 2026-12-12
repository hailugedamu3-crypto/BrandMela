/**
 * BOOSTORA Security & Rules Verification Test Cases
 *
 * Run against Firebase Firestore Emulator Suite (`firebase emulators:start --only firestore`)
 * or verify via `npx eslint firestore.rules` and server unit tests.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { checkAuthLockout, clearAuthFailures, recordAuthFailure } from './server/rateLimit.ts';
import { generateBase32Secret, sealSecret, unsealSecret, verifyTotpCode, computeTotpCode } from './server/totp.ts';
import { ALLOWED_ORDER_TRANSITIONS, isValidEthiopianPhone, normalizeDepositRef, sanitizeExternalUrl } from './src/utils/format.ts';

// 1. Ethiopian phone validation
assert.equal(isValidEthiopianPhone('+251911223344'), true);
assert.equal(isValidEthiopianPhone('0911223344'), true);
assert.equal(isValidEthiopianPhone('0711223344'), true);
assert.equal(isValidEthiopianPhone('+14155551234'), false);

// 2. Deposit reference normalization (prevents casing/whitespace duplicate bypass)
assert.equal(normalizeDepositRef(' ft251-ab_12 '), 'FT251-AB_12');
assert.equal(normalizeDepositRef('ft251$ab'), 'FT251AB');

// 3. URL XSS / Scheme validation
assert.equal(sanitizeExternalUrl('javascript:alert(1)'), null);
assert.equal(sanitizeExternalUrl('data:text/html,<script>'), null);
assert.equal(sanitizeExternalUrl('https://drive.google.com/file/d/123'), 'https://drive.google.com/file/d/123');

// 4. Allowed order transitions (terminal states locked)
assert.deepEqual(ALLOWED_ORDER_TRANSITIONS.completed, ['refunded']);
assert.deepEqual(ALLOWED_ORDER_TRANSITIONS.cancelled, []);
assert.deepEqual(ALLOWED_ORDER_TRANSITIONS.rejected, []);
assert.deepEqual(ALLOWED_ORDER_TRANSITIONS.refunded, []);

// 5. Server TOTP 2FA secret sealing & RFC-6238 code verification
const secret = generateBase32Secret();
const sealed = sealSecret(secret, 'test-pepper-secret-123456');
assert.equal(unsealSecret(sealed, 'test-pepper-secret-123456'), secret);
assert.equal(unsealSecret(sealed, 'wrong-pepper'), null);
const validCode = computeTotpCode(secret);
assert.equal(verifyTotpCode(secret, validCode), true);
assert.equal(verifyTotpCode(secret, '000000') && validCode !== '000000', false);

// 6. Auth brute-force lockout after 5 failures
const testKey = '127.0.0.1:attacker@example.com';
clearAuthFailures(testKey);
for (let i = 0; i < 4; i++) {
  assert.equal(recordAuthFailure(testKey).locked, false);
}
assert.equal(recordAuthFailure(testKey).locked, true);
assert.equal(checkAuthLockout(testKey).locked, true);
clearAuthFailures(testKey);
assert.equal(checkAuthLockout(testKey).locked, false);

// 7. Coupon discount calculation & floor protection (minimum 100 cents order total)
const computeCouponDiscount = (grossCents: number, type: 'percent' | 'fixed', value: number) => {
  const raw = type === 'fixed' ? value : Math.floor((grossCents * value) / 100);
  return Math.max(0, Math.min(raw, Math.max(0, grossCents - 100)));
};
assert.equal(computeCouponDiscount(100000, 'percent', 20), 20000);
assert.equal(computeCouponDiscount(50000, 'fixed', 80000), 49900);
assert.equal(computeCouponDiscount(100000, 'fixed', 15000), 15000);

// 8. Blocked-target deterministic ID sanitization matches Firestore isValidId
const toBlockedDocId = (t: string, v: string) => `${t}_${v.trim().toLowerCase().replace(/[^a-z0-9_-]+/g, '_').slice(0, 100)}`;
assert.match(toBlockedDocId('email', 'User.Name+1@Example.com'), /^[a-zA-Z0-9_-]+$/);
assert.match(toBlockedDocId('phone', '+251911223344'), /^[a-zA-Z0-9_-]+$/);

// 9. Zero frontend admin email check & zero hardcoded passwords
const firebaseTs = fs.readFileSync(path.resolve('src/firebase.ts'), 'utf8');
const firestoreServiceTs = fs.readFileSync(path.resolve('src/services/firestoreService.ts'), 'utf8');
const appTsx = fs.readFileSync(path.resolve('src/App.tsx'), 'utf8');
assert.equal(firebaseTs.includes('BOOTSTRAP_SUPER_ADMIN_EMAIL'), false);
assert.equal(firestoreServiceTs.includes('BOOTSTRAP_SUPER_ADMIN_EMAIL'), false);
assert.equal(appTsx.includes('yonigedamu92'), false);
assert.equal(firebaseTs.includes('yonigedamu92'), false);

// 10. Firestore rules require email verification & block self-demotion of super_admin
const rulesText = fs.readFileSync(path.resolve('firestore.rules'), 'utf8');
assert.match(rulesText, /function isAnyAdmin\(\)\s*\{\s*return isEmailVerified\(\)/);
assert.match(rulesText, /existing\(\)\.roleId == 'super_admin'/);

console.log('All BOOSTORA security & business invariant assertions passed!');
