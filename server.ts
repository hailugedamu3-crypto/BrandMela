import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import helmet from 'helmet';
import { getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { z } from 'zod';
import { checkApiRateLimit, checkAuthLockout, clearAuthFailures, recordAuthFailure } from './server/rateLimit.ts';
import { generateBase32Secret, sealSecret, unsealSecret, verifyTotpCode } from './server/totp.ts';

dotenv.config();

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = 3000;
const IS_PROD = process.env.NODE_ENV === 'production';
const TOTP_PEPPER = process.env.TOTP_PEPPER && process.env.TOTP_PEPPER.trim().length >= 16
  ? process.env.TOTP_PEPPER.trim()
  : crypto.randomBytes(32).toString('hex');

interface FirebaseAppletConfig {
  projectId: string;
  firestoreDatabaseId?: string;
}

let firebaseConfig: FirebaseAppletConfig = { projectId: '' };
const configPath = path.resolve(__dirname, 'firebase-applet-config.json');
if (fs.existsSync(configPath)) {
  try {
    firebaseConfig = JSON.parse(fs.readFileSync(configPath, 'utf8')) as FirebaseAppletConfig;
  } catch (err) {
    console.error('Failed to read firebase-applet-config.json:', err);
  }
}

const adminApp = firebaseConfig.projectId
  ? (getApps().length ? getApps()[0] : initializeApp({ projectId: firebaseConfig.projectId }))
  : null;
const adminAuth = adminApp ? getAuth(adminApp) : null;

const app = express();
app.set('trust proxy', 1);

app.use(
  helmet({
    contentSecurityPolicy: false,
    xFrameOptions: false,
    crossOriginEmbedderPolicy: false,
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
  }),
);

app.use(express.json({ limit: '1mb' }));

// Restricted CORS for API endpoints
app.use('/api', (req: Request, res: Response, next: NextFunction) => {
  const origin = req.headers.origin;
  const appUrl = process.env.APP_URL?.replace(/\/+$/, '');
  const hostOrigin = req.headers.host ? `https://${req.headers.host}` : '';
  const allowed = new Set(
    [
      appUrl,
      hostOrigin,
      'http://localhost:3000',
      'http://127.0.0.1:3000',
    ].filter(Boolean),
  );

  if (origin && !allowed.has(origin)) {
    res.status(403).json({ error: 'CORS origin not allowed', code: 'FORBIDDEN' });
    return;
  }

  if (origin) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type, X-Idempotency-Key');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  }

  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }

  const clientIp = req.ip || 'unknown';
  if (!checkApiRateLimit(clientIp)) {
    res.status(429).json({ error: 'Too many requests', code: 'RATE_LIMITED' });
    return;
  }

  next();
});

const ALLOWED_ADMIN_ROLES = new Set(['super_admin', 'finance', 'operations', 'support', 'viewer']);
const FIRST_SUPER_ADMIN_EMAIL = (process.env.SUPER_ADMIN_EMAIL || 'yonigedamu92@gmail.com').trim().toLowerCase();

interface VerifiedUser {
  uid: string;
  email: string;
  emailVerified: boolean;
  signInProvider: string;
  token: string;
}

const claimedAdminPinHashes = new Map<string, string>();

