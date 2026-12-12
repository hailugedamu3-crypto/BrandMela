# BOOSTORA — Platform Documentation & Handover Guide

## 1. Architecture Summary
- **Frontend (`src/`)**: React 19 + Vite + Tailwind CSS v4 mobile-first SPA (320px+ to 1440px) with full English (`en`) and Amharic (`am`) localization.
- **Backend Server (`server.ts`, `server/`)**: Express + Helmet + restricted CORS + `firebase-admin` ID token verification (`verifyIdToken`) + brute-force login lockout + RFC-6238 TOTP 2FA setup/verify + formula-safe CSV export + explicit manual-mode Telebirr/CBE webhook stubs (`501`).
- **Database & Rules (`firebase-blueprint.json`, `firestore.rules`)**: Cloud Firestore with integer ETB cents (`balanceCents`), atomic `runTransaction` coupling between `wallets` and immutable `ledger_entries`, `deposit_uniqueness/{method}_{reference}` duplicate locks, and strict RBAC (`super_admin`, `finance`, `operations`, `support`, `viewer`).

## 2. First `super_admin` Setup
1. Open the app and click **Sign In** -> **Continue with Google** using **`yonigedamu92@gmail.com`** (or register and verify that email).
2. `firestore.rules` bootstraps `yonigedamu92@gmail.com` (`email_verified == true`) automatically into `admin_users/{uid}` as `super_admin`.
3. Click **Admin** in the top navigation bar and complete the mandatory **2FA (TOTP Authenticator)** setup using Google Authenticator / Authy.
4. Go to **Catalog** (or **Settings -> Initialize Defaults**) to initialize the 10 platforms, 5 categories, legitimate services, roles, and legal pages.
5. Go to **Branding & Settings** to enter your official **Telebirr** and **CBE** account numbers and names.

## 3. Enabling Email/Password Auth & Separate Dev/Prod Projects
- In the Firebase Console (`corded-perception-c5fd2`), go to **Authentication -> Sign-in method -> Email/Password** and enable it so Email/Password registration, verification emails, and password resets work alongside Google Sign-In.
- For separate Production hosting, create a second Firebase project (`boostora-prod`), upgrade to **Blaze** if you also want Firebase Storage buckets, Cloud Functions, and native Identity Platform MFA, deploy `firestore.rules`, and inject the production `firebase-applet-config.json` + Secrets (`TOTP_PEPPER`, `APP_URL`, `TELEGRAM_BOT_TOKEN`).

## 4. Backup & Restore Procedure
- **Export Backup**: Sign in as `super_admin`, open **Admin -> System & Security**, and click **Download Backup JSON** (exports users, wallets, orders, deposits, ledger entries, and audit logs).
- **Restore**: Keep backups in encrypted cloud storage; restore via an authorized Admin SDK migration script on a user-owned GCP/Firebase project after deploying `firestore.rules`.
