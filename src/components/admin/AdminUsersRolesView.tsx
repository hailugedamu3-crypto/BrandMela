import React, { useMemo, useState } from 'react';
import {
  Ban,
  Download,
  KeyRound,
  Search,
  ShieldCheck,
  UserCheck,
  UserCog,
  Users,
  X,
} from 'lucide-react';
import { auth } from '../../firebase.ts';
import { DEFAULT_ROLES } from '../../services/catalogSeed.ts';
import {
  adminManageUser,
  adminSaveRolePermissions,
  adminUpsertAdminUser,
} from '../../services/firestoreService.ts';
import type {
  AdminUser,
  DepositItem,
  LedgerEntry,
  LoginEventItem,
  OrderItem,
  RoleDefinition,
  RoleId,
  UserProfile,
  Wallet,
} from '../../types/boostora.ts';
import { downloadSafeCsv, formatDateTime, formatEtb } from '../../utils/format.ts';

const ALL_PERMISSION_KEYS = [
  'dashboard.read',
  'users.suspend',
  'users.ban',
  'users.edit',
  'catalog.manage',
  'coupons.manage',
  'orders.fulfill',
  'orders.refund',
  'deposits.review',
  'wallets.adjust',
  'referrals.review',
  'notifications.send',
  'announcements.manage',
  'tickets.reply',
  'reports.review',
  'content.manage',
  'settings.manage',
  'reports.read',
  'security.manage',
  'audit.read',
];

interface AdminUsersViewProps {
  adminUid: string;
  adminRole: RoleId;
  users: UserProfile[];
  wallets: Wallet[];
  orders: OrderItem[];
  deposits: DepositItem[];
  ledger: LedgerEntry[];
  loginEvents: LoginEventItem[];
  onRefresh: () => Promise<void>;
}

