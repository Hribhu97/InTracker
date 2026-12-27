import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { ref, uploadBytes } from 'firebase/storage';
import { db, handleFirestoreError, OperationType, storage } from './firebase';
import {
  addDaysToIsoDate,
  clampStr,
  createId,
  defaultSequenceSteps,
  PLAN_LIMITS,
  renderTemplate,
  todayInTimezone,
  formatCurrency,
} from './validation';
import type {
  ActivityLog,
  Business,
  BusinessCategory,
  BusinessMember,
  ConversationMessage,
  Customer,
  FollowupMessage,
  FollowupSequence,
  FollowupTone,
  NotificationItem,
  Quotation,
  QuotationStatus,
  SequenceStep,
  Subscription,
  SubscriptionPlan,
  UserProfile,
  WonAttribution,
} from '../types';

export async function getUserProfile(uid: string): Promise<UserProfile | null> {
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    return snap.exists() ? (snap.data() as UserProfile) : null;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `users/${uid}`);
  }
}

export async function ensureUserProfile(params: {
  uid: string;
  email: string;
  displayName: string;
  photoURL?: string;
}): Promise<UserProfile> {
  const existing = await getUserProfile(params.uid);
  if (existing) return existing;

  const profileData = {
    uid: params.uid,
    email: clampStr(params.email, 254),
    displayName: clampStr(params.displayName || params.email.split('@')[0] || 'Owner', 120),
    photoURL: clampStr(params.photoURL, 500),
    businessId: '',
    role: 'owner' as const,
    onboardingComplete: false,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'users', params.uid), profileData);
    return { ...profileData, createdAt: undefined, updatedAt: undefined };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `users/${params.uid}`);
  }
}

