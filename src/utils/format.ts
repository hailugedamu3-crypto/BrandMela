import type { Timestamp } from 'firebase/firestore';
import type { OrderStatus } from '../types/boostora.ts';

export function formatEtb(cents: number): string {
  const safe = Number.isFinite(cents) ? Math.trunc(cents) : 0;
  const birr = safe / 100;
  return `ETB ${birr.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function formatDateTime(ts: Timestamp | Date | string | undefined): string {
  if (!ts) return '—';
  let date: Date;
  if (typeof ts === 'string') {
    date = new Date(ts);
  } else if (ts instanceof Date) {
    date = ts;
  } else if (typeof (ts as Timestamp).toDate === 'function') {
    date = (ts as Timestamp).toDate();
  } else {
    return '—';
  }
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString('en-GB', {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const ETHIOPIAN_PHONE_REGEX = /^(\+251|0)[79][0-9]{8}$/;

export function isValidEthiopianPhone(phone: string): boolean {
  return ETHIOPIAN_PHONE_REGEX.test(phone.trim());
}

export function normalizeEthiopianPhone(phone: string): string {
  const cleaned = phone.trim().replace(/[\s-]/g, '');
  if (/^0[79][0-9]{8}$/.test(cleaned)) {
    return `+251${cleaned.slice(1)}`;
  }
  return cleaned;
}

export function normalizeDepositRef(ref: string): string {
  return ref
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '');
}

export function sanitizeExternalUrl(url: string): string | null {
  const trimmed = url.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export function makeId(prefix: string): string {
  const rand = crypto.randomUUID().replace(/-/g, '').slice(0, 14);
  return `${prefix}_${rand}`;
}

export function makeReferralCode(name: string): string {
  const stem = name
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 4)
    .padEnd(4, 'B');
  const suffix = crypto.randomUUID().replace(/-/g, '').slice(0, 4).toUpperCase();
  return `${stem}${suffix}`;
}

export const ALLOWED_ORDER_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  requested: ['accepted', 'rejected', 'cancelled', 'refunded'],
  accepted: ['in_progress', 'rejected', 'cancelled', 'refunded'],
  in_progress: ['completed', 'refunded'],
  completed: ['refunded'],
  rejected: [],
  cancelled: [],
  refunded: [],
};

export async function downloadSafeCsv(
  idToken: string,
  filename: string,
  headers: string[],
  rows: (string | number | boolean | null)[][],
): Promise<void> {
  const res = await fetch('/api/export/csv', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({ filename, headers, rows }),
  });
  if (!res.ok) {
    throw new Error('Failed to export CSV');
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${filename}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
