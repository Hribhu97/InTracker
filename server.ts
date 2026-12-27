import dotenv from 'dotenv';
dotenv.config();

import fs from 'fs';
import path from 'path';
import express, { type Request, type Response, type NextFunction } from 'express';
import { createServer as createViteServer } from 'vite';
import { GoogleGenAI } from '@google/genai';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import { z } from 'zod';
import crypto from 'crypto';

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

// Load Firebase projectId from firebase-applet-config.json (public config)
const firebaseConfigPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
let firebaseProjectId = '';
try {
  const raw = fs.readFileSync(firebaseConfigPath, 'utf-8');
  const parsed = JSON.parse(raw) as { projectId?: string };
  firebaseProjectId = parsed.projectId || '';
} catch {
  console.warn('Could not read firebase-applet-config.json; auth verification will require it.');
}

const JWKS = createRemoteJWKSet(
  new URL('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com'),
);

// Server-side shared Gemini client
function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

// Server-side idempotency guard for outbound sends (bounded TTL map)
const sentKeys = new Map<string, number>();
const IDEMPOTENCY_TTL_MS = 1000 * 60 * 60 * 24 * 30;
function pruneIdempotencyKeys() {
  const now = Date.now();
  if (sentKeys.size > 5000) {
    for (const [k, ts] of sentKeys.entries()) {
      if (now - ts > IDEMPOTENCY_TTL_MS) sentKeys.delete(k);
    }
  }
}

interface AuthedRequest extends Request {
  user?: {
    uid: string;
    email?: string;
    emailVerified: boolean;
  };
}

async function verifyFirebaseUser(req: AuthedRequest, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }
  const token = authHeader.slice(7).trim();
  if (!token || !firebaseProjectId) {
    res.status(401).json({ error: 'Authentication token or project configuration missing.' });
    return;
  }
  try {
    const { payload } = await jwtVerify(token, JWKS, {
      issuer: `https://securetoken.google.com/${firebaseProjectId}`,
      audience: firebaseProjectId,
    });
    const uid = typeof payload.sub === 'string' ? payload.sub : '';
    if (!uid) {
      res.status(401).json({ error: 'Invalid authentication token.' });
      return;
    }
    const emailVerified = payload.email_verified === true;
    if (!emailVerified) {
      res.status(403).json({ error: 'A verified email account is required.' });
      return;
    }
    req.user = {
      uid,
      email: typeof payload.email === 'string' ? payload.email : undefined,
      emailVerified,
    };
    next();
  } catch {
    res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
  }
}

function getIntegrationFlags() {
  return {
    gemini: Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim().length > 0),
    resend: Boolean(
      process.env.RESEND_API_KEY &&
        process.env.RESEND_API_KEY.trim().length > 0 &&
        process.env.RESEND_FROM_EMAIL &&
        process.env.RESEND_FROM_EMAIL.trim().length > 0,
    ),
    stripe: Boolean(
      process.env.STRIPE_SECRET_KEY &&
        process.env.STRIPE_SECRET_KEY.trim().length > 0 &&
        (process.env.STRIPE_PRICE_PRO || process.env.STRIPE_PRICE_TEAM),
    ),
    cron: Boolean(process.env.CRON_SECRET && process.env.CRON_SECRET.trim().length > 0),
  };
}

function todayInTimezone(tz: string): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: tz || 'America/New_York',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

async function sendViaResend(params: {
  to: string;
  subject: string;
  body: string;
  replyTo?: string;
  idempotencyKey: string;
}): Promise<{ ok: true; messageId: string } | { ok: false; error: string }> {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  const from = process.env.RESEND_FROM_EMAIL?.trim();
  if (!apiKey || !from) {
    return { ok: false, error: 'Resend email credentials are not configured on the server.' };
  }
  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        'Idempotency-Key': params.idempotencyKey,
      },
      body: JSON.stringify({
        from,
        to: [params.to],
        subject: params.subject,
        text: params.body,
        ...(params.replyTo ? { reply_to: params.replyTo } : {}),
      }),
    });
    const json = (await response.json().catch(() => ({}))) as { id?: string; message?: string };
    if (!response.ok) {
      return { ok: false, error: json.message || `Email provider returned HTTP ${response.status}.` };
    }
    return { ok: true, messageId: json.id || params.idempotencyKey };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Network error calling Resend.' };
  }
}

