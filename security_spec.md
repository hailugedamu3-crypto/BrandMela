# BOOSTORA Security Specification (Phase 0 TDD)

## 1. Core Data Invariants
1. **Owner Isolation**: Normal users (`request.auth.uid`) may only read/list their own `users/{uid}`, `wallets/{uid}`, `ledger_entries`, `orders`, `order_events`, `deposits`, `notifications`, `tickets`, `ticket_messages`, `referrals`, and `referral_rewards`.
2. **Zero Self-Elevation**: Normal users cannot create or modify `admin_users`, `roles`, `permissions`, `settings`, `platforms`, `categories`, or `services`, and cannot alter `status` (except user-requesting `deletion_requested`) or `internalNotes` on `users/{uid}`.
3. **Atomic Wallet & Ledger Integrity**:
   - Users initialize `wallets/{uid}` strictly with `balanceCents == 0` and `frozen == false`.
   - Placing an order requires atomic `existsAfter` of both `orders/{orderId}` (whose `totalCents == service.priceCents * quantity`) and `ledger_entries/{entryId}` (`amountCents == -totalCents`), deducting exact `totalCents` from `wallets/{uid}` without dropping below `0`.
   - Cancelling a `requested` order requires atomic refund back to `wallets/{uid}` plus a positive `ledger_entries` record.
   - `ledger_entries` and `audit_logs` are strictly immutable (`allow update, delete: if false`).
4. **Unique Deposit Reference & Manual Finance Approval**:
   - Creating a deposit atomically creates `deposit_uniqueness/{method}_{reference}` (`!exists(...)` enforced).
   - Users can only create deposits with `status == 'pending'`. Only `finance` or `super_admin` can transition to `approved` or `rejected`.
5. **Role Separation & Last Super Admin Protection**:
   - `support` and `operations` admins cannot approve deposits, adjust wallets, or refund orders.
   - `viewer` admins are strictly read-only.
   - Only `super_admin` can manage `admin_users`, `roles`, and `settings`.
6. **Suspended User & Maintenance Mode**:
   - Users with `status != 'active'` cannot create orders or deposits, though they can still create/reply to support `tickets`.
   - When `settings/public.maintenanceMode == true`, non-admin order/deposit mutations are blocked while admins retain access.

## 2. "Dirty Dozen" Attack Payloads (All Must Return PERMISSION_DENIED)
1. **Self-Credit Wallet**: User writes `{ balanceCents: 999999 }` to `wallets/{uid}` directly without a valid order/deposit transaction.
2. **Self-Promote Admin**: User creates `admin_users/{uid}` with `{ roleId: "super_admin", isActive: true }`.
3. **Shadow Field Injection on User Create**: User writes `users/{uid}` with extra ghost field `{ isAdmin: true }`.
4. **Spoofed Email Admin**: Unverified token (`email_verified: false`) claims `email: "yonigedamu92@gmail.com"` to read `audit_logs`.
5. **Price Tampering on Order**: User submits `orders/{id}` with `unitPriceCents: 1` for a service costing `50000` cents.
6. **Negative Quantity / Negative Order**: User submits `orders/{id}` with `quantity: -5` to inflate wallet balance.
7. **Concurrent / Overdraft Order**: User with `balanceCents: 1000` tries to write `wallets/{uid}` with `balanceCents: -500`.
8. **Self-Approve Deposit**: User updates `deposits/{id}` from `pending` to `approved`.
9. **Duplicate Deposit Reference**: User submits second deposit with identical `deposit_uniqueness/telebirr_TX12345`.
10. **Support Admin Finance Action**: User with `admin_users/{uid}.roleId == 'support'` attempts to approve `deposits/{id}` or write `wallets/{otherUid}`.
11. **Ledger Tampering**: Even a `super_admin` attempts to `update` or `delete` an existing document in `ledger_entries` or `audit_logs`.
12. **Blanket User List Scraping**: Normal user runs `list` on `/users` or `/orders` without `uid == request.auth.uid` scope.