function hashAdminPin(pin: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(pin, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyClaimedPin(pin: string, stored: string): boolean {
  const [salt, hashHex] = stored.split(':');
  if (!salt || !hashHex) return false;
  const expected = Buffer.from(hashHex, 'hex');
  const actual = crypto.scryptSync(pin, salt, 64);
  return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
}

function verifyEnvAdminPin(pin: string, envPin: string): boolean {
  const a = crypto.createHash('sha256').update(pin).digest();
  const b = crypto.createHash('sha256').update(envPin).digest();
  return crypto.timingSafeEqual(a, b);
}

interface AdminRecord {
  uid: string;
  email: string;
  roleId: string;
  isActive: boolean;
  totpEnabled: boolean;
}

function getFirestoreRestBase(): string | null {
  if (!firebaseConfig.projectId) return null;
  const dbId = firebaseConfig.firestoreDatabaseId || '(default)';
  return `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(firebaseConfig.projectId)}/databases/${encodeURIComponent(dbId)}/documents`;
}

async function getAdminDocWithUserToken(uid: string, token: string): Promise<AdminRecord | null> {
  const base = getFirestoreRestBase();
  if (!base) return null;
  try {
    const res = await fetch(`${base}/admin_users/${encodeURIComponent(uid)}`, {
      method: 'GET',
      headers: { Authorization: `Bearer ${token}` },
    });
    if (res.status === 404 || !res.ok) return null;
    const data = (await res.json()) as {
      fields?: {
        uid?: { stringValue?: string };
        email?: { stringValue?: string };
        roleId?: { stringValue?: string };
        isActive?: { booleanValue?: boolean };
        totpEnabled?: { booleanValue?: boolean };
      };
    };
    if (!data.fields) return null;
    return {
      uid: data.fields.uid?.stringValue || uid,
      email: data.fields.email?.stringValue || '',
      roleId: data.fields.roleId?.stringValue || '',
      isActive: Boolean(data.fields.isActive?.booleanValue),
      totpEnabled: Boolean(data.fields.totpEnabled?.booleanValue),
    };
  } catch {
    return null;
  }
}

async function bootstrapSuperAdminDocWithUserToken(user: VerifiedUser): Promise<AdminRecord | null> {
  const base = getFirestoreRestBase();
  if (!base || !firebaseConfig.projectId) return null;
  const dbId = firebaseConfig.firestoreDatabaseId || '(default)';
  const docName = `projects/${firebaseConfig.projectId}/databases/${dbId}/documents/admin_users/${user.uid}`;
  try {
    const res = await fetch(`${base}:commit`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${user.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        writes: [
          {
            update: {
              name: docName,
              fields: {
                uid: { stringValue: user.uid },
                email: { stringValue: user.email },
                roleId: { stringValue: 'super_admin' },
                isActive: { booleanValue: true },
                totpEnabled: { booleanValue: false },
                addedByUid: { stringValue: user.uid },
              },
            },
            currentDocument: { exists: false },
            updateTransforms: [
              { fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' },
              { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
            ],
          },
        ],
      }),
    });
    if (!res.ok) {
      return await getAdminDocWithUserToken(user.uid, user.token);
    }
    return {
      uid: user.uid,
      email: user.email,
      roleId: 'super_admin',
      isActive: true,
      totpEnabled: false,
    };
  } catch {
    return null;
  }
}

async function requireVerifiedUser(req: Request, res: Response): Promise<VerifiedUser | null> {
  if (!adminAuth) {
    res.status(503).json({ error: 'Firebase project is not configured on server', code: 'SERVICE_UNAVAILABLE' });
    return null;
  }
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Missing bearer token', code: 'UNAUTHORIZED' });
    return null;
  }
  const token = authHeader.slice(7).trim();
  if (!token) {
    res.status(401).json({ error: 'Empty bearer token', code: 'UNAUTHORIZED' });
    return null;
  }
  try {
    const decoded = await adminAuth.verifyIdToken(token);
    const signInProvider =
      typeof decoded.firebase?.sign_in_provider === 'string'
        ? decoded.firebase.sign_in_provider
        : 'password';
    return {
      uid: decoded.uid,
      email: decoded.email || '',
      emailVerified: Boolean(decoded.email_verified),
      signInProvider,
      token,
    };
  } catch {
    res.status(401).json({ error: 'Invalid or expired authentication token', code: 'UNAUTHORIZED' });
    return null;
  }
}

async function requireAdminUser(
  req: Request,
  res: Response,
): Promise<{ user: VerifiedUser; adminDoc: AdminRecord } | null> {
  const user = await requireVerifiedUser(req, res);
  if (!user) return null;

  if (!user.emailVerified) {
    res.status(403).json({ error: '403 Access denied', code: 'FORBIDDEN' });
    return null;
  }

  const adminDoc = await getAdminDocWithUserToken(user.uid, user.token);
  if (
    !adminDoc ||
    !adminDoc.isActive ||
    !ALLOWED_ADMIN_ROLES.has(adminDoc.roleId) ||
    adminDoc.email.toLowerCase() !== user.email.toLowerCase()
  ) {
    res.status(403).json({ error: '403 Access denied', code: 'FORBIDDEN' });
    return null;
  }

  return { user, adminDoc };
}

// 1. Health & Diagnostics (never exposes secrets)
app.get('/api/health', (_req: Request, res: Response) => {
  res.json({
    ok: true,
    service: 'boostora-api',
    environment: IS_PROD ? 'production' : 'development',
    firebaseConfigured: Boolean(firebaseConfig.projectId && firebaseConfig.firestoreDatabaseId),
    firebaseProjectId: firebaseConfig.projectId || null,
    paymentVerificationMode: 'manual',
    telebirrApiConfigured: false,
    cbeApiConfigured: false,
    telegramConfigured: Boolean(process.env.TELEGRAM_BOT_TOKEN),
    timestamp: new Date().toISOString(),
  });
});

// 2. Auth Brute-Force Rate Limiting
const rateLimitEmailSchema = z.object({
  email: z.string().email().max(160),
});

app.post('/api/auth/rate-limit/check', (req: Request, res: Response) => {
  const parsed = rateLimitEmailSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid email', code: 'VALIDATION_ERROR' });
    return;
  }
  const key = `${req.ip || 'unknown'}:${parsed.data.email.toLowerCase().trim()}`;
  const status = checkAuthLockout(key);
  if (status.locked) {
    res.status(429).json({
      error: 'Too many failed sign-in attempts. Please try again later.',
      code: 'RATE_LIMITED',
      ...status,
    });
    return;
  }
  res.json(status);
});