const PLAN_LIMITS = { free: 5, pro: 250, team: 1000 } as const;

const generateFollowupSchema = z.object({
  customerName: z.string().min(1).max(120),
  businessName: z.string().min(1).max(140),
  businessCategory: z.string().max(80).optional().default('Home Services'),
  serviceDescription: z.string().min(1).max(2000),
  amount: z.number().min(0).max(10_000_000),
  currency: z.enum(['USD', 'CAD']).optional().default('USD'),
  stageLabel: z.string().min(1).max(100),
  dayOffset: z.number().int().min(0).max(365).optional().default(2),
  tone: z.enum(['friendly', 'professional', 'persuasive']),
  previousCommunication: z.string().max(2500).optional().default(''),
});

const validatePdfSchema = z.object({
  fileName: z.string().min(1).max(180),
  mimeType: z.string().min(1).max(100),
  sizeBytes: z.number().int().positive().max(5 * 1024 * 1024),
  headerBase64: z.string().min(8).max(128),
});

const sendEmailSchema = z.object({
  to: z.string().email().max(254),
  replyTo: z.string().email().max(254).optional(),
  subject: z.string().min(1).max(200),
  body: z.string().min(1).max(4000),
  idempotencyKey: z.string().min(4).max(128),
});

const schedulerCandidateSchema = z.object({
  messageId: z.string().min(1).max(128),
  quotationId: z.string().min(1).max(128),
  to: z.string().email().max(254),
  subject: z.string().min(1).max(200),
  body: z.string().min(1).max(4000),
  scheduledFor: z.string().min(8).max(32),
  idempotencyKey: z.string().min(4).max(128),
  quotationStatus: z.string().min(1).max(40),
  automationStatus: z.enum(['active', 'paused', 'stopped']),
  approvedByOwner: z.boolean(),
});

const schedulerRunSchema = z.object({
  timezone: z.string().min(2).max(64).default('America/New_York'),
  businessAutomationEnabled: z.boolean(),
  sequenceActive: z.boolean(),
  autoSendEnabled: z.boolean(),
  stopOnReply: z.boolean(),
  replyTo: z.string().email().max(254).optional(),
  candidates: z.array(schedulerCandidateSchema).max(100),
});

const checkPlanLimitSchema = z.object({
  plan: z.enum(['free', 'pro', 'team']),
  activeQuotationCount: z.number().int().min(0).max(10000),
});

