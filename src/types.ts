import type { Timestamp } from 'firebase/firestore';

export type BusinessCategory =
  | 'Plumbing'
  | 'HVAC'
  | 'Roofing'
  | 'Electrical'
  | 'Home Renovation'
  | 'General Contracting'
  | 'Other';

export type FollowupTone = 'friendly' | 'professional' | 'persuasive';

export type QuotationStatus =
  | 'Draft'
  | 'Sent'
  | 'Follow-up due'
  | 'Customer replied'
  | 'Negotiating'
  | 'Won'
  | 'Lost'
  | 'Expired';

export type AutomationStatus = 'active' | 'paused' | 'stopped';

export type WonAttribution = 'none' | 'direct' | 'followup_assisted' | 'influenced';

export type SubscriptionPlan = 'free' | 'pro' | 'team';

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  photoURL?: string;
  businessId?: string;
  role: 'owner' | 'member';
  onboardingComplete: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Business {
  businessId: string;
  ownerId: string;
  name: string;
  category: BusinessCategory;
  email: string;
  phone?: string;
  address?: string;
  logoUrl?: string;
  currency: 'USD' | 'CAD';
  timezone: string;
  defaultTone: FollowupTone;
  automationEnabled: boolean;
  consentApprovedAt?: string;
  demoDataLoaded: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface BusinessMember {
  memberId: string;
  businessId: string;
  ownerId: string;
  email: string;
  name: string;
  role: 'owner' | 'estimator' | 'dispatcher';
  status: 'active' | 'invited';
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Customer {
  customerId: string;
  businessId: string;
  ownerId: string;
  name: string;
  email: string;
  phone?: string;
  address?: string;
  notes?: string;
  status: 'lead' | 'active' | 'won' | 'inactive';
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Quotation {
  quotationId: string;
  businessId: string;
  ownerId: string;
  customerId: string;
  customerName: string;
  customerEmail: string;
  customerPhone?: string;
  jobTitle: string;
  description?: string;
  amount: number;
  quoteDate: string;
  expirationDate?: string;
  status: QuotationStatus;
  automationStatus: AutomationStatus;
  followupsSentCount: number;
  nextFollowupDate?: string;
  lastFollowupAt?: string;
  lastReplyAt?: string;
  wonAttribution: WonAttribution;
  pdfFileName?: string;
  pdfSizeBytes?: number;
  pdfStoragePath?: string;
  internalNotes?: string;
  isDemo: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface SequenceStep {
  stepNumber: number;
  label: string;
  dayOffset: number;
  enabled: boolean;
  tone: FollowupTone;
  subjectTemplate: string;
  bodyTemplate: string;
  approvedByOwner: boolean;
}

export interface FollowupSequence {
  sequenceId: string;
  businessId: string;
  ownerId: string;
  name: string;
  active: boolean;
  autoSendEnabled: boolean;
  stopOnReply: boolean;
  stopOnOutcome: boolean;
  steps: SequenceStep[];
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface FollowupMessage {
  messageId: string;
  businessId: string;
  ownerId: string;
  quotationId: string;
  customerName: string;
  customerEmail: string;
  jobTitle: string;
  stepNumber: number;
  dayOffset: number;
  tone: FollowupTone;
  subject: string;
  body: string;
  channel: 'email' | 'manual_log';
  deliveryStatus: 'scheduled' | 'draft' | 'sent' | 'logged_manual' | 'paused' | 'skipped' | 'failed';
  scheduledFor: string;
  sentAt?: string;
  idempotencyKey: string;
  errorMessage?: string;
  approvedByOwner: boolean;
  aiGenerated: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface ConversationMessage {
  conversationId: string;
  businessId: string;
  ownerId: string;
  quotationId: string;
  customerId: string;
  customerName: string;
  direction: 'inbound' | 'outbound';
  source: 'manual_entry' | 'email_resend' | 'followup_sequence';
  subject?: string;
  body: string;
  read: boolean;
  createdAt?: Timestamp;
}

export interface NotificationItem {
  notificationId: string;
  businessId: string;
  ownerId: string;
  type: 'reply' | 'followup_due' | 'delivery_failed' | 'plan_limit' | 'won';
  title: string;
  message: string;
  quotationId?: string;
  read: boolean;
  createdAt?: Timestamp;
}

export interface Subscription {
  businessId: string;
  ownerId: string;
  plan: SubscriptionPlan;
  status: 'active' | 'trialing' | 'past_due' | 'canceled';
  billingMode: 'stripe_test' | 'dev_fallback';
  activeQuotationLimit: number;
  stripeCustomerId?: string;
  stripeSubscriptionId?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface ActivityLog {
  logId: string;
  businessId: string;
  ownerId: string;
  actorEmail?: string;
  action: string;
  entityType: 'quotation' | 'customer' | 'sequence' | 'message' | 'conversation' | 'business' | 'subscription' | 'member';
  entityId?: string;
  summary: string;
  createdAt?: Timestamp;
}

export interface IntegrationStatus {
  gemini: boolean;
  resend: boolean;
  stripe: boolean;
  cron: boolean;
}

export type DashboardSection =
  | 'overview'
  | 'quotations'
  | 'automation'
  | 'inbox'
  | 'customers'
  | 'analytics'
  | 'settings';