app.post('/api/auth/rate-limit/fail', (req: Request, res: Response) => {
  const parsed = rateLimitEmailSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid email', code: 'VALIDATION_ERROR' });
    return;
  }
  const key = `${req.ip || 'unknown'}:${parsed.data.email.toLowerCase().trim()}`;
  const status = recordAuthFailure(key);
  res.status(status.locked ? 429 : 200).json(status);
});

app.post('/api/auth/rate-limit/reset', async (req: Request, res: Response) => {
  const user = await requireVerifiedUser(req, res);
  if (!user) return;
  const key = `${req.ip || 'unknown'}:${user.email.toLowerCase().trim()}`;
  clearAuthFailures(key);
  res.json({ ok: true });
});

// 3. Token Verification & Server-Side Admin Role Sync
app.post('/api/auth/verify-token', async (req: Request, res: Response) => {
  const user = await requireVerifiedUser(req, res);
  if (!user) return;
  res.json({
    ok: true,
    user: {
      uid: user.uid,
      email: user.email,
      emailVerified: user.emailVerified,
    },
  });
});

app.post('/api/auth/sync-role', async (req: Request, res: Response) => {
  const user = await requireVerifiedUser(req, res);
  if (!user) return;

  if (!user.emailVerified) {
    res.json({ ok: true, isAdmin: false, emailVerified: false, roleId: null });
    return;
  }

  let adminDoc = await getAdminDocWithUserToken(user.uid, user.token);
  if (!adminDoc && user.email.toLowerCase() === FIRST_SUPER_ADMIN_EMAIL) {
    adminDoc = await bootstrapSuperAdminDocWithUserToken(user);
  }

  const isAdmin = Boolean(
    adminDoc &&
      adminDoc.isActive &&
      ALLOWED_ADMIN_ROLES.has(adminDoc.roleId) &&
      adminDoc.email.toLowerCase() === user.email.toLowerCase(),
  );

  res.json({
    ok: true,
    isAdmin,
    emailVerified: true,
    roleId: isAdmin && adminDoc ? adminDoc.roleId : null,
  });
});