const checkoutSchema = z.object({
  plan: z.enum(['pro', 'team']),
  businessId: z.string().min(1).max(128),
});

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', service: 'InTracker' });
  });

  app.get('/api/integrations/status', verifyFirebaseUser, (_req, res) => {
    res.json(getIntegrationFlags());
  });

  // Server-side plan limit validation
  app.post('/api/quotations/check-plan-limit', verifyFirebaseUser, (req, res) => {
    const parsed = checkPlanLimitSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid plan limit request.' });
      return;
    }
    const { plan, activeQuotationCount } = parsed.data;
    const limit = PLAN_LIMITS[plan];
    const allowed = activeQuotationCount < limit;
    res.json({
      allowed,
      plan,
      limit,
      activeQuotationCount,
      reason: allowed
        ? null
        : plan === 'free'
          ? 'The Free plan supports up to 5 active quotations. Upgrade to Pro ($29/mo) to track more active estimates.'
          : 'You have reached the fair-use active quotation limit for your current plan.',
    });
  });

  // PDF validation (type, size <= 5MB, filename sanitization, %PDF- magic bytes)
  app.post('/api/quotations/validate-pdf', verifyFirebaseUser, (req, res) => {
    const parsed = validatePdfSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid PDF metadata. Only PDF files up to 5 MB are allowed.' });
      return;
    }
    const { fileName, mimeType, sizeBytes, headerBase64 } = parsed.data;
    const safeName = fileName.replace(/[^a-zA-Z0-9._ -]/g, '_').slice(0, 140);
    if (!safeName.toLowerCase().endsWith('.pdf') || mimeType !== 'application/pdf') {
      res.status(400).json({ error: 'Only .pdf files with application/pdf content type are accepted.' });
      return;
    }
    if (sizeBytes > 5 * 1024 * 1024) {
      res.status(400).json({ error: 'PDF exceeds the 5 MB upload limit.' });
      return;
    }
    const bytes = Buffer.from(headerBase64, 'base64');
    const magic = bytes.subarray(0, 5).toString('ascii');
    if (magic !== '%PDF-') {
      res.status(400).json({ error: 'Uploaded file failed PDF header verification.' });
      return;
    }
    res.json({
      valid: true,
      sanitizedFileName: safeName,
      sizeBytes,
    });
  });

  // Server-side Gemini follow-up generator
  app.post('/api/ai/generate-followup', verifyFirebaseUser, async (req, res) => {
    const parsed = generateFollowupSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please provide valid quotation details before generating a follow-up.' });
      return;
    }
    const data = parsed.data;
    if (!process.env.GEMINI_API_KEY) {
      res.status(503).json({
        error: 'Gemini API key is not configured on the server. Add GEMINI_API_KEY in Settings > Secrets.',
      });
      return;
    }

    const formattedAmount = new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: data.currency,
      maximumFractionDigits: data.amount % 1 === 0 ? 0 : 2,
    }).format(data.amount);

    const toneGuidance: Record<'friendly' | 'professional' | 'persuasive', string> = {
      friendly: 'Friendly, neighborly, and conversational—like a helpful local contractor checking in.',
      professional: 'Clear, polite, concise, and businesslike.',
      persuasive: 'Gently compelling and value-focused without pressure, urgency tricks, or pushiness.',
    };

    const systemInstruction = `You write concise follow-up emails for US small home-service contractors (plumbing, HVAC, roofing, electrical, renovation).
Tone: ${toneGuidance[data.tone]}

STRICT ACCURACY RULES:
- Use ONLY the facts provided in the prompt.
- NEVER invent discounts, promotions, freebies, warranties, expiration dates, financing, scheduling slots, or unstated service details.
- NEVER fabricate prior conversations or claim the customer asked for something not mentioned.
- Keep the email body under 90 words, warm, plain-English, and easy to reply to.
- End with a short sign-off using the business name provided.`;

    const prompt = `Business name: ${data.businessName} (${data.businessCategory})
Customer name: ${data.customerName}
Service / job description: ${data.serviceDescription}
Quotation amount: ${formattedAmount}
Follow-up stage: ${data.stageLabel} (Day ${data.dayOffset})
${data.previousCommunication ? `Previous communication:\n${data.previousCommunication}` : 'Previous communication: Initial quotation sent; no reply yet.'}

Write a clear email subject line and concise body ready for the owner to review and approve.`;

    try {
      const ai = getGeminiClient();
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        input: prompt,
        system_instruction: systemInstruction,
        store: false,
        generation_config: {
          thinking_level: 'low',
        },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              subject: { type: 'string', description: 'Short natural email subject line under 70 characters.' },
              body: { type: 'string', description: 'Concise email body under 90 words.' },
            },
            required: ['subject', 'body'],
          },
        },
      });

      const rawText = interaction.output_text?.trim();
      if (!rawText) {
        res.status(502).json({ error: 'Gemini returned an empty response. Please try again.' });
        return;
      }
      const result = JSON.parse(rawText) as { subject?: string; body?: string };
      if (!result.subject || !result.body) {
        res.status(502).json({ error: 'Gemini response did not match the expected message format.' });
        return;
      }
      res.json({
        subject: result.subject.trim().slice(0, 200),
        body: result.body.trim().slice(0, 4000),
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to reach Gemini API.';
      console.error('Gemini follow-up error:', message);
      res.status(502).json({ error: `Failed to generate message: ${message}` });
    }
  });

  // Real transactional email send (Resend) with explicit configuration honesty + idempotency
  app.post('/api/email/send-followup', verifyFirebaseUser, async (req, res) => {
    const parsed = sendEmailSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please provide valid recipient email, subject, body, and idempotency key.' });
      return;
    }
    const { to, replyTo, subject, body, idempotencyKey } = parsed.data;
    const flags = getIntegrationFlags();
    if (!flags.resend) {
      res.json({
        configured: false,
        delivered: false,
        reason:
          'Transactional email is not yet configured. Add RESEND_API_KEY and RESEND_FROM_EMAIL in Settings > Secrets to send live emails.',
      });
      return;
    }

    pruneIdempotencyKeys();
    if (sentKeys.has(idempotencyKey)) {
      res.json({
        configured: true,
        delivered: false,
        duplicate: true,
        reason: 'Duplicate follow-up prevented by idempotency protection.',
      });
      return;
    }

    const result = await sendViaResend({ to, replyTo, subject, body, idempotencyKey });
    if (!result.ok) {
      res.status(502).json({ configured: true, delivered: false, error: result.error });
      return;
    }
    sentKeys.set(idempotencyKey, Date.now());
    res.json({ configured: true, delivered: true, providerMessageId: result.messageId });
  });

  // Server-side idempotent follow-up scheduler evaluation
  app.post('/api/scheduler/run', async (req: AuthedRequest, res) => {
    const cronSecret = process.env.CRON_SECRET?.trim();
    const providedCron = req.headers['x-cron-secret'];
    const isCronAuthorized =
      Boolean(cronSecret) &&
      typeof providedCron === 'string' &&
      providedCron.length === cronSecret!.length &&
      crypto.timingSafeEqual(Buffer.from(providedCron), Buffer.from(cronSecret!));

    if (!isCronAuthorized) {
      let ok = false;
      await verifyFirebaseUser(req, res, () => {
        ok = true;
      });
      if (!ok) return;
    }

    const parsed = schedulerRunSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid scheduler payload.' });
      return;
    }

    const { timezone, businessAutomationEnabled, sequenceActive, autoSendEnabled, stopOnReply, replyTo, candidates } =
      parsed.data;
    const today = todayInTimezone(timezone);
    const flags = getIntegrationFlags();
    const outcomes: Array<{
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
    }> = [];

    pruneIdempotencyKeys();

    for (const item of candidates) {
      if (!businessAutomationEnabled || !sequenceActive || !autoSendEnabled) {
        outcomes.push({
          messageId: item.messageId,
          quotationId: item.quotationId,
          action: 'skipped_disabled',
          reason: 'Automatic sending is disabled by the business owner.',
        });
        continue;
      }
      if (['Won', 'Lost', 'Expired'].includes(item.quotationStatus)) {
        outcomes.push({
          messageId: item.messageId,
          quotationId: item.quotationId,
          action: 'skipped_terminal',
          reason: `Quotation is already ${item.quotationStatus}.`,
        });
        continue;
      }
      if (item.quotationStatus === 'Customer replied' && stopOnReply) {
        outcomes.push({
          messageId: item.messageId,
          quotationId: item.quotationId,
          action: 'skipped_replied',
          reason: 'Customer already replied; sequence stopped automatically.',
        });
        continue;
      }
      if (item.automationStatus !== 'active') {
        outcomes.push({
          messageId: item.messageId,
          quotationId: item.quotationId,
          action: 'skipped_paused',
          reason: 'Automation is paused or stopped for this quotation.',
        });
        continue;
      }
      if (!item.approvedByOwner) {
        outcomes.push({
          messageId: item.messageId,
          quotationId: item.quotationId,
          action: 'skipped_unapproved',
          reason: 'Template has not been explicitly approved by the owner.',
        });
        continue;
      }
      if (item.scheduledFor > today) {
        outcomes.push({
          messageId: item.messageId,
          quotationId: item.quotationId,
          action: 'skipped_not_due',
          reason: `Scheduled for ${item.scheduledFor} (today is ${today} in ${timezone}).`,
        });
        continue;
      }
      if (sentKeys.has(item.idempotencyKey)) {
        outcomes.push({
          messageId: item.messageId,
          quotationId: item.quotationId,
          action: 'skipped_duplicate',
          reason: 'Already sent (idempotency protection).',
        });
        continue;
      }
      if (!flags.resend) {
        outcomes.push({
          messageId: item.messageId,
          quotationId: item.quotationId,
          action: 'needs_email_config',
          reason: 'Due now, waiting for RESEND_API_KEY and RESEND_FROM_EMAIL configuration.',
        });
        continue;
      }

      const sendResult = await sendViaResend({
        to: item.to,
        replyTo,
        subject: item.subject,
        body: item.body,
        idempotencyKey: item.idempotencyKey,
      });

      if (sendResult.ok) {
        sentKeys.set(item.idempotencyKey, Date.now());
        outcomes.push({
          messageId: item.messageId,
          quotationId: item.quotationId,
          action: 'sent',
          reason: 'Delivered via Resend.',
        });
      } else {
        outcomes.push({
          messageId: item.messageId,
          quotationId: item.quotationId,
          action: 'failed',
          reason: sendResult.error,
        });
      }
    }

    res.json({ today, timezone, emailConfigured: flags.resend, outcomes });
  });

  // Stripe Checkout Session creation (test mode) with explicit fallback signal
  app.post('/api/billing/checkout', verifyFirebaseUser, async (req: AuthedRequest, res) => {
    const parsed = checkoutSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid subscription plan selection.' });
      return;
    }
    const { plan, businessId } = parsed.data;
    const stripeKey = process.env.STRIPE_SECRET_KEY?.trim();
    const priceId = plan === 'pro' ? process.env.STRIPE_PRICE_PRO?.trim() : process.env.STRIPE_PRICE_TEAM?.trim();
    const appUrl = (process.env.APP_URL || `http://localhost:${PORT}`).replace(/\/$/, '');

    if (!stripeKey || !priceId) {
      res.json({
        configured: false,
        mode: 'dev_fallback',
        plan,
        limit: PLAN_LIMITS[plan],
        message:
          'Stripe credentials (STRIPE_SECRET_KEY, STRIPE_PRICE_PRO / STRIPE_PRICE_TEAM) are not configured. You can switch plans in development preview mode.',
      });
      return;
    }

    try {
      const form = new URLSearchParams({
        mode: 'subscription',
        'line_items[0][price]': priceId,
        'line_items[0][quantity]': '1',
        success_url: `${appUrl}/?billing=success&plan=${plan}`,
        cancel_url: `${appUrl}/?billing=canceled`,
        'metadata[businessId]': businessId,
        'metadata[ownerUid]': req.user?.uid || '',
        'metadata[plan]': plan,
      });
      const response = await fetch('https://api.stripe.com/v1/checkout/sessions', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${stripeKey}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: form.toString(),
      });
      const json = (await response.json().catch(() => ({}))) as { url?: string; error?: { message?: string } };
      if (!response.ok || !json.url) {
        res.status(502).json({ error: json.error?.message || 'Stripe Checkout could not be started.' });
        return;
      }
      res.json({ configured: true, mode: 'stripe_test', checkoutUrl: json.url });
    } catch (err) {
      res.status(502).json({ error: err instanceof Error ? err.message : 'Unable to reach Stripe API.' });
    }
  });

  if (!isProduction) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`InTracker server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start InTracker server:', err);
  process.exit(1);
});
