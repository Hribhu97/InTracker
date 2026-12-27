import { useEffect, useState } from 'react';
import { Sparkles, Play, Save } from 'lucide-react';
import { NoticeBanner, inputClass, labelClass, primaryBtnClass, secondaryBtnClass } from './ui';
import { generateFollowupApi, runSchedulerApi } from '../lib/api';
import { recordFollowupDispatch, saveSequence, updateBusinessAutomationConsent } from '../lib/firestoreService';
import { formatShortDate } from '../lib/validation';
import type {
  Business,
  FollowupMessage,
  FollowupSequence,
  FollowupTone,
  IntegrationStatus,
  Quotation,
  SequenceStep,
} from '../types';

export function AutomationSection({
  uid,
  actorEmail,
  business,
  sequence,
  quotations,
  messages,
  integrations,
  onReload,
}: {
  uid: string;
  actorEmail?: string;
  business: Business;
  sequence: FollowupSequence | null;
  quotations: Quotation[];
  messages: FollowupMessage[];
  integrations: IntegrationStatus;
  onReload: (msg?: string) => Promise<void>;
}) {
  const [steps, setSteps] = useState<SequenceStep[]>(sequence?.steps || []);
  const [active, setActive] = useState(sequence?.active ?? true);
  const [autoSend, setAutoSend] = useState(sequence?.autoSendEnabled ?? false);
  const [stopOnReply, setStopOnReply] = useState(sequence?.stopOnReply ?? true);
  const [stopOnOutcome, setStopOnOutcome] = useState(sequence?.stopOnOutcome ?? true);
  const [selectedStepIdx, setSelectedStepIdx] = useState(0);
  const [generating, setGenerating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [runningScheduler, setRunningScheduler] = useState(false);
  const [notice, setNotice] = useState<{ tone: 'info' | 'success' | 'warning' | 'error'; text: string } | null>(null);

  useEffect(() => {
    if (sequence) {
      setSteps(sequence.steps);
      setActive(sequence.active);
      setAutoSend(sequence.autoSendEnabled);
      setStopOnReply(sequence.stopOnReply);
      setStopOnOutcome(sequence.stopOnOutcome);
    }
  }, [sequence]);

  if (!sequence) {
    return (
      <NoticeBanner
        tone="warning"
        message="No follow-up sequence was found for this business. Refresh or contact support."
      />
    );
  }

  const currentStep = steps[selectedStepIdx] || steps[0];

  const updateCurrentStep = (patch: Partial<SequenceStep>) => {
    setSteps((prev) => prev.map((s, i) => (i === selectedStepIdx ? { ...s, ...patch } : s)));
  };

  const handleSave = async () => {
    setSaving(true);
    setNotice(null);
    try {
      await saveSequence({
        sequenceId: sequence.sequenceId,
        name: sequence.name,
        active,
        autoSendEnabled: autoSend && steps.some((s) => s.enabled && s.approvedByOwner),
        stopOnReply,
        stopOnOutcome,
        steps,
      });
      await updateBusinessAutomationConsent(
        business.businessId,
        autoSend && steps.some((s) => s.enabled && s.approvedByOwner),
      );
      await onReload('Follow-up sequence and automation settings saved.');
      setNotice({ tone: 'success', text: 'Follow-up sequence saved.' });
    } catch (err) {
      setNotice({ tone: 'error', text: err instanceof Error ? err.message : 'Unable to save sequence.' });
    } finally {
      setSaving(false);
    }
  };

  const handleAiRewriteTemplate = async () => {
    if (!currentStep) return;
    setGenerating(true);
    setNotice(null);
    try {
      const res = await generateFollowupApi({
        customerName: '{{customerName}}',
        businessName: business.name,
        businessCategory: business.category,
        serviceDescription: '{{jobTitle}}',
        amount: 4500,
        currency: business.currency,
        stageLabel: `Day ${currentStep.dayOffset} follow-up`,
        dayOffset: currentStep.dayOffset,
        tone: currentStep.tone,
      });
      updateCurrentStep({
        subjectTemplate: res.subject,
        bodyTemplate: res.body.replace('$4,500', '{{amount}}'),
        approvedByOwner: false,
      });
      setNotice({
        tone: 'info',
        text: 'Gemini updated this template draft. Review the wording and re-check the approval box before saving.',
      });
    } catch (err) {
      setNotice({ tone: 'error', text: err instanceof Error ? err.message : 'Unable to generate template.' });
    } finally {
      setGenerating(false);
    }
  };

  const handleRunScheduler = async () => {
    setRunningScheduler(true);
    setNotice(null);
    try {
      const scheduled = messages.filter((m) => m.deliveryStatus === 'scheduled');
      const candidates = scheduled.map((m) => {
        const q = quotations.find((item) => item.quotationId === m.quotationId);
        return {
          messageId: m.messageId,
          quotationId: m.quotationId,
          to: m.customerEmail,
          subject: m.subject,
          body: m.body,
          scheduledFor: m.scheduledFor,
          idempotencyKey: m.idempotencyKey,
          quotationStatus: q?.status || 'Sent',
          automationStatus: q?.automationStatus || 'paused',
          approvedByOwner: m.approvedByOwner,
        };
      });

      const res = await runSchedulerApi({
        timezone: business.timezone,
        businessAutomationEnabled: business.automationEnabled,
        sequenceActive: active,
        autoSendEnabled: autoSend,
        stopOnReply,
        replyTo: business.email,
        candidates,
      });

      let sentCount = 0;
      let needsConfigCount = 0;
      let skippedCount = 0;

      for (const out of res.outcomes) {
        if (out.action === 'sent') {
          sentCount += 1;
          const m = messages.find((item) => item.messageId === out.messageId);
          const q = quotations.find((item) => item.quotationId === out.quotationId);
          if (m && q) {
            await recordFollowupDispatch({
              uid,
              businessId: business.businessId,
              actorEmail,
              quotation: q,
              messageId: m.messageId,
              stepNumber: m.stepNumber,
              dayOffset: m.dayOffset,
              tone: m.tone,
              subject: m.subject,
              body: m.body,
              channel: 'email',
              deliveryStatus: 'sent',
              aiGenerated: m.aiGenerated,
            });
          }
        } else if (out.action === 'needs_email_config') {
          needsConfigCount += 1;
        } else {
          skippedCount += 1;
        }
      }

      if (needsConfigCount > 0 && !res.emailConfigured) {
        setNotice({
          tone: 'warning',
          text: `${needsConfigCount} due follow-up(s) passed safety checks, waiting for RESEND_API_KEY and RESEND_FROM_EMAIL configuration on the server. ${skippedCount} skipped.`,
        });
      } else {
        setNotice({
          tone: 'success',
          text: `Scheduler check complete (${res.today}, ${res.timezone}): ${sentCount} sent, ${skippedCount} skipped safely.`,
        });
      }
      await onReload();
    } catch (err) {
      setNotice({ tone: 'error', text: err instanceof Error ? err.message : 'Scheduler check failed.' });
    } finally {
      setRunningScheduler(false);
    }
  };

  return (
    <div className="space-y-6">
      {notice && <NoticeBanner tone={notice.tone} message={notice.text} onDismiss={() => setNotice(null)} />}

      {!integrations.resend && (
        <NoticeBanner
          tone="info"
          message="Live automated email sending requires RESEND_API_KEY and RESEND_FROM_EMAIL in Settings > Secrets. Unattended background cron execution outside this session requires CRON_SECRET and a scheduled HTTP trigger."
        />
      )}

      {/* Automation Controls Bar */}
      <div className="bg-[#FBFCFA] border border-[#DFE4E0] rounded-lg p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        <div className="space-y-3">
          <h2 className="text-base font-semibold text-[#1C2420]">Automation safety controls</h2>
          <div className="flex flex-wrap gap-5 text-sm">
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={autoSend}
                onChange={(e) => setAutoSend(e.target.checked)}
                className="w-4 h-4 accent-[#1C4430]"
              />
              <span>Enable automatic sending (approved templates only)</span>
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={stopOnReply}
                onChange={(e) => setStopOnReply(e.target.checked)}
                className="w-4 h-4 accent-[#1C4430]"
              />
              <span>Pause when customer replies</span>
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={stopOnOutcome}
                onChange={(e) => setStopOnOutcome(e.target.checked)}
                className="w-4 h-4 accent-[#1C4430]"
              />
              <span>Stop when Won / Lost</span>
            </label>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void handleRunScheduler()}
            disabled={runningScheduler}
            className={secondaryBtnClass}
          >
            <Play className="w-4 h-4" />
            {runningScheduler ? 'Checking…' : 'Run scheduler check'}
          </button>
          <button
            type="button"
            onClick={() => void handleSave()}
            disabled={saving}
            className={primaryBtnClass}
          >
            <Save className="w-4 h-4" />
            {saving ? 'Saving…' : 'Save sequence'}
          </button>
        </div>
      </div>

      {/* Sequence Builder: Timeline + Editor */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-4 space-y-2.5">
          {steps.map((s, idx) => (
            <button
              key={s.stepNumber}
              type="button"
              onClick={() => setSelectedStepIdx(idx)}
              className={`w-full text-left p-4 rounded-lg border transition-colors cursor-pointer ${
                selectedStepIdx === idx
                  ? 'bg-[#F1F5F2] border-[#1C4430]'
                  : 'bg-[#FBFCFA] border-[#DFE4E0] hover:border-[#9EB0A5]'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-xs font-medium text-[#1C4430]">Day {s.dayOffset}</span>
                <span className="text-xs text-[#526058]">
                  {s.enabled ? (s.approvedByOwner ? 'Approved' : 'Needs approval') : 'Disabled'}
                </span>
              </div>
              <p className="text-sm font-medium text-[#1C2420] mt-1">{s.label}</p>
            </button>
          ))}
        </div>

        {currentStep && (
          <div className="lg:col-span-8 bg-[#FBFCFA] border border-[#DFE4E0] rounded-lg p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#DFE4E0]">
              <h3 className="text-base font-semibold text-[#1C2420]">Edit step {currentStep.stepNumber}</h3>
              <button
                type="button"
                onClick={() => void handleAiRewriteTemplate()}
                disabled={generating}
                className={secondaryBtnClass}
              >
                <Sparkles className="w-4 h-4 text-[#1C4430]" />
                {generating ? 'Drafting…' : 'Draft template with Gemini'}
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className={labelClass} htmlFor="seq-day">Days after quote sent</label>
                <input
                  id="seq-day"
                  type="number"
                  min={1}
                  max={90}
                  className={`${inputClass} font-mono tabular-nums`}
                  value={currentStep.dayOffset}
                  onChange={(e) => {
                    const days = Math.max(1, Math.min(90, Number(e.target.value) || 1));
                    updateCurrentStep({ dayOffset: days, label: `Day ${days}: Follow-up #${currentStep.stepNumber}` });
                  }}
                />
              </div>
              <div>
                <label className={labelClass} htmlFor="seq-tone">Tone</label>
                <select
                  id="seq-tone"
                  className={inputClass}
                  value={currentStep.tone}
                  onChange={(e) => updateCurrentStep({ tone: e.target.value as FollowupTone })}
                >
                  <option value="friendly">Friendly & conversational</option>
                  <option value="professional">Professional</option>
                  <option value="persuasive">Persuasive, not pushy</option>
                </select>
              </div>
              <div className="flex items-end">
                <label className="min-h-[44px] w-full flex items-center gap-2 px-3 border border-[#DFE4E0] rounded-md bg-[#F6F7F5] text-sm cursor-pointer">
                  <input
                    type="checkbox"
                    checked={currentStep.enabled}
                    onChange={(e) => updateCurrentStep({ enabled: e.target.checked })}
                    className="w-4 h-4 accent-[#1C4430]"
                  />
                  Step enabled
                </label>
              </div>
            </div>

            <div>
              <label className={labelClass} htmlFor="seq-subj">Subject template</label>
              <input
                id="seq-subj"
                className={inputClass}
                value={currentStep.subjectTemplate}
                onChange={(e) => updateCurrentStep({ subjectTemplate: e.target.value, approvedByOwner: false })}
                maxLength={200}
              />
            </div>

            <div>
              <label className={labelClass} htmlFor="seq-body">Message template</label>
              <textarea
                id="seq-body"
                rows={5}
                className={`${inputClass} min-h-[140px] leading-relaxed`}
                value={currentStep.bodyTemplate}
                onChange={(e) => updateCurrentStep({ bodyTemplate: e.target.value, approvedByOwner: false })}
                maxLength={3500}
              />
              <p className="text-xs text-[#526058] mt-1">
                Available variables: {'{{customerName}}'}, {'{{jobTitle}}'}, {'{{amount}}'}
              </p>
            </div>

            <label className="flex items-start gap-2.5 p-3.5 rounded-md bg-[#F6F7F5] border border-[#DFE4E0] text-sm cursor-pointer">
              <input
                type="checkbox"
                checked={currentStep.approvedByOwner}
                onChange={(e) => updateCurrentStep({ approvedByOwner: e.target.checked })}
                className="mt-0.5 w-4 h-4 accent-[#1C4430]"
              />
              <span>I approve this template for automatic scheduling and delivery.</span>
            </label>
          </div>
        )}
      </div>

      {/* Delivery History */}
      <section className="bg-[#FBFCFA] border border-[#DFE4E0] rounded-lg overflow-hidden">
        <div className="px-6 py-4 border-b border-[#DFE4E0]">
          <h3 className="text-base font-semibold text-[#1C2420]">Delivery history & scheduled queue</h3>
        </div>
        {messages.length === 0 ? (
          <div className="p-6 text-sm text-[#526058]">
            Scheduled follow-ups and delivery logs will appear here once you add quotations.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-[#DFE4E0] bg-[#F6F7F5] text-xs font-medium text-[#526058]">
                  <th className="px-4 py-3">Customer</th>
                  <th className="px-4 py-3">Job</th>
                  <th className="px-4 py-3">Step</th>
                  <th className="px-4 py-3">Scheduled</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Channel</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#DFE4E0]">
                {messages.map((m) => (
                  <tr key={m.messageId}>
                    <td className="px-4 py-3 font-medium text-[#1C2420] whitespace-nowrap">{m.customerName}</td>
                    <td className="px-4 py-3 text-[#526058] max-w-[220px] truncate">{m.jobTitle}</td>
                    <td className="px-4 py-3 font-mono tabular-nums text-xs text-[#526058]">Day {m.dayOffset}</td>
                    <td className="px-4 py-3 font-mono tabular-nums text-xs text-[#526058] whitespace-nowrap">
                      {formatShortDate(m.scheduledFor)}
                    </td>
                    <td className="px-4 py-3 text-xs capitalize text-[#1C2420]">
                      {m.deliveryStatus.replace('_', ' ')}
                    </td>
                    <td className="px-4 py-3 text-xs text-[#526058]">
                      {m.channel === 'manual_log' ? 'Manual log' : 'Email'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