// 4. Admin Session, Google Email Unlock, Admin PIN & TOTP 2FA (strictly 403 for non-admins / unverified)
function buildAdminSessionPayload(user: VerifiedUser, adminDoc: AdminRecord) {
  const envPinConfigured = Boolean(process.env.ADMIN_ACCESS_PIN && process.env.ADMIN_ACCESS_PIN.trim().length >= 4);
  const claimedConfigured = claimedAdminPinHashes.has(user.uid);
  const googleVerified = user.signInProvider === 'google.com' && user.emailVerified;
  return {
    ok: true,
    uid: user.uid,
    email: user.email,
    roleId: adminDoc.roleId,
    totpEnabled: adminDoc.totpEnabled,
    signInProvider: user.signInProvider,
    googleVerified,
    pinConfigured: envPinConfigured || claimedConfigured,
    envPinConfigured,
  };
}

app.get('/api/admin/session', async (req: Request, res: Response) => {
  const authAdmin = await requireAdminUser(req, res);
  if (!authAdmin) return;
  res.json(buildAdminSessionPayload(authAdmin.user, authAdmin.adminDoc));
});

app.post('/api/admin/session', async (req: Request, res: Response) => {
  const authAdmin = await requireAdminUser(req, res);
  if (!authAdmin) return;
  res.json(buildAdminSessionPayload(authAdmin.user, authAdmin.adminDoc));
});

const adminPinSchema = z.object({
  pin: z.string().trim().min(6).max(32),
});

app.post('/api/admin/pin/set', async (req: Request, res: Response) => {
  const authAdmin = await requireAdminUser(req, res);
  if (!authAdmin) return;

  if (process.env.ADMIN_ACCESS_PIN && process.env.ADMIN_ACCESS_PIN.trim().length >= 4) {
    res.status(409).json({
      error: 'Admin PIN is managed via server Secrets (ADMIN_ACCESS_PIN).',
      code: 'PIN_MANAGED_BY_ENV',
    });
    return;
  }

  if (claimedAdminPinHashes.has(authAdmin.user.uid)) {
    res.status(409).json({
      error: 'Admin PIN is already configured. Verify with your PIN or Google Email.',
      code: 'PIN_ALREADY_SET',
    });
    return;
  }

  const parsed = adminPinSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'PIN must be 6 to 32 characters.', code: 'VALIDATION_ERROR' });
    return;
  }

  claimedAdminPinHashes.set(authAdmin.user.uid, hashAdminPin(parsed.data.pin));
  res.json({ ok: true, pinConfigured: true });
});

app.post('/api/admin/pin/verify', async (req: Request, res: Response) => {
  const authAdmin = await requireAdminUser(req, res);
  if (!authAdmin) return;

  const rateKey = `admin_pin:${req.ip || 'unknown'}:${authAdmin.user.uid}`;
  const lock = checkAuthLockout(rateKey);
  if (lock.locked) {
    res.status(429).json({ error: 'Too many incorrect PIN attempts. Try again later.', code: 'RATE_LIMITED', ...lock });
    return;
  }

  const parsed = adminPinSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Enter a valid PIN (at least 6 characters).', code: 'VALIDATION_ERROR' });
    return;
  }

  const envPin = process.env.ADMIN_ACCESS_PIN?.trim();
  const claimedHash = claimedAdminPinHashes.get(authAdmin.user.uid);
  if ((!envPin || envPin.length < 4) && !claimedHash) {
    res.status(400).json({ error: 'Admin PIN is not set yet. Set your PIN first or unlock with Google Email.', code: 'PIN_NOT_CONFIGURED' });
    return;
  }

  const matches = envPin && envPin.length >= 4
    ? verifyEnvAdminPin(parsed.data.pin, envPin)
    : claimedHash
      ? verifyClaimedPin(parsed.data.pin, claimedHash)
      : false;

  if (!matches) {
    const failure = recordAuthFailure(rateKey);
    res.status(failure.locked ? 429 : 403).json({
      error: 'Incorrect Admin PIN.',
      code: 'INVALID_PIN',
    });
    return;
  }

  clearAuthFailures(rateKey);
  res.json({ ok: true, verifiedAt: Date.now(), method: 'pin' });
});