export async function completeOnboarding(params: {
  uid: string;
  userEmail: string;
  businessName: string;
  category: BusinessCategory;
  businessEmail: string;
  timezone: string;
  intervals: [number, number, number];
  defaultTone: FollowupTone;
  firstQuote?: {
    customerName: string;
    customerEmail: string;
    customerPhone?: string;
    jobTitle: string;
    amount: number;
    description?: string;
    quoteDate: string;
    expirationDate?: string;
  };
  activateAutomation: boolean;
  approveDefaultTemplates: boolean;
}): Promise<{ businessId: string; sequenceId: string; quotationId?: string }> {
  const businessId = createId('biz');
  const sequenceId = createId('seq');
  const nowIso = new Date().toISOString();

  const businessPayload = {
    businessId,
    ownerId: params.uid,
    name: clampStr(params.businessName, 140),
    category: params.category,
    email: clampStr(params.businessEmail, 254),
    phone: '',
    address: '',
    logoUrl: '',
    currency: 'USD' as const,
    timezone: clampStr(params.timezone, 64) || 'America/New_York',
    defaultTone: params.defaultTone,
    automationEnabled: params.activateAutomation,
    consentApprovedAt: params.activateAutomation ? nowIso : '',
    demoDataLoaded: false,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  const baseSteps = defaultSequenceSteps(params.businessName, params.defaultTone).map((step, i) => ({
    ...step,
    dayOffset: params.intervals[i] ?? step.dayOffset,
    label: `Day ${params.intervals[i] ?? step.dayOffset}: ${
      i === 0 ? 'Friendly check-in' : i === 1 ? 'Value-focused follow-up' : 'Final follow-up'
    }`,
    approvedByOwner: params.approveDefaultTemplates,
  }));

  try {
    // Create business first so ownsBusiness() rule checks pass for related records
    await setDoc(doc(db, 'businesses', businessId), businessPayload);

    const batch = writeBatch(db);

    batch.update(doc(db, 'users', params.uid), {
      businessId,
      onboardingComplete: true,
      updatedAt: serverTimestamp(),
    });

    batch.set(doc(db, 'subscriptions', businessId), {
      businessId,
      ownerId: params.uid,
      plan: 'free',
      status: 'active',
      billingMode: 'dev_fallback',
      activeQuotationLimit: PLAN_LIMITS.free,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.set(doc(db, 'followup_sequences', sequenceId), {
      sequenceId,
      businessId,
      ownerId: params.uid,
      name: 'Standard Estimate Follow-up',
      active: true,
      autoSendEnabled: params.activateAutomation,
      stopOnReply: true,
      stopOnOutcome: true,
      steps: baseSteps,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    const ownerMemberId = createId('mem');
    batch.set(doc(db, 'businesses', businessId, 'members', ownerMemberId), {
      memberId: ownerMemberId,
      businessId,
      ownerId: params.uid,
      email: clampStr(params.userEmail, 254),
      name: clampStr(params.businessName + ' Owner', 120),
      role: 'owner',
      status: 'active',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    let quotationId: string | undefined;
    if (params.firstQuote && params.firstQuote.customerName && params.firstQuote.jobTitle) {
      const customerId = createId('cust');
      quotationId = createId('qt');
      const firstDueDate = addDaysToIsoDate(params.firstQuote.quoteDate, baseSteps[0].dayOffset);

      batch.set(doc(db, 'customers', customerId), {
        customerId,
        businessId,
        ownerId: params.uid,
        name: clampStr(params.firstQuote.customerName, 120),
        email: clampStr(params.firstQuote.customerEmail, 254),
        phone: clampStr(params.firstQuote.customerPhone, 40),
        address: '',
        notes: '',
        status: 'active',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      batch.set(doc(db, 'quotations', quotationId), {
        quotationId,
        businessId,
        ownerId: params.uid,
        customerId,
        customerName: clampStr(params.firstQuote.customerName, 120),
        customerEmail: clampStr(params.firstQuote.customerEmail, 254),
        customerPhone: clampStr(params.firstQuote.customerPhone, 40),
        jobTitle: clampStr(params.firstQuote.jobTitle, 160),
        description: clampStr(params.firstQuote.description, 2000),
        amount: Math.max(0, Number(params.firstQuote.amount) || 0),
        quoteDate: params.firstQuote.quoteDate,
        expirationDate: clampStr(params.firstQuote.expirationDate, 32),
        status: 'Sent',
        automationStatus: params.activateAutomation ? 'active' : 'paused',
        followupsSentCount: 0,
        nextFollowupDate: firstDueDate,
        wonAttribution: 'none',
        internalNotes: '',
        isDemo: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      // Schedule step 1 message for the first quotation
      const firstStep = baseSteps[0];
      const msgId = createId('msg');
      const vars = {
        customerName: params.firstQuote.customerName,
        jobTitle: params.firstQuote.jobTitle,
        amount: formatCurrency(params.firstQuote.amount, 'USD'),
        businessName: params.businessName,
      };
      batch.set(doc(db, 'followup_messages', msgId), {
        messageId: msgId,
        businessId,
        ownerId: params.uid,
        quotationId,
        customerName: clampStr(params.firstQuote.customerName, 120),
        customerEmail: clampStr(params.firstQuote.customerEmail, 254),
        jobTitle: clampStr(params.firstQuote.jobTitle, 160),
        stepNumber: firstStep.stepNumber,
        dayOffset: firstStep.dayOffset,
        tone: firstStep.tone,
        subject: clampStr(renderTemplate(firstStep.subjectTemplate, vars), 200),
        body: clampStr(renderTemplate(firstStep.bodyTemplate, vars), 4000),
        channel: 'email',
        deliveryStatus: 'scheduled',
        scheduledFor: firstDueDate,
        idempotencyKey: `${quotationId}_step_${firstStep.stepNumber}`,
        approvedByOwner: firstStep.approvedByOwner,
        aiGenerated: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    const logId = createId('log');
    batch.set(doc(db, 'activity_logs', logId), {
      logId,
      businessId,
      ownerId: params.uid,
      actorEmail: clampStr(params.userEmail, 254),
      action: 'business_created',
      entityType: 'business',
      entityId: businessId,
      summary: `Created workspace for ${clampStr(params.businessName, 120)}.`,
      createdAt: serverTimestamp(),
    });

    await batch.commit();
    return { businessId, sequenceId, quotationId };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `businesses/${businessId}`);
  }
}

export async function loadWorkspaceData(uid: string, businessId: string) {
  try {
    const [
      bizSnap,
      subSnap,
      custSnap,
      quoteSnap,
      seqSnap,
      msgSnap,
      convSnap,
      notifSnap,
      logSnap,
      memberSnap,
    ] = await Promise.all([
      getDoc(doc(db, 'businesses', businessId)),
      getDoc(doc(db, 'subscriptions', businessId)),
      getDocs(query(collection(db, 'customers'), where('ownerId', '==', uid), limit(100))),
      getDocs(query(collection(db, 'quotations'), where('ownerId', '==', uid), limit(100))),
      getDocs(query(collection(db, 'followup_sequences'), where('ownerId', '==', uid), limit(10))),
      getDocs(query(collection(db, 'followup_messages'), where('ownerId', '==', uid), limit(150))),
      getDocs(query(collection(db, 'conversations'), where('ownerId', '==', uid), limit(150))),
      getDocs(query(collection(db, 'notifications'), where('ownerId', '==', uid), limit(50))),
      getDocs(query(collection(db, 'activity_logs'), where('ownerId', '==', uid), limit(60))),
      getDocs(
        query(collection(db, 'businesses', businessId, 'members'), where('ownerId', '==', uid), limit(25)),
      ),
    ]);

    const business = bizSnap.exists() ? (bizSnap.data() as Business) : null;
    const subscription = subSnap.exists() ? (subSnap.data() as Subscription) : null;

    const toMs = (t: unknown) => {
      if (t && typeof t === 'object' && 'toMillis' in t && typeof (t as { toMillis: () => number }).toMillis === 'function') {
        return (t as { toMillis: () => number }).toMillis();
      }
      return 0;
    };

    const customers = custSnap.docs
      .map((d) => d.data() as Customer)
      .filter((c) => c.businessId === businessId)
      .sort((a, b) => a.name.localeCompare(b.name));

    const quotations = quoteSnap.docs
      .map((d) => d.data() as Quotation)
      .filter((q) => q.businessId === businessId)
      .sort((a, b) => (b.quoteDate || '').localeCompare(a.quoteDate || '') || toMs(b.createdAt) - toMs(a.createdAt));

    const sequences = seqSnap.docs
      .map((d) => d.data() as FollowupSequence)
      .filter((s) => s.businessId === businessId);

    const messages = msgSnap.docs
      .map((d) => d.data() as FollowupMessage)
      .filter((m) => m.businessId === businessId)
      .sort((a, b) => (a.scheduledFor || '').localeCompare(b.scheduledFor || '') || a.stepNumber - b.stepNumber);

    const conversations = convSnap.docs
      .map((d) => d.data() as ConversationMessage)
      .filter((c) => c.businessId === businessId)
      .sort((a, b) => toMs(a.createdAt) - toMs(b.createdAt));

    const notifications = notifSnap.docs
      .map((d) => d.data() as NotificationItem)
      .filter((n) => n.businessId === businessId)
      .sort((a, b) => toMs(b.createdAt) - toMs(a.createdAt));

    const activityLogs = logSnap.docs
      .map((d) => d.data() as ActivityLog)
      .filter((l) => l.businessId === businessId)
      .sort((a, b) => toMs(b.createdAt) - toMs(a.createdAt));

    const members = memberSnap.docs.map((d) => d.data() as BusinessMember);

    return {
      business,
      subscription,
      customers,
      quotations,
      sequence: sequences[0] || null,
      messages,
      conversations,
      notifications,
      activityLogs,
      members,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `workspace/${businessId}`);
  }
}

export async function logActivity(params: {
  uid: string;
  businessId: string;
  actorEmail?: string;
  action: string;
  entityType: ActivityLog['entityType'];
  entityId?: string;
  summary: string;
}) {
  const logId = createId('log');
  try {
    await setDoc(doc(db, 'activity_logs', logId), {
      logId,
      businessId: params.businessId,
      ownerId: params.uid,
      actorEmail: clampStr(params.actorEmail, 254),
      action: clampStr(params.action, 100),
      entityType: params.entityType,
      entityId: clampStr(params.entityId, 128),
      summary: clampStr(params.summary, 300),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    console.warn('Activity log failed:', err);
  }
}

export async function uploadQuotationPdf(params: {
  businessId: string;
  quotationId: string;
  file: File;
  sanitizedFileName: string;
}): Promise<string> {
  const storagePath = `businesses/${params.businessId}/quotations/${params.quotationId}/${params.sanitizedFileName}`;
  const fileRef = ref(storage, storagePath);
  await uploadBytes(fileRef, params.file, { contentType: 'application/pdf' });
  return storagePath;
}

export async function saveCustomer(params: {
  uid: string;
  businessId: string;
  existingId?: string;
  name: string;
  email: string;
  phone?: string;
  address?: string;
  notes?: string;
  status: Customer['status'];
}): Promise<string> {
  const customerId = params.existingId || createId('cust');
  try {
    if (params.existingId) {
      await updateDoc(doc(db, 'customers', customerId), {
        name: clampStr(params.name, 120),
        email: clampStr(params.email, 254),
        phone: clampStr(params.phone, 40),
        address: clampStr(params.address, 240),
        notes: clampStr(params.notes, 1500),
        status: params.status,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(doc(db, 'customers', customerId), {
        customerId,
        businessId: params.businessId,
        ownerId: params.uid,
        name: clampStr(params.name, 120),
        email: clampStr(params.email, 254),
        phone: clampStr(params.phone, 40),
        address: clampStr(params.address, 240),
        notes: clampStr(params.notes, 1500),
        status: params.status,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return customerId;
  } catch (err) {
    handleFirestoreError(err, params.existingId ? OperationType.UPDATE : OperationType.CREATE, `customers/${customerId}`);
  }
}

export async function createQuotationWithSchedule(params: {
  uid: string;
  actorEmail?: string;
  business: Business;
  sequence: FollowupSequence | null;
  customerId?: string;
  customerName: string;
  customerEmail: string;
  customerPhone?: string;
  jobTitle: string;
  description?: string;
  amount: number;
  quoteDate: string;
  expirationDate?: string;
  status: QuotationStatus;
  pdfFileName?: string;
  pdfSizeBytes?: number;
  pdfStoragePath?: string;
  internalNotes?: string;
}): Promise<string> {
  const quotationId = createId('qt');
  let customerId = params.customerId || '';

  try {
    if (!customerId) {
      customerId = await saveCustomer({
        uid: params.uid,
        businessId: params.business.businessId,
        name: params.customerName,
        email: params.customerEmail,
        phone: params.customerPhone,
        status: 'active',
      });
    }

    const enabledSteps = (params.sequence?.steps || []).filter((s) => s.enabled);
    const shouldSchedule = params.status === 'Sent' || params.status === 'Follow-up due';
    const nextDue =
      shouldSchedule && enabledSteps.length > 0
        ? addDaysToIsoDate(params.quoteDate, enabledSteps[0].dayOffset)
        : '';

    const batch = writeBatch(db);
    batch.set(doc(db, 'quotations', quotationId), {
      quotationId,
      businessId: params.business.businessId,
      ownerId: params.uid,
      customerId,
      customerName: clampStr(params.customerName, 120),
      customerEmail: clampStr(params.customerEmail, 254),
      customerPhone: clampStr(params.customerPhone, 40),
      jobTitle: clampStr(params.jobTitle, 160),
      description: clampStr(params.description, 2000),
      amount: Math.max(0, Number(params.amount) || 0),
      quoteDate: params.quoteDate,
      expirationDate: clampStr(params.expirationDate, 32),
      status: params.status,
      automationStatus: params.status === 'Draft' ? 'paused' : 'active',
      followupsSentCount: 0,
      nextFollowupDate: nextDue,
      wonAttribution: 'none',
      pdfFileName: clampStr(params.pdfFileName, 180),
      pdfSizeBytes: params.pdfSizeBytes || 0,
      pdfStoragePath: clampStr(params.pdfStoragePath, 300),
      internalNotes: clampStr(params.internalNotes, 2000),
      isDemo: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    if (shouldSchedule && enabledSteps.length > 0) {
      const vars = {
        customerName: params.customerName,
        jobTitle: params.jobTitle,
        amount: formatCurrency(params.amount, params.business.currency),
        businessName: params.business.name,
      };
      for (const step of enabledSteps) {
        const msgId = createId('msg');
        batch.set(doc(db, 'followup_messages', msgId), {
          messageId: msgId,
          businessId: params.business.businessId,
          ownerId: params.uid,
          quotationId,
          customerName: clampStr(params.customerName, 120),
          customerEmail: clampStr(params.customerEmail, 254),
          jobTitle: clampStr(params.jobTitle, 160),
          stepNumber: step.stepNumber,
          dayOffset: step.dayOffset,
          tone: step.tone,
          subject: clampStr(renderTemplate(step.subjectTemplate, vars), 200),
          body: clampStr(renderTemplate(step.bodyTemplate, vars), 4000),
          channel: 'email',
          deliveryStatus: 'scheduled',
          scheduledFor: addDaysToIsoDate(params.quoteDate, step.dayOffset),
          idempotencyKey: `${quotationId}_step_${step.stepNumber}`,
          approvedByOwner: step.approvedByOwner,
          aiGenerated: false,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    }

    const logId = createId('log');
    batch.set(doc(db, 'activity_logs', logId), {
      logId,
      businessId: params.business.businessId,
      ownerId: params.uid,
      actorEmail: clampStr(params.actorEmail, 254),
      action: 'quotation_created',
      entityType: 'quotation',
      entityId: quotationId,
      summary: `Added quotation "${clampStr(params.jobTitle, 100)}" for ${clampStr(params.customerName, 80)} (${formatCurrency(params.amount, params.business.currency)}).`,
      createdAt: serverTimestamp(),
    });

    await batch.commit();
    return quotationId;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `quotations/${quotationId}`);
  }
}

export async function updateQuotationDetails(
  quotationId: string,
  updates: Partial<{
    customerName: string;
    customerEmail: string;
    customerPhone: string;
    jobTitle: string;
    description: string;
    amount: number;
    quoteDate: string;
    expirationDate: string;
    status: QuotationStatus;
    automationStatus: Quotation['automationStatus'];
    nextFollowupDate: string;
    pdfFileName: string;
    pdfSizeBytes: number;
    pdfStoragePath: string;
    internalNotes: string;
  }>,
) {
  try {
    await updateDoc(doc(db, 'quotations', quotationId), {
      ...updates,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `quotations/${quotationId}`);
  }
}

export async function markQuotationOutcome(params: {
  uid: string;
  businessId: string;
  actorEmail?: string;
  quotation: Quotation;
  outcome: 'Won' | 'Lost' | 'Expired';
  wonAttribution?: WonAttribution;
  pendingMessageIds: string[];
}) {
  const attribution: WonAttribution =
    params.outcome !== 'Won'
      ? 'none'
      : params.wonAttribution ||
        (params.quotation.followupsSentCount > 0 ? 'followup_assisted' : 'direct');

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'quotations', params.quotation.quotationId), {
      status: params.outcome,
      automationStatus: 'stopped',
      wonAttribution: attribution,
      nextFollowupDate: '',
      updatedAt: serverTimestamp(),
    });

    for (const mid of params.pendingMessageIds) {
      batch.update(doc(db, 'followup_messages', mid), {
        deliveryStatus: 'skipped',
        errorMessage: `Sequence stopped: quotation marked ${params.outcome}.`,
        updatedAt: serverTimestamp(),
      });
    }

    if (params.outcome === 'Won') {
      const notifId = createId('notif');
      batch.set(doc(db, 'notifications', notifId), {
        notificationId: notifId,
        businessId: params.businessId,
        ownerId: params.uid,
        type: 'won',
        title: `Quotation won: ${clampStr(params.quotation.customerName, 80)}`,
        message: `${clampStr(params.quotation.jobTitle, 120)} (${formatCurrency(params.quotation.amount)}) marked Won.`,
        quotationId: params.quotation.quotationId,
        read: false,
        createdAt: serverTimestamp(),
      });
    }

    const logId = createId('log');
    batch.set(doc(db, 'activity_logs', logId), {
      logId,
      businessId: params.businessId,
      ownerId: params.uid,
      actorEmail: clampStr(params.actorEmail, 254),
      action: `quotation_${params.outcome.toLowerCase()}`,
      entityType: 'quotation',
      entityId: params.quotation.quotationId,
      summary: `Marked "${clampStr(params.quotation.jobTitle, 100)}" as ${params.outcome}. Automated follow-ups stopped.`,
      createdAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `quotations/${params.quotation.quotationId}`);
  }
}

export async function toggleQuotationAutomation(params: {
  uid: string;
  businessId: string;
  actorEmail?: string;
  quotation: Quotation;
  nextState: 'active' | 'paused';
}) {
  try {
    await updateDoc(doc(db, 'quotations', params.quotation.quotationId), {
      automationStatus: params.nextState,
      updatedAt: serverTimestamp(),
    });
    await logActivity({
      uid: params.uid,
      businessId: params.businessId,
      actorEmail: params.actorEmail,
      action: `automation_${params.nextState}`,
      entityType: 'quotation',
      entityId: params.quotation.quotationId,
      summary: `${params.nextState === 'paused' ? 'Paused' : 'Resumed'} follow-ups for ${params.quotation.customerName}.`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `quotations/${params.quotation.quotationId}`);
  }
}

export async function deleteQuotationAndRelated(params: {
  quotationId: string;
  messageIds: string[];
}) {
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'quotations', params.quotationId));
    for (const mid of params.messageIds) {
      batch.delete(doc(db, 'followup_messages', mid));
    }
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `quotations/${params.quotationId}`);
  }
}

export async function saveSequence(params: {
  sequenceId: string;
  name: string;
  active: boolean;
  autoSendEnabled: boolean;
  stopOnReply: boolean;
  stopOnOutcome: boolean;
  steps: SequenceStep[];
}) {
  try {
    await updateDoc(doc(db, 'followup_sequences', params.sequenceId), {
      name: clampStr(params.name, 120),
      active: params.active,
      autoSendEnabled: params.autoSendEnabled,
      stopOnReply: params.stopOnReply,
      stopOnOutcome: params.stopOnOutcome,
      steps: params.steps,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `followup_sequences/${params.sequenceId}`);
  }
}

export async function recordFollowupDispatch(params: {
  uid: string;
  businessId: string;
  actorEmail?: string;
  quotation: Quotation;
  messageId?: string;
  stepNumber: number;
  dayOffset: number;
  tone: FollowupTone;
  subject: string;
  body: string;
  channel: 'email' | 'manual_log';
  deliveryStatus: 'sent' | 'logged_manual' | 'failed';
  errorMessage?: string;
  aiGenerated: boolean;
  nextFollowupDate?: string;
}) {
  const msgId = params.messageId || createId('msg');
  const nowIso = new Date().toISOString();

  try {
    const batch = writeBatch(db);

    if (params.messageId) {
      batch.update(doc(db, 'followup_messages', msgId), {
        deliveryStatus: params.deliveryStatus,
        channel: params.channel,
        sentAt: params.deliveryStatus === 'failed' ? '' : nowIso,
        errorMessage: clampStr(params.errorMessage, 400),
        approvedByOwner: true,
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.set(doc(db, 'followup_messages', msgId), {
        messageId: msgId,
        businessId: params.businessId,
        ownerId: params.uid,
        quotationId: params.quotation.quotationId,
        customerName: clampStr(params.quotation.customerName, 120),
        customerEmail: clampStr(params.quotation.customerEmail, 254),
        jobTitle: clampStr(params.quotation.jobTitle, 160),
        stepNumber: params.stepNumber,
        dayOffset: params.dayOffset,
        tone: params.tone,
        subject: clampStr(params.subject, 200),
        body: clampStr(params.body, 4000),
        channel: params.channel,
        deliveryStatus: params.deliveryStatus,
        scheduledFor: todayInTimezone('America/New_York'),
        sentAt: params.deliveryStatus === 'failed' ? '' : nowIso,
        idempotencyKey: `${params.quotation.quotationId}_step_${params.stepNumber}_${Date.now()}`,
        errorMessage: clampStr(params.errorMessage, 400),
        approvedByOwner: true,
        aiGenerated: params.aiGenerated,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    if (params.deliveryStatus === 'sent' || params.deliveryStatus === 'logged_manual') {
      batch.update(doc(db, 'quotations', params.quotation.quotationId), {
        status:
          params.quotation.status === 'Draft' || params.quotation.status === 'Follow-up due'
            ? 'Sent'
            : params.quotation.status,
        followupsSentCount: (params.quotation.followupsSentCount || 0) + 1,
        lastFollowupAt: nowIso,
        nextFollowupDate: params.nextFollowupDate ?? params.quotation.nextFollowupDate ?? '',
        updatedAt: serverTimestamp(),
      });

      const convId = createId('conv');
      batch.set(doc(db, 'conversations', convId), {
        conversationId: convId,
        businessId: params.businessId,
        ownerId: params.uid,
        quotationId: params.quotation.quotationId,
        customerId: params.quotation.customerId,
        customerName: clampStr(params.quotation.customerName, 120),
        direction: 'outbound',
        source: params.channel === 'email' ? 'email_resend' : 'followup_sequence',
        subject: clampStr(params.subject, 200),
        body: clampStr(params.body, 4000),
        read: true,
        createdAt: serverTimestamp(),
      });
    }

    const logId = createId('log');
    batch.set(doc(db, 'activity_logs', logId), {
      logId,
      businessId: params.businessId,
      ownerId: params.uid,
      actorEmail: clampStr(params.actorEmail, 254),
      action:
        params.deliveryStatus === 'sent'
          ? 'followup_sent'
          : params.deliveryStatus === 'logged_manual'
            ? 'followup_logged_manual'
            : 'followup_failed',
      entityType: 'message',
      entityId: msgId,
      summary:
        params.deliveryStatus === 'failed'
          ? `Follow-up delivery failed for ${params.quotation.customerName}.`
          : `${params.deliveryStatus === 'sent' ? 'Sent email' : 'Logged manual'} follow-up to ${params.quotation.customerName} for ${params.quotation.jobTitle}.`,
      createdAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `followup_messages/${msgId}`);
  }
}

export async function recordCustomerReply(params: {
  uid: string;
  businessId: string;
  actorEmail?: string;
  quotation: Quotation;
  body: string;
  subject?: string;
  pendingMessageIds: string[];
}) {
  const convId = createId('conv');
  const notifId = createId('notif');
  const nowIso = new Date().toISOString();

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'conversations', convId), {
      conversationId: convId,
      businessId: params.businessId,
      ownerId: params.uid,
      quotationId: params.quotation.quotationId,
      customerId: params.quotation.customerId,
      customerName: clampStr(params.quotation.customerName, 120),
      direction: 'inbound',
      source: 'manual_entry',
      subject: clampStr(params.subject || `Re: ${params.quotation.jobTitle}`, 200),
      body: clampStr(params.body, 4000),
      read: false,
      createdAt: serverTimestamp(),
    });

    if (!['Won', 'Lost', 'Expired'].includes(params.quotation.status)) {
      batch.update(doc(db, 'quotations', params.quotation.quotationId), {
        status: 'Customer replied',
        automationStatus: 'paused',
        lastReplyAt: nowIso,
        nextFollowupDate: '',
        updatedAt: serverTimestamp(),
      });
    }

    for (const mid of params.pendingMessageIds) {
      batch.update(doc(db, 'followup_messages', mid), {
        deliveryStatus: 'paused',
        errorMessage: 'Paused automatically because the customer replied.',
        updatedAt: serverTimestamp(),
      });
    }

    batch.set(doc(db, 'notifications', notifId), {
      notificationId: notifId,
      businessId: params.businessId,
      ownerId: params.uid,
      type: 'reply',
      title: `${clampStr(params.quotation.customerName, 80)} replied`,
      message: `Follow-ups automatically paused for ${clampStr(params.quotation.jobTitle, 120)}.`,
      quotationId: params.quotation.quotationId,
      read: false,
      createdAt: serverTimestamp(),
    });

    const logId = createId('log');
    batch.set(doc(db, 'activity_logs', logId), {
      logId,
      businessId: params.businessId,
      ownerId: params.uid,
      actorEmail: clampStr(params.actorEmail, 254),
      action: 'customer_replied',
      entityType: 'conversation',
      entityId: convId,
      summary: `Recorded reply from ${params.quotation.customerName}; future follow-ups paused.`,
      createdAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `conversations/${convId}`);
  }
}

export async function recordOwnerResponse(params: {
  uid: string;
  businessId: string;
  quotation: Quotation;
  body: string;
  subject?: string;
  source: 'manual_entry' | 'email_resend';
}) {
  const convId = createId('conv');
  try {
    await setDoc(doc(db, 'conversations', convId), {
      conversationId: convId,
      businessId: params.businessId,
      ownerId: params.uid,
      quotationId: params.quotation.quotationId,
      customerId: params.quotation.customerId,
      customerName: clampStr(params.quotation.customerName, 120),
      direction: 'outbound',
      source: params.source,
      subject: clampStr(params.subject || `Re: ${params.quotation.jobTitle}`, 200),
      body: clampStr(params.body, 4000),
      read: true,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `conversations/${convId}`);
  }
}

export async function markConversationRead(conversationId: string) {
  try {
    await updateDoc(doc(db, 'conversations', conversationId), { read: true });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `conversations/${conversationId}`);
  }
}

export async function markNotificationRead(notificationId: string) {
  try {
    await updateDoc(doc(db, 'notifications', notificationId), { read: true });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `notifications/${notificationId}`);
  }
}

export async function updateBusinessSettings(
  businessId: string,
  updates: Partial<{
    name: string;
    category: BusinessCategory;
    email: string;
    phone: string;
    address: string;
    logoUrl: string;
    currency: 'USD' | 'CAD';
    timezone: string;
    defaultTone: FollowupTone;
  }>,
) {
  try {
    await updateDoc(doc(db, 'businesses', businessId), {
      ...updates,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `businesses/${businessId}`);
  }
}

export async function updateBusinessAutomationConsent(businessId: string, enabled: boolean) {
  try {
    await updateDoc(doc(db, 'businesses', businessId), {
      automationEnabled: enabled,
      consentApprovedAt: enabled ? new Date().toISOString() : '',
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `businesses/${businessId}`);
  }
}

export async function updateSubscriptionPlan(params: {
  businessId: string;
  plan: SubscriptionPlan;
  billingMode: 'stripe_test' | 'dev_fallback';
}) {
  try {
    await updateDoc(doc(db, 'subscriptions', params.businessId), {
      plan: params.plan,
      status: 'active',
      billingMode: params.billingMode,
      activeQuotationLimit: PLAN_LIMITS[params.plan],
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `subscriptions/${params.businessId}`);
  }
}

export async function addTeamMember(params: {
  uid: string;
  businessId: string;
  name: string;
  email: string;
  role: 'estimator' | 'dispatcher';
}) {
  const memberId = createId('mem');
  try {
    await setDoc(doc(db, 'businesses', params.businessId, 'members', memberId), {
      memberId,
      businessId: params.businessId,
      ownerId: params.uid,
      name: clampStr(params.name, 120),
      email: clampStr(params.email, 254),
      role: params.role,
      status: 'invited',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `businesses/${params.businessId}/members/${memberId}`);
  }
}

export async function removeTeamMember(businessId: string, memberId: string) {
  try {
    await deleteDoc(doc(db, 'businesses', businessId, 'members', memberId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `businesses/${businessId}/members/${memberId}`);
  }
}

/**
 * Explicitly triggered by user action (never on mount).
 * Seeds <= 10 realistic US contractor records isolated to the user's business.
 */
export async function loadSampleContractorData(params: {
  uid: string;
  business: Business;
}) {
  if (params.business.demoDataLoaded) return;

  const today = todayInTimezone(params.business.timezone);
  const dMinus12 = addDaysToIsoDate(today, -12);
  const dMinus6 = addDaysToIsoDate(today, -6);
  const dMinus3 = addDaysToIsoDate(today, -3);
  const dPlus14 = addDaysToIsoDate(today, 14);

  const c1 = createId('cust');
  const c2 = createId('cust');
  const c3 = createId('cust');
  const q1 = createId('qt');
  const q2 = createId('qt');
  const q3 = createId('qt');
  const q4 = createId('qt');
  const conv1 = createId('conv');
  const msg1 = createId('msg');

  const batch = writeBatch(db);

  // 3 customers
  batch.set(doc(db, 'customers', c1), {
    customerId: c1,
    businessId: params.business.businessId,
    ownerId: params.uid,
    name: 'John Miller',
    email: 'john.miller@example.com',
    phone: '(512) 555-0148',
    address: '418 Oak Ridge Ln, Austin, TX',
    notes: 'Prefers email updates before 5 PM.',
    status: 'active',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'customers', c2), {
    customerId: c2,
    businessId: params.business.businessId,
    ownerId: params.uid,
    name: 'Sarah Jenkins',
    email: 'sarah.jenkins@example.com',
    phone: '(614) 555-0192',
    address: '1209 Maple Ave, Columbus, OH',
    notes: 'Comparing 2 estimates for heat pump replacement.',
    status: 'active',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'customers', c3), {
    customerId: c3,
    businessId: params.business.businessId,
    ownerId: params.uid,
    name: 'David Alvarez',
    email: 'david.alvarez@example.com',
    phone: '(303) 555-0167',
    address: '89 Pine Creek Dr, Denver, CO',
    notes: 'Repeat customer from 2025.',
    status: 'won',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  // 4 quotations (keeps Free tier room for user's own quote!)
  batch.set(doc(db, 'quotations', q1), {
    quotationId: q1,
    businessId: params.business.businessId,
    ownerId: params.uid,
    customerId: c1,
    customerName: 'John Miller',
    customerEmail: 'john.miller@example.com',
    customerPhone: '(512) 555-0148',
    jobTitle: 'HVAC condenser replacement',
    description: 'Remove existing 3-ton unit and install high-efficiency heat pump condenser on existing pad.',
    amount: 4850,
    quoteDate: dMinus3,
    expirationDate: dPlus14,
    status: 'Follow-up due',
    automationStatus: 'active',
    followupsSentCount: 0,
    nextFollowupDate: today,
    wonAttribution: 'none',
    internalNotes: 'Homeowner mentioned scheduling around kitchen remodel.',
    isDemo: true,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'quotations', q2), {
    quotationId: q2,
    businessId: params.business.businessId,
    ownerId: params.uid,
    customerId: c2,
    customerName: 'Sarah Jenkins',
    customerEmail: 'sarah.jenkins@example.com',
    customerPhone: '(614) 555-0192',
    jobTitle: 'Tankless water heater install',
    description: 'Install gas tankless water heater in utility closet including venting upgrade.',
    amount: 3400,
    quoteDate: dMinus6,
    expirationDate: dPlus14,
    status: 'Customer replied',
    automationStatus: 'paused',
    followupsSentCount: 1,
    nextFollowupDate: '',
    lastReplyAt: new Date().toISOString(),
    wonAttribution: 'none',
    internalNotes: 'Asked about permit timeline.',
    isDemo: true,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'quotations', q3), {
    quotationId: q3,
    businessId: params.business.businessId,
    ownerId: params.uid,
    customerId: c3,
    customerName: 'David Alvarez',
    customerEmail: 'david.alvarez@example.com',
    customerPhone: '(303) 555-0167',
    jobTitle: 'Main electrical panel upgrade (200A)',
    description: 'Upgrade existing 100A service panel to 200A breaker panel with surge protection.',
    amount: 6200,
    quoteDate: dMinus12,
    expirationDate: today,
    status: 'Won',
    automationStatus: 'stopped',
    followupsSentCount: 2,
    nextFollowupDate: '',
    lastFollowupAt: addDaysToIsoDate(today, -7),
    wonAttribution: 'followup_assisted',
    internalNotes: 'Approved after Day 5 follow-up email.',
    isDemo: true,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'quotations', q4), {
    quotationId: q4,
    businessId: params.business.businessId,
    ownerId: params.uid,
    customerId: c1,
    customerName: 'John Miller',
    customerEmail: 'john.miller@example.com',
    customerPhone: '(512) 555-0148',
    jobTitle: 'Guest bath copper repipe',
    description: 'Replace aging galvanized supply lines to second-floor guest bath.',
    amount: 2150,
    quoteDate: dMinus12,
    expirationDate: addDaysToIsoDate(today, -1),
    status: 'Won',
    automationStatus: 'stopped',
    followupsSentCount: 0,
    nextFollowupDate: '',
    wonAttribution: 'direct',
    internalNotes: 'Signed same day without follow-up.',
    isDemo: true,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  // 1 scheduled message + 1 customer reply + flag update (total 10 docs written)
  batch.set(doc(db, 'followup_messages', msg1), {
    messageId: msg1,
    businessId: params.business.businessId,
    ownerId: params.uid,
    quotationId: q1,
    customerName: 'John Miller',
    customerEmail: 'john.miller@example.com',
    jobTitle: 'HVAC condenser replacement',
    stepNumber: 1,
    dayOffset: 2,
    tone: 'friendly',
    subject: 'Checking in on your HVAC condenser replacement estimate',
    body: `Hi John,\n\nJust checking in to see if you had a chance to review the HVAC condenser replacement estimate ($4,850). Happy to answer any questions or clarify anything before you decide.\n\nBest,\n${params.business.name}`,
    channel: 'email',
    deliveryStatus: 'scheduled',
    scheduledFor: today,
    idempotencyKey: `${q1}_step_1`,
    approvedByOwner: false,
    aiGenerated: false,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'conversations', conv1), {
    conversationId: conv1,
    businessId: params.business.businessId,
    ownerId: params.uid,
    quotationId: q2,
    customerId: c2,
    customerName: 'Sarah Jenkins',
    direction: 'inbound',
    source: 'manual_entry',
    subject: 'Re: Tankless water heater install',
    body: 'Thanks for following up! Could you let me know roughly how long the permit inspection usually takes before we lock in a date?',
    read: false,
    createdAt: serverTimestamp(),
  });

  batch.update(doc(db, 'businesses', params.business.businessId), {
    demoDataLoaded: true,
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `businesses/${params.business.businessId}/seed`);
  }
}
