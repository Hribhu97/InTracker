import { useEffect, useState } from 'react';
import { Copy, Check, Sparkles, Send } from 'lucide-react';
import { Modal, NoticeBanner, inputClass, labelClass, primaryBtnClass, secondaryBtnClass } from './ui';
import { generateFollowupApi, sendFollowupEmailApi } from '../lib/api';
import { recordFollowupDispatch } from '../lib/firestoreService';
import { formatCurrency } from '../lib/validation';
import type { Business, ConversationMessage, FollowupMessage, FollowupTone, IntegrationStatus, Quotation } from '../types';

export function SendFollowupModal({
  open,
  onClose,
  uid,
  actorEmail,
  business,
  quotation,
  scheduledMessage,
  conversations,
  integrations,
  onCompleted,
}: {
  open: boolean;
  onClose: () => void;
  uid: string;
  actorEmail?: string;
  business: Business;
  quotation: Quotation | null;
  scheduledMessage?: FollowupMessage | null;
  conversations: ConversationMessage[];
  integrations: IntegrationStatus;
  onCompleted: (msg: string) => Promise<void>;
}) {
  const [tone, setTone] = useState<FollowupTone>(business.defaultTone || 'friendly');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [aiGenerated, setAiGenerated] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [sending, setSending] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !quotation) return;
    setError(null);
    setInfo(null);
    setCopied(false);
    setAiGenerated(scheduledMessage?.aiGenerated || false);
    setTone(scheduledMessage?.tone || business.defaultTone || 'friendly');
    setSubject(
      scheduledMessage?.subject || `Checking in on your ${quotation.jobTitle} estimate`,
    );
    setBody(
      scheduledMessage?.body ||
        `Hi ${quotation.customerName.split(' ')[0]},\n\nJust checking in to see if you had a chance to review the ${quotation.jobTitle} estimate (${formatCurrency(quotation.amount, business.currency)}). Happy to answer any questions or clarify anything before you decide.\n\nBest,\n${business.name}`,
    );
  }, [open, quotation, scheduledMessage, business]);

  if (!quotation) return null;

  const priorHistory = conversations
    .filter((c) => c.quotationId === quotation.quotationId)
    .map((c) => `${c.direction === 'inbound' ? 'Customer' : 'Business'}: ${c.body}`)
    .join('\n');

  const handleGenerate = async () => {
    setError(null);
    setInfo(null);
    setGenerating(true);
    try {
      const stageNum = scheduledMessage?.stepNumber || (quotation.followupsSentCount || 0) + 1;
      const res = await generateFollowupApi({
        customerName: quotation.customerName,
        businessName: business.name,
        businessCategory: business.category,
        serviceDescription: `${quotation.jobTitle}${quotation.description ? ` — ${quotation.description}` : ''}`,
        amount: quotation.amount,
        currency: business.currency,
        stageLabel: `Follow-up #${stageNum}`,
        dayOffset: scheduledMessage?.dayOffset || 2,
        tone,
        previousCommunication: priorHistory,
      });
      setSubject(res.subject);
      setBody(res.body);
      setAiGenerated(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to generate follow-up message.');
    } finally {
      setGenerating(false);
    }
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(`Subject: ${subject}\n\n${body}`);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setError('Could not access clipboard. Select and copy the message text manually.');
    }
  };

  const handleSendEmail = async () => {
    setError(null);
    setInfo(null);
    if (!subject.trim() || !body.trim()) {
      setError('Subject and message body are required.');
      return;
    }
    setSending(true);
    try {
      const idempotencyKey =
        scheduledMessage?.idempotencyKey || `${quotation.quotationId}_manual_${Date.now()}`;
      const result = await sendFollowupEmailApi({
        to: quotation.customerEmail,
        replyTo: business.email,
        subject: subject.trim(),
        body: body.trim(),
        idempotencyKey,
      });

      if (!result.configured) {
        setInfo(
          result.reason ||
            'Transactional email is not configured yet. Copy the message to send via your email app, then click "Log as sent manually".',
        );
        return;
      }
      if (!result.delivered) {
        setError(result.reason || 'Follow-up was not sent.');
        return;
      }

      await recordFollowupDispatch({
        uid,
        businessId: business.businessId,
        actorEmail,
        quotation,
        messageId: scheduledMessage?.messageId,
        stepNumber: scheduledMessage?.stepNumber || quotation.followupsSentCount + 1,
        dayOffset: scheduledMessage?.dayOffset || 0,
        tone,
        subject: subject.trim(),
        body: body.trim(),
        channel: 'email',
        deliveryStatus: 'sent',
        aiGenerated,
      });
      await onCompleted(`Email follow-up sent to ${quotation.customerName}.`);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send follow-up email.');
    } finally {
      setSending(false);
    }
  };

  const handleLogManual = async () => {
    setError(null);
    setSending(true);
    try {
      await recordFollowupDispatch({
        uid,
        businessId: business.businessId,
        actorEmail,
        quotation,
        messageId: scheduledMessage?.messageId,
        stepNumber: scheduledMessage?.stepNumber || quotation.followupsSentCount + 1,
        dayOffset: scheduledMessage?.dayOffset || 0,
        tone,
        subject: subject.trim(),
        body: body.trim(),
        channel: 'manual_log',
        deliveryStatus: 'logged_manual',
        aiGenerated,
      });
      await onCompleted(`Follow-up logged for ${quotation.customerName}.`);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to log follow-up.');
    } finally {
      setSending(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Send follow-up"
      subtitle={`${quotation.customerName} · ${quotation.jobTitle} · ${formatCurrency(quotation.amount, business.currency)}`}
      maxWidth="max-w-2xl"
    >
      <div className="space-y-4">
        {error && <NoticeBanner tone="error" message={error} onDismiss={() => setError(null)} />}
        {info && <NoticeBanner tone="warning" message={info} />}
        {!integrations.resend && !info && (
          <NoticeBanner
            tone="info"
            message="Live email sending requires RESEND_API_KEY and RESEND_FROM_EMAIL on the server. You can draft with AI, copy the message, and log it manually right now."
          />
        )}

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {(['friendly', 'professional', 'persuasive'] as FollowupTone[]).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTone(t)}
                className={`min-h-[38px] px-3 py-1.5 text-xs font-medium rounded-md border transition-colors cursor-pointer ${
                  tone === t
                    ? 'bg-[#1C4430] text-[#F6F7F5] border-[#1C4430]'
                    : 'bg-[#F6F7F5] text-[#1C2420] border-[#DFE4E0] hover:bg-[#E5ECE8]'
                }`}
              >
                {t === 'friendly' ? 'Friendly' : t === 'professional' ? 'Professional' : 'Persuasive'}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={handleGenerate}
            disabled={generating}
            className={secondaryBtnClass}
          >
            <Sparkles className="w-4 h-4 text-[#1C4430]" />
            {generating ? 'Drafting…' : 'Draft with Gemini'}
          </button>
        </div>

        <div>
          <label className={labelClass} htmlFor="fu-subj">Subject</label>
          <input id="fu-subj" className={inputClass} value={subject} onChange={(e) => setSubject(e.target.value)} maxLength={200} />
        </div>

        <div>
          <label className={labelClass} htmlFor="fu-body">Message</label>
          <textarea
            id="fu-body"
            rows={6}
            className={`${inputClass} min-h-[150px] leading-relaxed`}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            maxLength={4000}
          />
        </div>

        <div className="pt-4 border-t border-[#DFE4E0] flex flex-wrap items-center justify-between gap-3">
          <button type="button" onClick={handleCopy} className={secondaryBtnClass}>
            {copied ? <Check className="w-4 h-4 text-[#1C4430]" /> : <Copy className="w-4 h-4" />}
            {copied ? 'Copied' : 'Copy message'}
          </button>

          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={handleLogManual} disabled={sending} className={secondaryBtnClass}>
              Log as sent manually
            </button>
            <button type="button" onClick={handleSendEmail} disabled={sending} className={primaryBtnClass}>
              <Send className="w-4 h-4" />
              {sending ? 'Sending…' : integrations.resend ? 'Send email' : 'Try live send'}
            </button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