app.post('/api/admin/totp/setup', async (req: Request, res: Response) => {
  const authAdmin = await requireAdminUser(req, res);
  if (!authAdmin) return;

  const { user } = authAdmin;
  const secret = generateBase32Secret();
  const sealedSecret = sealSecret(secret, `${TOTP_PEPPER}:${user.uid}`);
  const issuer = encodeURIComponent('BOOSTORA');
  const label = encodeURIComponent(user.email || user.uid);
  const otpauthUri = `otpauth://totp/${issuer}:${label}?secret=${secret}&issuer=${issuer}&algorithm=SHA1&digits=6&period=30`;

  res.json({
    ok: true,
    manualKey: secret,
    otpauthUri,
    sealedSecret,
  });
});

const totpVerifySchema = z.object({
  code: z.string().regex(/^\d{6}$/),
  sealedSecret: z.string().min(10).max(500),
});

app.post('/api/admin/totp/verify', async (req: Request, res: Response) => {
  const authAdmin = await requireAdminUser(req, res);
  if (!authAdmin) return;

  const { user } = authAdmin;
  const parsed = totpVerifySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid 6-digit authenticator code', code: 'VALIDATION_ERROR' });
    return;
  }

  const secret = unsealSecret(parsed.data.sealedSecret, `${TOTP_PEPPER}:${user.uid}`);
  if (!secret) {
    res.status(400).json({
      error: 'Saved 2FA key needs re-pairing (server encryption key reset). Click "Re-pair Authenticator App" to generate a new QR/key.',
      code: 'TOTP_REPAIR_REQUIRED',
    });
    return;
  }

  const valid = verifyTotpCode(secret, parsed.data.code);
  if (!valid) {
    res.status(403).json({ error: 'Incorrect authenticator code', code: 'INVALID_2FA_CODE' });
    return;
  }

  const verifiedAt = Date.now();
  const proof = crypto
    .createHmac('sha256', TOTP_PEPPER)
    .update(`${user.uid}:${verifiedAt}`)
    .digest('hex');

  res.json({ ok: true, verifiedAt, proof });
});

// 5. Formula-safe CSV export endpoint (admin-only)
const csvExportSchema = z.object({
  filename: z.string().min(1).max(60).regex(/^[a-zA-Z0-9_-]+$/),
  headers: z.array(z.string().max(80)).min(1).max(30),
  rows: z.array(z.array(z.union([z.string(), z.number(), z.boolean(), z.null()]))).max(5000),
});

function sanitizeCsvCell(val: string | number | boolean | null): string {
  const raw = val === null || val === undefined ? '' : String(val);
  const neutralized = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

app.post('/api/export/csv', async (req: Request, res: Response) => {
  const authAdmin = await requireAdminUser(req, res);
  if (!authAdmin) return;

  const parsed = csvExportSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid CSV export payload', code: 'VALIDATION_ERROR' });
    return;
  }

  const lines = [
    parsed.data.headers.map((h) => sanitizeCsvCell(h)).join(','),
    ...parsed.data.rows.map((row) => row.map((cell) => sanitizeCsvCell(cell)).join(',')),
  ];

  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${parsed.data.filename}.csv"`);
  res.send(lines.join('\r\n'));
});

app.all('/api/admin/*', async (req: Request, res: Response) => {
  const authAdmin = await requireAdminUser(req, res);
  if (!authAdmin) return;
  res.status(404).json({ error: 'Admin API endpoint not found', code: 'NOT_FOUND' });
});

// 6. Payment Webhooks (explicitly blocked/unconfigured without official API keys)
app.post('/api/webhooks/telebirr', (_req: Request, res: Response) => {
  res.status(501).json({
    ok: false,
    code: 'NOT_CONFIGURED',
    message: 'Telebirr merchant API access is not configured. Manual finance-admin verification is active.',
  });
});

app.post('/api/webhooks/cbe', (_req: Request, res: Response) => {
  res.status(501).json({
    ok: false,
    code: 'NOT_CONFIGURED',
    message: 'CBE official API access is not configured. Manual finance-admin verification is active.',
  });
});

app.all('/api/*', (_req: Request, res: Response) => {
  res.status(404).json({ error: 'API endpoint not found', code: 'NOT_FOUND' });
});

async function startServer() {
  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`BOOSTORA server running on http://0.0.0.0:${PORT} (${IS_PROD ? 'production' : 'development'})`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start BOOSTORA server:', err);
  process.exit(1);
});
