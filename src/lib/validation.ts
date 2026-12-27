import type { FollowupTone, QuotationStatus, SequenceStep } from '../types';

export const ID_PATTERN = /^[a-zA-Z0-9_-]+$/;
export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const BUSINESS_CATEGORIES = [
  'Plumbing',
  'HVAC',
  'Roofing',
  'Electrical',
  'Home Renovation',
  'General Contracting',
  'Other',
] as const;

export const US_TIMEZONES = [
  'America/New_York',
  'America/Chicago',
  'America/Denver',
  'America/Los_Angeles',
  'America/Phoenix',
  'America/Anchorage',
  'Pacific/Honolulu',
] as const;

export const QUOTATION_STATUSES: QuotationStatus[] = [
  'Draft',
  'Sent',
  'Follow-up due',
  'Customer replied',
  'Negotiating',
  'Won',
  'Lost',
  'Expired',
];

export const ACTIVE_QUOTATION_STATUSES: QuotationStatus[] = [
  'Draft',
  'Sent',
  'Follow-up due',
  'Customer replied',
  'Negotiating',
];

export const TERMINAL_QUOTATION_STATUSES: QuotationStatus[] = ['Won', 'Lost', 'Expired'];

export const PLAN_LIMITS: Record<'free' | 'pro' | 'team', number> = {
  free: 5,
  pro: 250,
  team: 1000,
};

export function createId(prefix: string): string {
  const randomPart =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 14)
      : Math.random().toString(36).slice(2, 12) + Date.now().toString(36).slice(-4);
  return `${prefix}_${randomPart}`.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
}

export function clampStr(value: string | undefined, max: number): string {
  if (!value) return '';
  return value.trim().slice(0, max);
}

export function formatCurrency(amount: number, currency: 'USD' | 'CAD' = 'USD'): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency,
    maximumFractionDigits: amount % 1 === 0 ? 0 : 2,
  }).format(Number.isFinite(amount) ? amount : 0);
}

export function addDaysToIsoDate(isoDate: string, days: number): string {
  const base = isoDate ? new Date(`${isoDate.slice(0, 10)}T12:00:00Z`) : new Date();
  if (Number.isNaN(base.getTime())) {
    const fallback = new Date();
    fallback.setUTCDate(fallback.getUTCDate() + days);
    return fallback.toISOString().slice(0, 10);
  }
  base.setUTCDate(base.getUTCDate() + days);
  return base.toISOString().slice(0, 10);
}

export function todayInTimezone(timezone: string): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: timezone || 'America/New_York',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

export function defaultSequenceSteps(businessName: string, tone: FollowupTone = 'friendly'): SequenceStep[] {
  const signOff = businessName ? businessName : 'Our Team';
  return [
    {
      stepNumber: 1,
      label: 'Day 2: Friendly check-in',
      dayOffset: 2,
      enabled: true,
      tone,
      subjectTemplate: 'Checking in on your {{jobTitle}} estimate',
      bodyTemplate: `Hi {{customerName}},\n\nJust checking in to see if you had a chance to review the {{jobTitle}} estimate we sent over ({{amount}}). Happy to answer any questions or clarify anything before you decide.\n\nBest,\n${signOff}`,
      approvedByOwner: false,
    },
    {
      stepNumber: 2,
      label: 'Day 5: Value-focused follow-up',
      dayOffset: 5,
      enabled: true,
      tone: 'professional',
      subjectTemplate: 'Any questions about your {{jobTitle}} quote?',
      bodyTemplate: `Hi {{customerName}},\n\nWanted to follow up on the {{jobTitle}} quotation for {{amount}}. If you'd like us to walk through the scope of work or adjust anything in the estimate, just reply here and we'll be glad to help.\n\nThanks,\n${signOff}`,
      approvedByOwner: false,
    },
    {
      stepNumber: 3,
      label: 'Day 10: Final follow-up',
      dayOffset: 10,
      enabled: true,
      tone: 'friendly',
      subjectTemplate: 'Should we keep your {{jobTitle}} estimate open?',
      bodyTemplate: `Hi {{customerName}},\n\nI'm following up one last time on your {{jobTitle}} estimate ({{amount}}). Totally understand if your timing has changed—just let us know if you'd like to move forward or revisit it later.\n\nAll the best,\n${signOff}`,
      approvedByOwner: false,
    },
  ];
}

export function renderTemplate(
  template: string,
  vars: { customerName: string; jobTitle: string; amount: string; businessName: string },
): string {
  return template
    .replaceAll('{{customerName}}', vars.customerName.split(' ')[0] || vars.customerName)
    .replaceAll('{{jobTitle}}', vars.jobTitle)
    .replaceAll('{{amount}}', vars.amount)
    .replaceAll('{{businessName}}', vars.businessName);
}

export function formatShortDate(iso?: string): string {
  if (!iso) return '—';
  const dateOnly = iso.length === 10 ? `${iso}T12:00:00Z` : iso;
  const parsed = new Date(dateOnly);
  if (Number.isNaN(parsed.getTime())) return iso;
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(parsed);
}