export const AdminUsersView: React.FC<AdminUsersViewProps> = ({
  adminUid,
  adminRole,
  users,
  wallets,
  orders,
  deposits,
  ledger,
  loginEvents,
  onRefresh,
}) => {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | UserProfile['status']>('all');
  const [page, setPage] = useState(1);
  const [selectedUser, setSelectedUser] = useState<UserProfile | null>(null);
  const [drawerTab, setDrawerTab] = useState<'actions' | 'orders' | 'deposits' | 'ledger' | 'logins'>('actions');
  const [userReason, setUserReason] = useState('');
  const [userNotes, setUserNotes] = useState('');
  const [editName, setEditName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const pageSize = 15;

  const canSupport = adminRole === 'super_admin' || adminRole === 'support' || adminRole === 'operations';
  const walletByUid = useMemo(() => new Map(wallets.map((w) => [w.uid, w])), [wallets]);

  const filteredUsers = useMemo(
    () =>
      users
        .filter((u) => (statusFilter === 'all' ? true : u.status === statusFilter))
        .filter((u) => `${u.name} ${u.email} ${u.phone} ${u.uid}`.toLowerCase().includes(search.toLowerCase())),
    [users, search, statusFilter],
  );

  const runUserAction = async (fn: () => Promise<void>, msg: string) => {
    setError(null);
    setFeedback(null);
    try {
      await fn();
      setFeedback(msg);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Action failed');
    }
  };

  const openInspector = (u: UserProfile) => {
    setSelectedUser(u);
    setDrawerTab('actions');
    setUserNotes(u.internalNotes || '');
    setEditName(u.name);
    setEditPhone(u.phone);
    setUserReason('');
  };

  return (
    <div className="space-y-4 text-xs">
      {feedback && <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-300">{feedback}</div>}
      {error && <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-red-300">{error}</div>}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 flex-1">
          <div className="relative flex-1 min-w-[200px] max-w-sm">
            <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search name, email, phone, UID..."
              className="w-full min-h-[40px] pl-9 pr-3 rounded-xl bg-[#09090F] border border-white/10 text-white focus:outline-none focus:border-purple-500"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value as 'all' | UserProfile['status']);
              setPage(1);
            }}
            className="min-h-[40px] px-3 rounded-xl bg-[#09090F] border border-white/10 text-white"
          >
            <option value="all">All Statuses ({users.length})</option>
            <option value="active">active</option>
            <option value="suspended">suspended</option>
            <option value="banned">banned</option>
            <option value="deletion_requested">deletion_requested</option>
            <option value="anonymized">anonymized</option>
          </select>
        </div>

        <button
          type="button"
          onClick={async () => {
            const token = await auth.currentUser?.getIdToken();
            if (!token) return;
            await downloadSafeCsv(
              token,
              'boostora-users',
              ['UID', 'Name', 'Email', 'Phone', 'Status', 'TermsVer', 'PrivacyVer', 'BalanceETB'],
              filteredUsers.map((u) => [
                u.uid,
                u.name,
                u.email,
                u.phone,
                u.status,
                u.acceptedTermsVersion ?? 1,
                u.acceptedPrivacyVersion ?? 1,
                ((walletByUid.get(u.uid)?.balanceCents ?? 0) / 100).toFixed(2),
              ]),
            );
          }}
          className="px-3.5 min-h-[40px] rounded-xl bg-white/5 border border-white/10 text-white flex items-center gap-1.5 hover:border-purple-400/40"
        >
          <Download className="w-3.5 h-3.5" />
          <span>Export CSV</span>
        </button>
      </div>

      <div className="overflow-x-auto bg-[#11111B] border border-white/10 rounded-2xl">
        <table className="w-full text-left">
          <thead className="border-b border-white/10 text-slate-400">
            <tr>
              <th className="p-3">User</th>
              <th className="p-3">Phone</th>
              <th className="p-3">Status</th>
              <th className="p-3 text-right">Wallet</th>
              <th className="p-3 text-right">Inspect</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/10">
            {filteredUsers.slice((page - 1) * pageSize, page * pageSize).map((u) => (
              <tr key={u.uid} className="hover:bg-white/[0.02]">
                <td className="p-3">
                  <div className="font-medium text-white">{u.name}</div>
                  <div className="text-[11px] text-slate-400">{u.email}</div>
                </td>
                <td className="p-3 font-mono-num text-slate-300">{u.phone}</td>
                <td className="p-3">
                  <span
                    className={`font-medium ${
                      u.status === 'active'
                        ? 'text-emerald-400'
                        : u.status === 'banned'
                          ? 'text-red-400'
                          : 'text-amber-300'
                    }`}
                  >
                    {u.status}
                  </span>
                </td>
                <td className="p-3 text-right tabular-nums text-pink-300 font-medium">
                  {formatEtb(walletByUid.get(u.uid)?.balanceCents ?? 0)}
                </td>
                <td className="p-3 text-right">
                  <button
                    type="button"
                    onClick={() => openInspector(u)}
                    className="px-3 py-1.5 rounded-lg bg-gradient-to-r from-violet-600/30 to-pink-500/30 border border-purple-400/40 text-white hover:opacity-90"
                  >
                    Inspect
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {filteredUsers.length > pageSize && (
        <div className="flex items-center justify-between text-slate-400">
          <span>
            Page {page} of {Math.ceil(filteredUsers.length / pageSize)} ({filteredUsers.length} users)
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => p - 1)}
              className="px-3 py-1.5 rounded-lg bg-[#11111B] border border-white/10 disabled:opacity-40 text-white"
            >
              Prev
            </button>
            <button
              type="button"
              disabled={page * pageSize >= filteredUsers.length}
              onClick={() => setPage((p) => p + 1)}
              className="px-3 py-1.5 rounded-lg bg-[#11111B] border border-white/10 disabled:opacity-40 text-white"
            >
              Next
            </button>
          </div>
        </div>
      )}

      {/* User Inspector Drawer */}
      {selectedUser && (
        <div className="bg-[#11111B] border border-purple-500/40 rounded-2xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-white/10">
            <div>
              <div className="text-sm font-semibold text-white">
                {selectedUser.name} · <span className="text-pink-400">{selectedUser.status}</span>
              </div>
              <div className="text-[11px] text-slate-400 font-mono-num">
                UID: {selectedUser.uid} · Email: {selectedUser.email} · Terms v{selectedUser.acceptedTermsVersion ?? 1} / Privacy v
                {selectedUser.acceptedPrivacyVersion ?? 1}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setSelectedUser(null)}
              className="p-2 rounded-lg bg-white/5 text-slate-300 hover:text-white"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {(
              [
                ['actions', 'Profile & Moderation'],
                ['orders', `Orders (${orders.filter((o) => o.uid === selectedUser.uid).length})`],
                ['deposits', `Deposits (${deposits.filter((d) => d.uid === selectedUser.uid).length})`],
                ['ledger', `Ledger (${ledger.filter((l) => l.uid === selectedUser.uid).length})`],
                ['logins', `Login History (${loginEvents.filter((e) => e.uid === selectedUser.uid).length})`],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                onClick={() => setDrawerTab(k)}
                className={`px-3 py-1.5 rounded-lg border ${
                  drawerTab === k
                    ? 'bg-gradient-to-r from-violet-600 to-pink-500 text-white border-transparent font-semibold'
                    : 'bg-[#09090F] text-slate-300 border-white/10'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {drawerTab === 'actions' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-400 mb-1">Full Name</label>
                  <input
                    type="text"
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    className="w-full min-h-[40px] px-3 rounded-xl bg-[#09090F] border border-white/10 text-white"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1">Phone</label>
                  <input
                    type="text"
                    value={editPhone}
                    onChange={(e) => setEditPhone(e.target.value)}
                    className="w-full min-h-[40px] px-3 rounded-xl bg-[#09090F] border border-white/10 text-white"
                  />
                </div>
              </div>

              <input
                type="text"
                value={userReason}
                onChange={(e) => setUserReason(e.target.value)}
                placeholder="Required audit reason..."
                className="w-full min-h-[40px] px-3 rounded-xl bg-[#09090F] border border-white/10 text-white"
              />

              <textarea
                rows={2}
                value={userNotes}
                onChange={(e) => setUserNotes(e.target.value)}
                placeholder="Internal staff notes..."
                className="w-full p-3 rounded-xl bg-[#09090F] border border-white/10 text-white"
              />

              {canSupport && (
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      runUserAction(
                        () =>
                          adminManageUser({
                            targetUid: selectedUser.uid,
                            adminUid,
                            adminRole,
                            action: 'edit_profile',
                            reason: userReason || 'Updated user profile details',
                            editName,
                            editPhone,
                          }),
                        'User profile details updated',
                      )
                    }
                    className="px-3.5 py-2 rounded-xl bg-gradient-to-r from-violet-600 to-pink-500 text-white font-semibold"
                  >
                    Save Profile Info
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      runUserAction(
                        () =>
                          adminManageUser({
                            targetUid: selectedUser.uid,
                            adminUid,
                            adminRole,
                            action: selectedUser.status === 'active' ? 'suspend' : 'activate',
                            reason: userReason,
                          }),
                        selectedUser.status === 'active' ? 'User suspended' : 'User activated',
                      )
                    }
                    className="px-3.5 py-2 rounded-xl bg-amber-500 text-slate-950 font-semibold flex items-center gap-1.5"
                  >
                    <UserCheck className="w-3.5 h-3.5" />
                    <span>{selectedUser.status === 'active' ? 'Suspend User' : 'Activate User'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      runUserAction(
                        () =>
                          adminManageUser({
                            targetUid: selectedUser.uid,
                            adminUid,
                            adminRole,
                            action: 'ban',
                            reason: userReason,
                          }),
                        'User permanently banned',
                      )
                    }
                    className="px-3.5 py-2 rounded-xl bg-red-600 text-white font-semibold flex items-center gap-1.5"
                  >
                    <Ban className="w-3.5 h-3.5" />
                    <span>Ban User</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      runUserAction(
                        () =>
                          adminManageUser({
                            targetUid: selectedUser.uid,
                            adminUid,
                            adminRole,
                            action: 'force_logout',
                            reason: userReason || 'Force session revocation',
                          }),
                        'Session revocation timestamp recorded',
                      )
                    }
                    className="px-3.5 py-2 rounded-xl bg-white/10 text-white"
                  >
                    Force Logout
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      runUserAction(
                        () =>
                          adminManageUser({
                            targetUid: selectedUser.uid,
                            adminUid,
                            adminRole,
                            action: 'update_notes',
                            reason: userReason || 'Updated internal notes',
                            internalNotes: userNotes,
                          }),
                        'Internal notes saved',
                      )
                    }
                    className="px-3.5 py-2 rounded-xl bg-emerald-500 text-slate-950 font-semibold"
                  >
                    Save Notes
                  </button>
                  {adminRole === 'super_admin' && (
                    <button
                      type="button"
                      onClick={() =>
                        runUserAction(
                          () =>
                            adminManageUser({
                              targetUid: selectedUser.uid,
                              adminUid,
                              adminRole,
                              action: 'anonymize',
                              reason: userReason,
                            }),
                          'User anonymized',
                        )
                      }
                      className="px-3.5 py-2 rounded-xl bg-red-500/20 border border-red-500/40 text-red-200 font-semibold"
                    >
                      Anonymize / Delete
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          {drawerTab === 'orders' && (
            <div className="divide-y divide-white/10 max-h-64 overflow-y-auto">
              {orders
                .filter((o) => o.uid === selectedUser.uid)
                .map((o) => (
                  <div key={o.id} className="py-2.5 flex justify-between gap-2">
                    <div>
                      <span className="text-white font-mono-num">{o.orderNumber}</span> · {o.serviceNameEn}
                      <div className="text-[11px] text-slate-400">{formatDateTime(o.createdAt)}</div>
                    </div>
                    <div className="text-right">
                      <div className="text-pink-300 font-semibold">{formatEtb(o.totalCents)}</div>
                      <div className="text-[11px] text-slate-400">{o.status}</div>
                    </div>
                  </div>
                ))}
            </div>
          )}

          {drawerTab === 'deposits' && (
            <div className="divide-y divide-white/10 max-h-64 overflow-y-auto">
              {deposits
                .filter((d) => d.uid === selectedUser.uid)
                .map((d) => (
                  <div key={d.id} className="py-2.5 flex justify-between gap-2">
                    <div>
                      <span className="text-white font-mono-num">
                        {d.method.toUpperCase()} {d.reference}
                      </span>
                      <div className="text-[11px] text-slate-400">{formatDateTime(d.createdAt)}</div>
                    </div>
                    <div className="text-right">
                      <div className="text-emerald-400 font-semibold">{formatEtb(d.amountCents)}</div>
                      <div className="text-[11px] text-slate-400">{d.status}</div>
                    </div>
                  </div>
                ))}
            </div>
          )}

          {drawerTab === 'ledger' && (
            <div className="divide-y divide-white/10 max-h-64 overflow-y-auto">
              {ledger
                .filter((l) => l.uid === selectedUser.uid)
                .map((l) => (
                  <div key={l.id} className="py-2.5 flex justify-between gap-2">
                    <div>
                      <div className="text-white">{l.reason}</div>
                      <div className="text-[11px] text-slate-400">
                        {l.type} · Bal {formatEtb(l.balanceAfterCents)} · {formatDateTime(l.createdAt)}
                      </div>
                    </div>
                    <div className={`font-semibold tabular-nums ${l.amountCents >= 0 ? 'text-emerald-400' : 'text-slate-200'}`}>
                      {l.amountCents >= 0 ? `+${formatEtb(l.amountCents)}` : formatEtb(l.amountCents)}
                    </div>
                  </div>
                ))}
            </div>
          )}

          {drawerTab === 'logins' && (
            <div className="divide-y divide-white/10 max-h-64 overflow-y-auto">
              {loginEvents
                .filter((e) => e.uid === selectedUser.uid)
                .map((e) => (
                  <div key={e.id} className="py-2 flex justify-between gap-2">
                    <div>
                      <div className="text-white">
                        {e.method} · {e.success ? 'Success' : 'Failed'}
                      </div>
                      <div className="text-[11px] text-slate-500 truncate max-w-md">{e.userAgent}</div>
                    </div>
                    <div className="text-slate-400">{formatDateTime(e.createdAt)}</div>
                  </div>
                ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

interface AdminRolesViewProps {
  currentUid: string;
  adminUser: AdminUser;
  admins: AdminUser[];
  roles: RoleDefinition[];
  onRefresh: () => Promise<void>;
}

export const AdminRolesView: React.FC<AdminRolesViewProps> = ({
  currentUid,
  adminUser,
  admins,
  roles,
  onRefresh,
}) => {
  const isSuper = adminUser.roleId === 'super_admin';
  const [newAdminUid, setNewAdminUid] = useState('');
  const [newAdminEmail, setNewAdminEmail] = useState('');
  const [newAdminRole, setNewAdminRole] = useState<RoleId>('support');
  const [roleReason, setRoleReason] = useState('');
  const [roleMsg, setRoleMsg] = useState<string | null>(null);
  const [roleError, setRoleError] = useState<string | null>(null);

  const mergedRoles: RoleDefinition[] = useMemo(() => {
    const byId = new Map(roles.map((r) => [r.id, r]));
    return DEFAULT_ROLES.map((def) => {
      const saved = byId.get(def.id as RoleId);
      return (
        saved ?? {
          id: def.id as RoleId,
          name: def.name,
          description: def.description,
          permissionKeys: [...def.permissionKeys],
        }
      );
    });
  }, [roles]);

  const [editingPermissions, setEditingPermissions] = useState<Record<string, string[]>>(() =>
    Object.fromEntries(mergedRoles.map((r) => [r.id, r.permissionKeys])),
  );

  const togglePerm = (roleId: RoleId, perm: string) => {
    if (!isSuper || roleId === 'super_admin') return;
    setEditingPermissions((prev) => {
      const cur = prev[roleId] || mergedRoles.find((r) => r.id === roleId)?.permissionKeys || [];
      const next = cur.includes(perm) ? cur.filter((p) => p !== perm) : [...cur, perm];
      return { ...prev, [roleId]: next };
    });
  };

  return (
    <div className="space-y-6 text-xs">
      {roleMsg && <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-300">{roleMsg}</div>}
      {roleError && <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-red-300">{roleError}</div>}

      {/* Authorized Admin Accounts */}
      <div className="bg-[#11111B] border border-white/10 rounded-2xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-semibold text-white">
            <Users className="w-4 h-4 text-pink-400" />
            <span>Authorized Administrators ({admins.length})</span>
          </div>
          <span className="inline-flex items-center gap-1.5 text-[11px] text-emerald-300 bg-emerald-500/10 border border-emerald-500/30 px-2.5 py-1 rounded-lg">
            <KeyRound className="w-3.5 h-3.5" />
            2FA Enforced on Every Admin Login
          </span>
        </div>

        <div className="divide-y divide-white/10">
          {(() => {
            const activeSuperAdminCount = admins.filter((x) => x.roleId === 'super_admin' && x.isActive).length;
            return admins.map((a) => {
              const isLastActiveSuperAdmin =
                a.roleId === 'super_admin' && a.isActive && activeSuperAdminCount <= 1;
              return (
                <div key={a.uid} className="py-3 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="text-white font-medium flex items-center gap-2">
                      <span>{a.email}</span>
                      <span className="px-2 py-0.5 rounded bg-purple-500/20 text-purple-200 text-[10px]">{a.roleId}</span>
                      {isLastActiveSuperAdmin && (
                        <span className="px-2 py-0.5 rounded bg-amber-500/15 border border-amber-400/30 text-amber-200 text-[10px]">
                          Protected Last Super Admin
                        </span>
                      )}
                    </div>
                    <div className="text-slate-400 font-mono-num mt-0.5">
                      UID: {a.uid} · Active: {String(a.isActive)} · TOTP 2FA: {a.totpEnabled ? 'Configured' : 'Pending Setup'}
                    </div>
                  </div>
                  {isSuper && (
                    <div className="flex gap-2">
                      <button
                        type="button"
                        disabled={isLastActiveSuperAdmin && a.isActive}
                        title={isLastActiveSuperAdmin ? 'Cannot disable the last active super_admin' : undefined}
                        onClick={async () => {
                          setRoleMsg(null);
                          setRoleError(null);
                          try {
                            await adminUpsertAdminUser({
                              targetUid: a.uid,
                              email: a.email,
                              roleId: a.roleId,
                              isActive: !a.isActive,
                              adminUid: currentUid,
                              adminRole: adminUser.roleId,
                              reason: a.isActive ? 'Deactivated admin account' : 'Reactivated admin account',
                            });
                            setRoleMsg('Admin status updated');
                            await onRefresh();
                          } catch (err) {
                            setRoleError(err instanceof Error ? err.message : 'Failed');
                          }
                        }}
                        className="px-3 py-1.5 rounded-lg bg-white/5 border border-white/10 text-slate-200 disabled:opacity-40 disabled:cursor-not-allowed"
                      >
                        {a.isActive ? 'Disable' : 'Enable'}
                      </button>
                      <button
                        type="button"
                        disabled={isLastActiveSuperAdmin}
                        title={isLastActiveSuperAdmin ? 'Cannot remove the last active super_admin' : undefined}
                        onClick={async () => {
                          setRoleMsg(null);
                          setRoleError(null);
                          try {
                            await adminUpsertAdminUser({
                              targetUid: a.uid,
                              email: a.email,
                              roleId: a.roleId,
                              isActive: a.isActive,
                              adminUid: currentUid,
                              adminRole: adminUser.roleId,
                              reason: 'Removed admin via Roles panel',
                              remove: true,
                            });
                            setRoleMsg('Admin removed');
                            await onRefresh();
                          } catch (err) {
                            setRoleError(err instanceof Error ? err.message : 'Failed');
                          }
                        }}
                        className="px-3 py-1.5 rounded-lg bg-red-500/15 border border-red-500/30 text-red-300 disabled:opacity-40 disabled:cursor-not-allowed"
                      >
                        Remove
                      </button>
                    </div>
                  )}
                </div>
              );
            });
          })()}
        </div>
      </div>

      {/* Add Admin */}
      {isSuper && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setRoleMsg(null);
            setRoleError(null);
            try {
              await adminUpsertAdminUser({
                targetUid: newAdminUid.trim(),
                email: newAdminEmail.trim(),
                roleId: newAdminRole,
                isActive: true,
                adminUid: currentUid,
                adminRole: adminUser.roleId,
                reason: roleReason || 'Assigned admin role',
              });
              setRoleMsg('Admin saved');
              setNewAdminUid('');
              setNewAdminEmail('');
              setRoleReason('');
              await onRefresh();
            } catch (err) {
              setRoleError(err instanceof Error ? err.message : 'Failed');
            }
          }}
          className="bg-[#11111B] border border-white/10 rounded-2xl p-5 space-y-3"
        >
          <div className="flex items-center gap-2 text-sm font-semibold text-white">
            <UserCog className="w-4 h-4 text-purple-400" />
            <span>Add or Update Admin Role (Super Admin Only)</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              required
              placeholder="Target User UID"
              value={newAdminUid}
              onChange={(e) => setNewAdminUid(e.target.value)}
              className="min-h-[40px] px-3 rounded-xl bg-[#09090F] border border-white/10 text-white"
            />
            <input
              required
              type="email"
              placeholder="Admin Email"
              value={newAdminEmail}
              onChange={(e) => setNewAdminEmail(e.target.value)}
              className="min-h-[40px] px-3 rounded-xl bg-[#09090F] border border-white/10 text-white"
            />
            <select
              value={newAdminRole}
              onChange={(e) => setNewAdminRole(e.target.value as RoleId)}
              className="min-h-[40px] px-3 rounded-xl bg-[#09090F] border border-white/10 text-white"
            >
              <option value="super_admin">super_admin</option>
              <option value="finance">finance</option>
              <option value="operations">operations</option>
              <option value="support">support</option>
              <option value="viewer">viewer</option>
            </select>
            <input
              required
              placeholder="Audit reason..."
              value={roleReason}
              onChange={(e) => setRoleReason(e.target.value)}
              className="min-h-[40px] px-3 rounded-xl bg-[#09090F] border border-white/10 text-white"
            />
          </div>
          <button type="submit" className="px-4 py-2 rounded-xl bg-gradient-to-r from-violet-600 to-pink-500 text-white font-semibold">
            Save Admin Role
          </button>
        </form>
      )}

      {/* Role Permission Matrix */}
      <div className="bg-[#11111B] border border-white/10 rounded-2xl p-5 space-y-4">
        <div className="flex items-center gap-2 text-sm font-semibold text-white">
          <ShieldCheck className="w-4 h-4 text-emerald-400" />
          <span>Role Permissions Matrix</span>
        </div>

        <div className="space-y-4">
          {mergedRoles.map((role) => {
            const currentKeys = editingPermissions[role.id] || role.permissionKeys;
            return (
              <div key={role.id} className="p-4 rounded-xl bg-[#09090F] border border-white/10 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-sm font-semibold text-white">
                      {role.name} <span className="text-[11px] font-mono-num text-pink-400">({role.id})</span>
                    </div>
                    <div className="text-slate-400">{role.description}</div>
                  </div>
                  {isSuper && role.id !== 'super_admin' && (
                    <button
                      type="button"
                      onClick={async () => {
                        setRoleMsg(null);
                        setRoleError(null);
                        try {
                          await adminSaveRolePermissions({
                            role: { ...role, permissionKeys: currentKeys },
                            adminUid: currentUid,
                            adminRole: adminUser.roleId,
                            reason: `Updated permissions for ${role.id}`,
                          });
                          setRoleMsg(`Saved permissions for ${role.name}`);
                          await onRefresh();
                        } catch (err) {
                          setRoleError(err instanceof Error ? err.message : 'Failed');
                        }
                      }}
                      className="px-3.5 py-1.5 rounded-lg bg-gradient-to-r from-violet-600 to-pink-500 text-white font-semibold"
                    >
                      Save Matrix
                    </button>
                  )}
                </div>

                {role.id === 'super_admin' ? (
                  <div className="text-emerald-300 font-mono-num">[*] Full unrestricted platform governance</div>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
                    {ALL_PERMISSION_KEYS.map((perm) => (
                      <label key={perm} className="flex items-center gap-2 text-slate-300 cursor-pointer">
                        <input
                          type="checkbox"
                          disabled={!isSuper}
                          checked={currentKeys.includes(perm)}
                          onChange={() => togglePerm(role.id, perm)}
                          className="accent-purple-500"
                        />
                        <span className="font-mono-num text-[11px]">{perm}</span>
                      </label>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
