import React, { useState } from 'react';
import { ArrowDown, ArrowUp, Percent, Plus, Tag, Trash2 } from 'lucide-react';
import {
  adminBulkAdjustServicePrices,
  adminDeleteCatalogDoc,
  adminSaveCategory,
  adminSaveCoupon,
  adminSavePlatform,
  adminSaveService,
  adminTogglePlatform,
} from '../../services/firestoreService.ts';
import type {
  CategoryItem,
  CouponItem,
  PlatformItem,
  RoleId,
  ServiceItem,
  ServiceType,
} from '../../types/boostora.ts';
import { formatDateTime, formatEtb, makeId } from '../../utils/format.ts';

interface AdminCatalogCouponsViewProps {
  adminUid: string;
  adminRole: RoleId;
  platforms: PlatformItem[];
  categories: CategoryItem[];
  services: ServiceItem[];
  coupons: CouponItem[];
  onRefresh: () => Promise<void>;
}

export const AdminCatalogCouponsView: React.FC<AdminCatalogCouponsViewProps> = ({
  adminUid,
  adminRole,
  platforms,
  categories,
  services,
  coupons,
  onRefresh,
}) => {
  const canOps = adminRole === 'super_admin' || adminRole === 'operations';
  const [subTab, setSubTab] = useState<'services' | 'platforms' | 'categories' | 'coupons'>('services');
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Service editing + bulk adjust
  const [editingService, setEditingService] = useState<Partial<ServiceItem> | null>(null);
  const [selectedServiceIds, setSelectedServiceIds] = useState<string[]>([]);
  const [bulkMode, setBulkMode] = useState<'percent' | 'fixed_cents'>('percent');
  const [bulkDelta, setBulkDelta] = useState('10');

  // Platform editing
  const [editingPlatform, setEditingPlatform] = useState<Partial<PlatformItem> | null>(null);

  // Category editing
  const [editingCategory, setEditingCategory] = useState<Partial<CategoryItem> | null>(null);

  // Coupon editing
  const [editingCoupon, setEditingCoupon] = useState<{
    code: string;
    discountType: 'percent' | 'fixed';
    discountValueInput: string;
    minOrderBirr: string;
    maxUses: string;
    usedCount: number;
    isEnabled: boolean;
    isNew: boolean;
  } | null>(null);

  const runAction = async (fn: () => Promise<void>, okText: string) => {
    setError(null);
    setFeedback(null);
    try {
      await fn();
      setFeedback(okText);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Action failed');
    }
  };

  const toggleServiceSelection = (id: string) => {
    setSelectedServiceIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const reorderService = async (svc: ServiceItem, delta: -1 | 1) => {
    await runAction(
      () =>
        adminSaveService({
          service: { ...svc, sortOrder: Math.max(1, svc.sortOrder + delta) },
          isNew: false,
          adminUid,
          adminRole,
          reason: 'Reordered service sortOrder',
        }),
      `Moved ${svc.nameEn}`,
    );
  };

  return (
    <div className="space-y-5 text-xs">
      {feedback && <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-300">{feedback}</div>}
      {error && <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-red-300">{error}</div>}

      <div className="flex flex-wrap items-center gap-2">
        {(
          [
            ['services', `Services (${services.length})`],
            ['platforms', `Platforms (${platforms.length})`],
            ['categories', `Categories (${categories.length})`],
            ['coupons', `Coupons & Discounts (${coupons.length})`],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setSubTab(key)}
            className={`px-3.5 min-h-[38px] rounded-xl border font-medium transition-colors ${
              subTab === key
                ? 'bg-gradient-to-r from-violet-600 to-pink-500 text-white border-transparent font-semibold'
                : 'bg-[#11111B] text-slate-300 border-white/10 hover:border-purple-400/40'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* SERVICES */}
      {subTab === 'services' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            {canOps && (
              <div className="flex flex-wrap items-center gap-2 bg-[#11111B] border border-white/10 rounded-xl p-2.5">
                <Percent className="w-4 h-4 text-pink-400" />
                <span className="text-slate-300">Bulk Price ({selectedServiceIds.length} selected):</span>
                <select
                  value={bulkMode}
                  onChange={(e) => setBulkMode(e.target.value as 'percent' | 'fixed_cents')}
                  className="px-2 py-1 rounded-lg bg-[#09090F] border border-white/10 text-white"
                >
                  <option value="percent">% Change</option>
                  <option value="fixed_cents">Fixed ETB +/-</option>
                </select>
                <input
                  type="number"
                  value={bulkDelta}
                  onChange={(e) => setBulkDelta(e.target.value)}
                  className="w-20 px-2 py-1 rounded-lg bg-[#09090F] border border-white/10 text-white"
                />
                <button
                  type="button"
                  disabled={selectedServiceIds.length === 0}
                  onClick={() =>
                    runAction(async () => {
                      const val = Number(bulkDelta) || 0;
                      await adminBulkAdjustServicePrices({
                        serviceIds: selectedServiceIds,
                        mode: bulkMode,
                        deltaValue: bulkMode === 'percent' ? val : Math.round(val * 100),
                        adminUid,
                        adminRole,
                        reason: `Bulk price adjust (${bulkMode}: ${bulkDelta})`,
                      });
                      setSelectedServiceIds([]);
                    }, 'Bulk price adjustment applied')
                  }
                  className="px-3 py-1.5 rounded-lg bg-gradient-to-r from-violet-600 to-pink-500 text-white font-semibold disabled:opacity-40"
                >
                  Apply Bulk
                </button>
              </div>
            )}

            {canOps && (
              <button
                type="button"
                onClick={() =>
                  setEditingService({
                    id: makeId('svc'),
                    platformId: platforms[0]?.id || 'plat_tiktok',
                    categoryId: categories[0]?.id || 'cat_design',
                    serviceType: 'content_design',
                    nameEn: '',
                    nameAm: '',
                    descriptionEn: '',
                    descriptionAm: '',
                    requirementsEn: '',
                    requirementsAm: '',
                    priceCents: 50000,
                    minQty: 1,
                    maxQty: 10,
                    deliveryTimeHours: 48,
                    isEnabled: true,
                    isArchived: false,
                    sortOrder: services.length + 1,
                  })
                }
                className="px-4 py-2 min-h-[40px] rounded-xl bg-gradient-to-r from-violet-600 to-pink-500 text-white font-semibold flex items-center gap-1.5"
              >
                <Plus className="w-4 h-4" />
                <span>Add Service</span>
              </button>
            )}
          </div>

          {editingService && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const isNew = !services.some((s) => s.id === editingService.id);
                runAction(
                  () =>
                    adminSaveService({
                      service: editingService as Omit<ServiceItem, 'createdAt' | 'updatedAt'>,
                      isNew,
                      adminUid,
                      adminRole,
                      reason: isNew ? 'Created service' : 'Updated service',
                    }),
                  'Service saved',
                ).then(() => setEditingService(null));
              }}
              className="bg-[#11111B] border border-purple-500/40 rounded-2xl p-5 grid grid-cols-1 sm:grid-cols-2 gap-3"
            >
              <input
                required
                placeholder="English Title"
                value={editingService.nameEn || ''}
                onChange={(e) => setEditingService({ ...editingService, nameEn: e.target.value })}
                className="min-h-[40px] px-3 rounded-xl bg-[#09090F] border border-white/10 text-white"
              />
              <input
                required
                placeholder="Amharic Title"
                value={editingService.nameAm || ''}
                onChange={(e) => setEditingService({ ...editingService, nameAm: e.target.value })}
                className="min-h-[40px] px-3 rounded-xl bg-[#09090F] border border-white/10 text-white"
              />
              <select
                value={editingService.platformId}
                onChange={(e) => setEditingService({ ...editingService, platformId: e.target.value })}
                className="min-h-[40px] px-3 rounded-xl bg-[#09090F] border border-white/10 text-white"
              >
                {platforms.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.nameEn}
                  </option>
                ))}
              </select>
              <select
                value={editingService.categoryId}
                onChange={(e) => setEditingService({ ...editingService, categoryId: e.target.value })}
                className="min-h-[40px] px-3 rounded-xl bg-[#09090F] border border-white/10 text-white"
              >
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nameEn}
                  </option>
                ))}
              </select>
              <select
                value={editingService.serviceType}
                onChange={(e) => setEditingService({ ...editingService, serviceType: e.target.value as ServiceType })}
                className="min-h-[40px] px-3 rounded-xl bg-[#09090F] border border-white/10 text-white"
              >
                <option value="content_design">Content Design</option>
                <option value="video_editing">Video Editing</option>
                <option value="ad_campaign_setup">Official Ad Campaign Setup</option>
                <option value="page_management">Page Management</option>
                <option value="community_bot_setup">Community & Bot Setup</option>
              </select>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="number"
                  required
                  placeholder="Price (Cents)"
                  value={editingService.priceCents ?? 50000}
                  onChange={(e) => setEditingService({ ...editingService, priceCents: Number(e.target.value) })}
                  className="min-h-[40px] px-3 rounded-xl bg-[#09090F] border border-white/10 text-white"
                />
                <input
                  type="number"
                  required
                  placeholder="Hours"
                  value={editingService.deliveryTimeHours ?? 48}
                  onChange={(e) => setEditingService({ ...editingService, deliveryTimeHours: Number(e.target.value) })}
                  className="min-h-[40px] px-3 rounded-xl bg-[#09090F] border border-white/10 text-white"
                />
              </div>
              <textarea
                required
                placeholder="English Description"
                value={editingService.descriptionEn || ''}
                onChange={(e) => setEditingService({ ...editingService, descriptionEn: e.target.value })}
                className="p-3 rounded-xl bg-[#09090F] border border-white/10 text-white"
              />
              <textarea
                required
                placeholder="Amharic Description"
                value={editingService.descriptionAm || ''}
                onChange={(e) => setEditingService({ ...editingService, descriptionAm: e.target.value })}
                className="p-3 rounded-xl bg-[#09090F] border border-white/10 text-white"
              />
              <input
                required
                placeholder="English Requirements"
                value={editingService.requirementsEn || ''}
                onChange={(e) => setEditingService({ ...editingService, requirementsEn: e.target.value })}
                className="min-h-[40px] px-3 rounded-xl bg-[#09090F] border border-white/10 text-white"
              />
              <input
                required
                placeholder="Amharic Requirements"
                value={editingService.requirementsAm || ''}
                onChange={(e) => setEditingService({ ...editingService, requirementsAm: e.target.value })}
                className="min-h-[40px] px-3 rounded-xl bg-[#09090F] border border-white/10 text-white"
              />
              <div className="sm:col-span-2 flex items-center justify-between gap-3">
                <label className="flex items-center gap-2 text-slate-300">
                  <input
                    type="checkbox"
                    checked={Boolean(editingService.isEnabled)}
                    onChange={(e) => setEditingService({ ...editingService, isEnabled: e.target.checked })}
                  />
                  <span>Enabled</span>
                </label>
                <div className="flex gap-2">
                  <button type="button" onClick={() => setEditingService(null)} className="px-4 py-2 rounded-xl border border-white/10 text-slate-300">
                    Cancel
                  </button>
                  <button type="submit" className="px-4 py-2 rounded-xl bg-gradient-to-r from-violet-600 to-pink-500 text-white font-semibold">
                    Save Service
                  </button>
                </div>
              </div>
            </form>
          )}

          <div className="overflow-x-auto bg-[#11111B] border border-white/10 rounded-2xl">
            <table className="w-full text-left">
              <thead className="border-b border-white/10 text-slate-400">
                <tr>
                  <th className="p-3 w-8">
                    <input
                      type="checkbox"
                      checked={services.length > 0 && selectedServiceIds.length === services.length}
                      onChange={(e) => setSelectedServiceIds(e.target.checked ? services.map((s) => s.id) : [])}
                    />
                  </th>
                  <th className="p-3">Order</th>
                  <th className="p-3">Service</th>
                  <th className="p-3">Type</th>
                  <th className="p-3 text-right">Price</th>
                  <th className="p-3">State</th>
                  <th className="p-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/10">
                {[...services]
                  .sort((a, b) => a.sortOrder - b.sortOrder)
                  .map((s) => (
                    <tr key={s.id} className="hover:bg-white/[0.02]">
                      <td className="p-3">
                        <input
                          type="checkbox"
                          checked={selectedServiceIds.includes(s.id)}
                          onChange={() => toggleServiceSelection(s.id)}
                        />
                      </td>
                      <td className="p-3">
                        <div className="flex items-center gap-1">
                          <span className="font-mono-num text-slate-400 w-5">{s.sortOrder}</span>
                          {canOps && (
                            <>
                              <button type="button" onClick={() => reorderService(s, -1)} className="p-1 rounded bg-white/5 text-slate-300">
                                <ArrowUp className="w-3 h-3" />
                              </button>
                              <button type="button" onClick={() => reorderService(s, 1)} className="p-1 rounded bg-white/5 text-slate-300">
                                <ArrowDown className="w-3 h-3" />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                      <td className="p-3 text-white font-medium">{s.nameEn}</td>
                      <td className="p-3 text-slate-400">{s.serviceType}</td>
                      <td className="p-3 text-right tabular-nums text-pink-300 font-semibold">{formatEtb(s.priceCents)}</td>
                      <td className="p-3 text-slate-300">{s.isEnabled ? 'Active' : 'Disabled'}</td>
                      <td className="p-3 text-right space-x-1.5">
                        {canOps && (
                          <>
                            <button
                              type="button"
                              onClick={() => setEditingService(s)}
                              className="px-2.5 py-1 rounded-lg bg-white/5 border border-white/10 text-white"
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                runAction(
                                  () =>
                                    adminDeleteCatalogDoc({
                                      collectionName: 'services',
                                      docId: s.id,
                                      adminUid,
                                      adminRole,
                                      reason: `Deleted service ${s.nameEn}`,
                                    }),
                                  'Service deleted',
                                )
                              }
                              className="p-1.5 rounded-lg bg-red-500/15 text-red-300"
                            >
                              <Trash2 className="w-3.5 h-3.5 inline" />
                            </button>
                          </>
                        )}
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* PLATFORMS */}
      {subTab === 'platforms' && (
        <div className="space-y-4">
          <div className="flex justify-end">
            {canOps && (
              <button
                type="button"
                onClick={() =>
                  setEditingPlatform({
                    id: makeId('plat'),
                    slug: '',
                    nameEn: '',
                    nameAm: '',
                    iconKey: 'globe',
                    sortOrder: platforms.length + 1,
                    isEnabled: true,
                    isArchived: false,
                  })
                }
                className="px-4 py-2 rounded-xl bg-gradient-to-r from-violet-600 to-pink-500 text-white font-semibold"
              >
                + Add Platform
              </button>
            )}
          </div>

          {editingPlatform && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const isNew = !platforms.some((p) => p.id === editingPlatform.id);
                runAction(
                  () =>
                    adminSavePlatform({
                      platform: editingPlatform as Omit<PlatformItem, 'updatedAt'>,
                      isNew,
                      adminUid,
                      adminRole,
                    }),
                  'Platform saved',
                ).then(() => setEditingPlatform(null));
              }}
              className="bg-[#11111B] border border-purple-500/40 rounded-2xl p-4 grid grid-cols-1 sm:grid-cols-4 gap-3"
            >
              <input
                required
                placeholder="Slug (e.g. linkedin)"
                value={editingPlatform.slug || ''}
                onChange={(e) => setEditingPlatform({ ...editingPlatform, slug: e.target.value })}
                className="min-h-[38px] px-3 rounded-xl bg-[#09090F] border border-white/10 text-white"
              />
              <input
                required
                placeholder="Name (EN)"
                value={editingPlatform.nameEn || ''}
                onChange={(e) => setEditingPlatform({ ...editingPlatform, nameEn: e.target.value })}
                className="min-h-[38px] px-3 rounded-xl bg-[#09090F] border border-white/10 text-white"
              />
              <input
                required
                placeholder="Name (AM)"
                value={editingPlatform.nameAm || ''}
                onChange={(e) => setEditingPlatform({ ...editingPlatform, nameAm: e.target.value })}
                className="min-h-[38px] px-3 rounded-xl bg-[#09090F] border border-white/10 text-white"
              />
              <div className="flex gap-2">
                <button type="submit" className="px-4 rounded-xl bg-gradient-to-r from-violet-600 to-pink-500 text-white font-semibold">
                  Save
                </button>
                <button type="button" onClick={() => setEditingPlatform(null)} className="px-3 rounded-xl border border-white/10 text-slate-300">
                  Cancel
                </button>
              </div>
            </form>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {[...platforms]
              .sort((a, b) => a.sortOrder - b.sortOrder)
              .map((p) => (
                <div key={p.id} className="bg-[#11111B] border border-white/10 rounded-2xl p-4 flex items-center justify-between gap-2">
                  <div>
                    <div className="text-white font-medium">{p.nameEn}</div>
                    <div className="text-slate-400">{p.nameAm} · #{p.sortOrder}</div>
                  </div>
                  {canOps && (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => runAction(() => adminTogglePlatform({ platform: p, adminUid, adminRole }), `${p.nameEn} toggled`)}
                        className={`px-2.5 py-1 rounded-lg border ${
                          p.isEnabled ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300' : 'bg-white/5 border-white/10 text-slate-400'
                        }`}
                      >
                        {p.isEnabled ? 'ON' : 'OFF'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingPlatform(p)}
                        className="px-2.5 py-1 rounded-lg bg-white/5 border border-white/10 text-white"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          runAction(
                            () =>
                              adminDeleteCatalogDoc({
                                collectionName: 'platforms',
                                docId: p.id,
                                adminUid,
                                adminRole,
                                reason: `Deleted platform ${p.nameEn}`,
                              }),
                            'Platform deleted',
                          )
                        }
                        className="p-1.5 rounded-lg bg-red-500/15 text-red-300"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              ))}
          </div>
        </div>
      )}

      {/* CATEGORIES */}
      {subTab === 'categories' && (
        <div className="space-y-4">
          <div className="flex justify-end">
            {canOps && (
              <button
                type="button"
                onClick={() =>
                  setEditingCategory({
                    id: makeId('cat'),
                    slug: '',
                    nameEn: '',
                    nameAm: '',
                    descriptionEn: '',
                    descriptionAm: '',
                    iconKey: 'layers',
                    sortOrder: categories.length + 1,
                    isEnabled: true,
                    isArchived: false,
                  })
                }
                className="px-4 py-2 rounded-xl bg-gradient-to-r from-violet-600 to-pink-500 text-white font-semibold"
              >
                + Add Category
              </button>
            )}
          </div>

          {editingCategory && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const isNew = !categories.some((c) => c.id === editingCategory.id);
                runAction(
                  () =>
                    adminSaveCategory({
                      category: editingCategory as Omit<CategoryItem, 'updatedAt'>,
                      isNew,
                      adminUid,
                      adminRole,
                    }),
                  'Category saved',
                ).then(() => setEditingCategory(null));
              }}
              className="bg-[#11111B] border border-purple-500/40 rounded-2xl p-4 grid grid-cols-1 sm:grid-cols-4 gap-3"
            >
              <input
                required
                placeholder="Slug"
                value={editingCategory.slug || ''}
                onChange={(e) => setEditingCategory({ ...editingCategory, slug: e.target.value })}
                className="min-h-[38px] px-3 rounded-xl bg-[#09090F] border border-white/10 text-white"
              />
              <input
                required
                placeholder="Name (EN)"
                value={editingCategory.nameEn || ''}
                onChange={(e) => setEditingCategory({ ...editingCategory, nameEn: e.target.value })}
                className="min-h-[38px] px-3 rounded-xl bg-[#09090F] border border-white/10 text-white"
              />
              <input
                required
                placeholder="Name (AM)"
                value={editingCategory.nameAm || ''}
                onChange={(e) => setEditingCategory({ ...editingCategory, nameAm: e.target.value })}
                className="min-h-[38px] px-3 rounded-xl bg-[#09090F] border border-white/10 text-white"
              />
              <div className="flex gap-2">
                <button type="submit" className="px-4 rounded-xl bg-gradient-to-r from-violet-600 to-pink-500 text-white font-semibold">
                  Save
                </button>
                <button type="button" onClick={() => setEditingCategory(null)} className="px-3 rounded-xl border border-white/10 text-slate-300">
                  Cancel
                </button>
              </div>
            </form>
          )}

          <div className="divide-y divide-white/10 bg-[#11111B] border border-white/10 rounded-2xl">
            {[...categories]
              .sort((a, b) => a.sortOrder - b.sortOrder)
              .map((c) => (
                <div key={c.id} className="p-4 flex items-center justify-between gap-2">
                  <div>
                    <div className="text-white font-medium">{c.nameEn} · {c.nameAm}</div>
                    <div className="text-slate-400">Slug: {c.slug} · Order #{c.sortOrder} · {c.isEnabled ? 'Active' : 'Disabled'}</div>
                  </div>
                  {canOps && (
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => setEditingCategory(c)}
                        className="px-2.5 py-1 rounded-lg bg-white/5 border border-white/10 text-white"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          runAction(
                            () =>
                              adminDeleteCatalogDoc({
                                collectionName: 'categories',
                                docId: c.id,
                                adminUid,
                                adminRole,
                                reason: `Deleted category ${c.nameEn}`,
                              }),
                            'Category deleted',
                          )
                        }
                        className="p-1.5 rounded-lg bg-red-500/15 text-red-300"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              ))}
          </div>
        </div>
      )}

      {/* COUPONS & DISCOUNTS */}
      {subTab === 'coupons' && (
        <div className="space-y-4">
          <div className="flex justify-between items-center">
            <div className="text-slate-400">Promo codes are validated in Firestore Rules on checkout.</div>
            {canOps && (
              <button
                type="button"
                onClick={() =>
                  setEditingCoupon({
                    code: 'LAUNCH10',
                    discountType: 'percent',
                    discountValueInput: '10',
                    minOrderBirr: '100',
                    maxUses: '100',
                    usedCount: 0,
                    isEnabled: true,
                    isNew: true,
                  })
                }
                className="px-4 py-2 rounded-xl bg-gradient-to-r from-violet-600 to-pink-500 text-white font-semibold flex items-center gap-1.5"
              >
                <Tag className="w-3.5 h-3.5" />
                <span>+ New Coupon</span>
              </button>
            )}
          </div>

          {editingCoupon && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const val =
                  editingCoupon.discountType === 'percent'
                    ? Math.min(90, Math.max(1, Math.round(Number(editingCoupon.discountValueInput) || 10)))
                    : Math.max(100, Math.round((Number(editingCoupon.discountValueInput) || 50) * 100));
                runAction(
                  () =>
                    adminSaveCoupon({
                      coupon: {
                        id: editingCoupon.code.trim().toUpperCase(),
                        code: editingCoupon.code.trim().toUpperCase(),
                        discountType: editingCoupon.discountType,
                        discountValue: val,
                        minOrderCents: Math.max(0, Math.round((Number(editingCoupon.minOrderBirr) || 0) * 100)),
                        maxUses: Math.max(1, Math.round(Number(editingCoupon.maxUses) || 50)),
                        usedCount: editingCoupon.usedCount,
                        isEnabled: editingCoupon.isEnabled,
                      },
                      isNew: editingCoupon.isNew,
                      adminUid,
                      adminRole,
                    }),
                  `Coupon ${editingCoupon.code.toUpperCase()} saved`,
                ).then(() => setEditingCoupon(null));
              }}
              className="bg-[#11111B] border border-purple-500/40 rounded-2xl p-4 grid grid-cols-1 sm:grid-cols-3 gap-3"
            >
              <input
                required
                disabled={!editingCoupon.isNew}
                placeholder="Code (e.g. LAUNCH10)"
                value={editingCoupon.code}
                onChange={(e) => setEditingCoupon({ ...editingCoupon, code: e.target.value.toUpperCase() })}
                className="min-h-[40px] px-3 rounded-xl bg-[#09090F] border border-white/10 text-white font-mono-num uppercase"
              />
              <select
                value={editingCoupon.discountType}
                onChange={(e) => setEditingCoupon({ ...editingCoupon, discountType: e.target.value as 'percent' | 'fixed' })}
                className="min-h-[40px] px-3 rounded-xl bg-[#09090F] border border-white/10 text-white"
              >
                <option value="percent">Percent Off (%)</option>
                <option value="fixed">Fixed Amount Off (ETB)</option>
              </select>
              <input
                type="number"
                required
                placeholder={editingCoupon.discountType === 'percent' ? '% Value (1-90)' : 'ETB Off'}
                value={editingCoupon.discountValueInput}
                onChange={(e) => setEditingCoupon({ ...editingCoupon, discountValueInput: e.target.value })}
                className="min-h-[40px] px-3 rounded-xl bg-[#09090F] border border-white/10 text-white"
              />
              <input
                type="number"
                required
                placeholder="Min Order (ETB)"
                value={editingCoupon.minOrderBirr}
                onChange={(e) => setEditingCoupon({ ...editingCoupon, minOrderBirr: e.target.value })}
                className="min-h-[40px] px-3 rounded-xl bg-[#09090F] border border-white/10 text-white"
              />
              <input
                type="number"
                required
                placeholder="Max Uses"
                value={editingCoupon.maxUses}
                onChange={(e) => setEditingCoupon({ ...editingCoupon, maxUses: e.target.value })}
                className="min-h-[40px] px-3 rounded-xl bg-[#09090F] border border-white/10 text-white"
              />
              <div className="flex items-center justify-between gap-2">
                <label className="flex items-center gap-2 text-slate-300">
                  <input
                    type="checkbox"
                    checked={editingCoupon.isEnabled}
                    onChange={(e) => setEditingCoupon({ ...editingCoupon, isEnabled: e.target.checked })}
                  />
                  <span>Active</span>
                </label>
                <div className="flex gap-2">
                  <button type="button" onClick={() => setEditingCoupon(null)} className="px-3 py-2 rounded-xl border border-white/10 text-slate-300">
                    Cancel
                  </button>
                  <button type="submit" className="px-4 py-2 rounded-xl bg-gradient-to-r from-violet-600 to-pink-500 text-white font-semibold">
                    Save
                  </button>
                </div>
              </div>
            </form>
          )}

          <div className="bg-[#11111B] border border-white/10 rounded-2xl divide-y divide-white/10">
            {coupons.length === 0 ? (
              <p className="p-5 text-slate-400">No promo coupons created yet.</p>
            ) : (
              coupons.map((c) => (
                <div key={c.id} className="p-4 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="text-white font-semibold font-mono-num">
                      {c.code} · {c.discountType === 'percent' ? `${c.discountValue}% OFF` : `${formatEtb(c.discountValue)} OFF`}
                    </div>
                    <div className="text-slate-400">
                      Used {c.usedCount}/{c.maxUses} · Min {formatEtb(c.minOrderCents)} · {c.isEnabled ? 'Active' : 'Paused'} · Created{' '}
                      {formatDateTime(c.createdAt)}
                    </div>
                  </div>
                  {canOps && (
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setEditingCoupon({
                            code: c.code,
                            discountType: c.discountType,
                            discountValueInput:
                              c.discountType === 'percent' ? String(c.discountValue) : String(c.discountValue / 100),
                            minOrderBirr: String(c.minOrderCents / 100),
                            maxUses: String(c.maxUses),
                            usedCount: c.usedCount,
                            isEnabled: c.isEnabled,
                            isNew: false,
                          })
                        }
                        className="px-3 py-1.5 rounded-lg bg-white/5 border border-white/10 text-white"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          runAction(
                            () =>
                              adminDeleteCatalogDoc({
                                collectionName: 'coupons',
                                docId: c.id,
                                adminUid,
                                adminRole,
                                reason: `Deleted coupon ${c.code}`,
                              }),
                            `Deleted coupon ${c.code}`,
                          )
                        }
                        className="p-1.5 rounded-lg bg-red-500/15 text-red-300"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
};
