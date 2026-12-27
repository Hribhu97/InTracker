import { auth } from './firebase';
import type { FollowupTone, IntegrationStatus, SubscriptionPlan } from '../types';

async function authedFetch<T>(url: string, options: RequestInit = {}): Promise<T> {
  const user = auth.currentUser;
  const token = user ? await user.getIdToken() : '';
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string> | undefined),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  const res = await fetch(url, { ...options, headers });
  const json = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) {
    throw new Error(json.error || `Request failed (${res.status}).`);
  }
  return json;
}

export function fetchIntegrationStatus(): Promise<IntegrationStatus> {
  return authedFetch<IntegrationStatus>('/api/integrations/status', { method: 'GET' });
}

export function checkPlanLimitApi(params: {
  plan: SubscriptionPlan;
  activeQuotationCount: number;
}): Promise<{ allowed: boolean; limit: number; reason: string | null }> {
  return authedFetch('/api/quotations/check-plan-limit', {
    method: 'POST',
    body: JSON.stringify(params),
  });
}

export function validatePdfApi(params: {
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  headerBase64: string;
}): Promise<{ valid: boolean; sanitizedFileName: string; sizeBytes: number }> {
  return authedFetch('/api/quotations/validate-pdf', {
    method: 'POST',
    body: JSON.stringify(params),
  });
}

export function generateFollowupApi(params: {
  customerName: string;
  businessName: string;
  businessCategory?: string;
  serviceDescription: string;
  amount: number;
  currency?: 'USD' | 'CAD';
  stageLabel: string;
  dayOffset?: number;
  tone: FollowupTone;
  previousCommunication?: string;
}): Promise<{ subject: string; body: string }> {
  return authedFetch('/api/ai/generate-followup', {
    method: 'POST',
    body: JSON.stringify(params),
  });
}

export function sendFollowupEmailApi(params: {
  to: string;
  replyTo?: string;
  subject: string;
  body: string;
  idempotencyKey: string;
}): Promise<{
  configured: boolean;
  delivered: boolean;
  duplicate?: boolean;
  providerMessageId?: string;
  reason?: string;
}> {
  return authedFetch('/api/email/send-followup', {
    method: 'POST',
    body: JSON.stringify(params),
  });
}

export interface SchedulerCandidate {
  messageId: string;
  quotationId: string;
  to: string;
  subject: string;
  body: string;
  scheduledFor: string;
  idempotencyKey: string;
  quotationStatus: string;
  automationStatus: 'active' | 'paused' | 'stopped';
  approvedByOwner: boolean;
}

export interface SchedulerOutcome {
  messageId: string;
  quotationId: string;
  action:
    | 'sent'
    | 'skipped_paused'
    | 'skipped_replied'
    | 'skipped_terminal'
    | 'skipped_unapproved'
    | 'skipped_duplicate'
    | 'skipped_not_due'
    | 'skipped_disabled'
    | 'needs_email_config'
    | 'failed';
  reason: string;
}

export function runSchedulerApi(params: {
  timezone: string;
  businessAutomationEnabled: boolean;
  sequenceActive: boolean;
  autoSendEnabled: boolean;
  stopOnReply: boolean;
  replyTo?: string;
  candidates: SchedulerCandidate[];
}): Promise<{ today: string; timezone: string; emailConfigured: boolean; outcomes: SchedulerOutcome[] }> {
  return authedFetch('/api/scheduler/run', {
    method: 'POST',
    body: JSON.stringify(params),
  });
}

export function startCheckoutApi(params: {
  plan: 'pro' | 'team';
  businessId: string;
}): Promise<{
  configured: boolean;
  mode: 'stripe_test' | 'dev_fallback';
  checkoutUrl?: string;
  message?: string;
  limit?: number;
}> {
  return authedFetch('/api/billing/checkout', {
    method: 'POST',
    body: JSON.stringify(params),
  });
}
