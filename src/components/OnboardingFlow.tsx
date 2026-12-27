import { useState } from 'react';
import { ArrowLeft, ArrowRight, Check, Sparkles } from 'lucide-react';
import { BUSINESS_CATEGORIES, EMAIL_PATTERN, US_TIMEZONES, todayInTimezone } from '../lib/validation';
import { generateFollowupApi } from '../lib/api';
import { completeOnboarding } from '../lib/firestoreService';
import { NoticeBanner, inputClass, labelClass, primaryBtnClass, secondaryBtnClass } from './ui';
import type { BusinessCategory, FollowupTone, IntegrationStatus } from '../types';

const STEP_LABELS = [
  'Business name',
  'Category',
  'Business email',
  'Time zone',
  'Follow-up pace',
  'First quotation',
  'Preview message',
  'Activate & finish',
];

export function OnboardingFlow({
  uid,
  userEmail,
  integrations,
  onCompleted,
}: {
  uid: string;
  userEmail: string;
  integrations: IntegrationStatus;
  onCompleted: (businessId: string) => Promise<void>;
}) {
  const [step, setStep] = useState(1);
  const [businessName, setBusinessName] = useState('');
  const [category, setCategory] = useState<BusinessCategory>('HVAC');
  const [businessEmail, setBusinessEmail] = useState(userEmail);
  const [timezone, setTimezone] = useState('America/New_York');
  const [intervals, setIntervals] = useState<[number, number, number]>([2, 5, 10]);
  const [defaultTone, setDefaultTone] = useState<FollowupTone>('friendly');

  const [addFirstQuote, setAddFirstQuote] = useState(true);
  const [customerName, setCustomerName] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [jobTitle, setJobTitle] = useState('');
  const [amount, setAmount] = useState('4500');
  const [description, setDescription] = useState('');
  const [quoteDate, setQuoteDate] = useState(todayInTimezone('America/New_York'));
  const [expirationDate, setExpirationDate] = useState('');

  const [previewSubject, setPreviewSubject] = useState('');
  const [previewBody, setPreviewBody] = useState('');
  const [generating, setGenerating] = useState(false);

  const [approveTemplates, setApproveTemplates] = useState(false);
  const [activateAutomation, setActivateAutomation] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const canProceed = () => {
    setError(null);
    if (step === 1 && !businessName.trim()) {
      setError('Enter your business name to continue.');
      return false;
    }
    if (step === 3 && !EMAIL_PATTERN.test(businessEmail.trim())) {
      setError('Enter a valid business email address.');
      return false;
    }
    if (step === 6 && addFirstQuote) {
      if (!customerName.trim() || !EMAIL_PATTERN.test(customerEmail.trim()) || !jobTitle.trim()) {
        setError('Complete customer name, valid email, and job title—or skip adding a first quotation.');
        return false;
      }
      if (Number(amount) <= 0 || Number.isNaN(Number(amount))) {
        setError('Enter a quotation amount greater than zero.');
        return false;
      }
    }
    return true;
  };

  const handleGeneratePreview = async () => {
    setError(null);
    setGenerating(true);
    try {
      const targetName = addFirstQuote && customerName.trim() ? customerName.trim() : 'John Miller';
      const targetService =
        addFirstQuote && jobTitle.trim()
          ? `${jobTitle.trim()}${description.trim() ? ` — ${description.trim()}` : ''}`
          : `${category} service estimate`;
      const targetAmount = addFirstQuote && Number(amount) > 0 ? Number(amount) : 4500;

      const res = await generateFollowupApi({
        customerName: targetName,
        businessName: businessName.trim() || 'Your Business',
        businessCategory: category,
        serviceDescription: targetService,
        amount: targetAmount,
        currency: 'USD',
        stageLabel: `Day ${intervals[0]} check-in`,
        dayOffset: intervals[0],
        tone: defaultTone,
      });
      setPreviewSubject(res.subject);
      setPreviewBody(res.body);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to generate AI preview right now.');
    } finally {
      setGenerating(false);
    }
  };

  const handleNext = () => {
    if (!canProceed()) return;
    if (step === 6 && !previewBody) {
      setPreviewSubject(`Checking in on your ${jobTitle.trim() || `${category} estimate`}`);
      setPreviewBody(
        `Hi ${(customerName.trim() || 'there').split(' ')[0]},\n\nJust checking in to see if you had a chance to review the ${jobTitle.trim() || `${category} estimate`}. Happy to answer any questions or clarify anything before you decide.\n\nThanks,\n${businessName.trim()}`,
      );
    }
    setStep((s) => Math.min(8, s + 1));
  };

  const handleFinish = async () => {
    setError(null);
    setSaving(true);
    try {
      const result = await completeOnboarding({
        uid,
        userEmail,
        businessName: businessName.trim(),
        category,
        businessEmail: businessEmail.trim(),
        timezone,
        intervals,
        defaultTone,
        firstQuote: addFirstQuote && customerName.trim()
          ? {
              customerName: customerName.trim(),
              customerEmail: customerEmail.trim(),
              customerPhone: customerPhone.trim(),
              jobTitle: jobTitle.trim(),
              amount: Number(amount) || 0,
              description: description.trim(),
              quoteDate,
              expirationDate,
            }
          : undefined,
        activateAutomation: activateAutomation && approveTemplates,
        approveDefaultTemplates: approveTemplates,
      });
      await onCompleted(result.businessId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not finish setup. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F6F7F5] flex flex-col">
      <header className="border-b border-[#DFE4E0] bg-[#FBFCFA]">
        <div className="max-w-3xl mx-auto px-6 h-16 flex items-center justify-between">
          <span className="text-lg font-bold tracking-tight text-[#1C4430]">InTracker</span>
          <span className="text-xs text-[#526058] font-mono tabular-nums">
            Step {step} of 8 · {STEP_LABELS[step - 1]}
          </span>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center p-6">
        <div className="w-full max-w-2xl bg-[#FBFCFA] border border-[#DFE4E0] rounded-lg p-6 sm:p-8">
          {/* Progress hairline */}
          <div className="w-full h-1 bg-[#E5ECE8] rounded-full overflow-hidden mb-8">
            <div
              className="h-full bg-[#1C4430] transition-all duration-200"
              style={{ width: `${(step / 8) * 100}%` }}
            />
          </div>

          {error && (
            <div className="mb-6">
              <NoticeBanner tone="error" message={error} onDismiss={() => setError(null)} />
            </div>
          )}

          {step === 1 && (
            <div className="space-y-4">
              <h1 className="text-2xl font-semibold text-[#1C2420]">What's your business name?</h1>
              <p className="text-sm text-[#526058]">This appears as the sign-off in your customer follow-up messages.</p>
              <div className="pt-2">
                <label className={labelClass} htmlFor="ob-biz-name">Business name</label>
                <input
                  id="ob-biz-name"
                  className={inputClass}
                  placeholder="e.g., Summit Valley HVAC"
                  value={businessName}
                  onChange={(e) => setBusinessName(e.target.value)}
                  maxLength={140}
                  autoFocus
                />
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-4">
              <h1 className="text-2xl font-semibold text-[#1C2420]">What type of work do you do?</h1>
              <p className="text-sm text-[#526058]">Helps tailor follow-up message wording to your trade.</p>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 pt-2">
                {BUSINESS_CATEGORIES.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCategory(cat)}
                    className={`min-h-[48px] px-4 py-2 text-sm font-medium rounded-md border text-left transition-colors cursor-pointer ${
                      category === cat
                        ? 'bg-[#1C4430] text-[#F6F7F5] border-[#1C4430]'
                        : 'bg-[#F6F7F5] text-[#1C2420] border-[#DFE4E0] hover:bg-[#E5ECE8]'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-4">
              <h1 className="text-2xl font-semibold text-[#1C2420]">Where should customer replies go?</h1>
              <p className="text-sm text-[#526058]">Used as the reply-to email address on your estimate follow-ups.</p>
              <div className="pt-2">
                <label className={labelClass} htmlFor="ob-email">Business email</label>
                <input
                  id="ob-email"
                  type="email"
                  className={inputClass}
                  placeholder="estimates@yourbusiness.com"
                  value={businessEmail}
                  onChange={(e) => setBusinessEmail(e.target.value)}
                  maxLength={254}
                />
              </div>
            </div>
          )}

          {step === 4 && (
            <div className="space-y-4">
              <h1 className="text-2xl font-semibold text-[#1C2420]">Select your business time zone</h1>
              <p className="text-sm text-[#526058]">Ensures follow-up reminders line up with local business days.</p>
              <div className="pt-2">
                <label className={labelClass} htmlFor="ob-tz">Time zone</label>
                <select
                  id="ob-tz"
                  className={inputClass}
                  value={timezone}
                  onChange={(e) => setTimezone(e.target.value)}
                >
                  {US_TIMEZONES.map((tz) => (
                    <option key={tz} value={tz}>{tz.replace('America/', '').replace('Pacific/', '').replace('_', ' ')} ({tz})</option>
                  ))}
                </select>
              </div>
            </div>
          )}

          {step === 5 && (
            <div className="space-y-5">
              <div>
                <h1 className="text-2xl font-semibold text-[#1C2420]">Choose your default follow-up pace</h1>
                <p className="text-sm text-[#526058] mt-1">Days after sending a quotation. You can customize templates anytime.</p>
              </div>
              <div className="grid grid-cols-3 gap-4">
                {[0, 1, 2].map((i) => (
                  <div key={i}>
                    <label className={labelClass} htmlFor={`ob-int-${i}`}>Follow-up {i + 1} (days)</label>
                    <input
                      id={`ob-int-${i}`}
                      type="number"
                      min={1}
                      max={60}
                      className={`${inputClass} font-mono tabular-nums`}
                      value={intervals[i]}
                      onChange={(e) => {
                        const val = Math.max(1, Math.min(60, Number(e.target.value) || 1));
                        const next = [...intervals] as [number, number, number];
                        next[i] = val;
                        setIntervals(next);
                      }}
                    />
                  </div>
                ))}
              </div>
              <div>
                <label className={labelClass}>Default message tone</label>
                <div className="flex flex-wrap gap-2">
                  {(['friendly', 'professional', 'persuasive'] as FollowupTone[]).map((tone) => (
                    <button
                      key={tone}
                      type="button"
                      onClick={() => setDefaultTone(tone)}
                      className={`min-h-[44px] px-4 py-2 text-sm font-medium rounded-md border transition-colors cursor-pointer ${
                        defaultTone === tone
                          ? 'bg-[#1C4430] text-[#F6F7F5] border-[#1C4430]'
                          : 'bg-[#F6F7F5] text-[#1C2420] border-[#DFE4E0] hover:bg-[#E5ECE8]'
                      }`}
                    >
                      {tone === 'friendly' ? 'Friendly' : tone === 'professional' ? 'Professional' : 'Persuasive'}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {step === 6 && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h1 className="text-2xl font-semibold text-[#1C2420]">Add your first quotation</h1>
                <button
                  type="button"
                  onClick={() => setAddFirstQuote(!addFirstQuote)}
                  className="text-xs font-medium text-[#1C4430] underline underline-offset-4 cursor-pointer"
                >
                  {addFirstQuote ? 'Skip for now' : 'Add a quotation'}
                </button>
              </div>
              {addFirstQuote ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
                  <div>
                    <label className={labelClass} htmlFor="ob-cname">Customer name</label>
                    <input id="ob-cname" className={inputClass} value={customerName} onChange={(e) => setCustomerName(e.target.value)} placeholder="John Miller" maxLength={120} />
                  </div>
                  <div>
                    <label className={labelClass} htmlFor="ob-cemail">Customer email</label>
                    <input id="ob-cemail" type="email" className={inputClass} value={customerEmail} onChange={(e) => setCustomerEmail(e.target.value)} placeholder="john@example.com" maxLength={254} />
                  </div>
                  <div>
                    <label className={labelClass} htmlFor="ob-cphone">Phone (optional)</label>
                    <input id="ob-cphone" className={inputClass} value={customerPhone} onChange={(e) => setCustomerPhone(e.target.value)} placeholder="(512) 555-0148" maxLength={40} />
                  </div>
                  <div>
                    <label className={labelClass} htmlFor="ob-amount">Quotation amount (USD)</label>
                    <input id="ob-amount" type="number" min={0} className={`${inputClass} font-mono tabular-nums`} value={amount} onChange={(e) => setAmount(e.target.value)} />
                  </div>
                  <div className="sm:col-span-2">
                    <label className={labelClass} htmlFor="ob-job">Job title or service description</label>
                    <input id="ob-job" className={inputClass} value={jobTitle} onChange={(e) => setJobTitle(e.target.value)} placeholder="e.g., HVAC installation" maxLength={160} />
                  </div>
                  <div>
                    <label className={labelClass} htmlFor="ob-qdate">Quote date</label>
                    <input id="ob-qdate" type="date" className={inputClass} value={quoteDate} onChange={(e) => setQuoteDate(e.target.value)} />
                  </div>
                  <div>
                    <label className={labelClass} htmlFor="ob-edate">Expiration date (optional)</label>
                    <input id="ob-edate" type="date" className={inputClass} value={expirationDate} onChange={(e) => setExpirationDate(e.target.value)} />
                  </div>
                </div>
              ) : (
                <p className="text-sm text-[#526058] py-6">
                  No problem—you can add real quotations or load optional sample contractor data once you're inside the dashboard.
                </p>
              )}
            </div>
          )}

          {step === 7 && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h1 className="text-2xl font-semibold text-[#1C2420]">Preview your first follow-up</h1>
                  <p className="text-sm text-[#526058] mt-1">Review the draft or generate a tailored version with Gemini.</p>
                </div>
                <button
                  type="button"
                  onClick={handleGeneratePreview}
                  disabled={generating}
                  className={secondaryBtnClass}
                >
                  <Sparkles className="w-4 h-4 text-[#1C4430]" />
                  {generating ? 'Drafting…' : 'Draft with AI'}
                </button>
              </div>
              <div className="bg-[#F6F7F5] border border-[#DFE4E0] rounded-lg p-5 space-y-3">
                <p className="text-xs text-[#526058]">
                  Scheduled for Day {intervals[0]} · Tone: {defaultTone}
                </p>
                <p className="text-sm font-semibold text-[#1C2420]">Subject: {previewSubject}</p>
                <p className="text-sm text-[#1C2420]/90 whitespace-pre-line leading-relaxed">{previewBody}</p>
              </div>
            </div>
          )}

          {step === 8 && (
            <div className="space-y-5">
              <div>
                <h1 className="text-2xl font-semibold text-[#1C2420]">Confirm automation consent</h1>
                <p className="text-sm text-[#526058] mt-1">
                  InTracker never sends messages automatically without your explicit approval.
                </p>
              </div>

              {!integrations.resend && (
                <NoticeBanner
                  tone="warning"
                  message="Email delivery credentials (RESEND_API_KEY and RESEND_FROM_EMAIL) are not yet configured on the server. You can finish setup now and track or copy follow-ups manually until email delivery is connected."
                />
              )}

              <label className="flex items-start gap-3 p-4 border border-[#DFE4E0] rounded-md bg-[#F6F7F5] cursor-pointer">
                <input
                  type="checkbox"
                  checked={approveTemplates}
                  onChange={(e) => {
                    setApproveTemplates(e.target.checked);
                    if (!e.target.checked) setActivateAutomation(false);
                  }}
                  className="mt-1 w-4 h-4 accent-[#1C4430]"
                />
                <span className="text-sm text-[#1C2420]">
                  I have reviewed and approve the initial Day {intervals[0]}, Day {intervals[1]}, and Day {intervals[2]} follow-up message templates.
                </span>
              </label>

              <label className={`flex items-start gap-3 p-4 border border-[#DFE4E0] rounded-md bg-[#F6F7F5] ${approveTemplates ? 'cursor-pointer' : 'opacity-60 cursor-not-allowed'}`}>
                <input
                  type="checkbox"
                  checked={activateAutomation}
                  disabled={!approveTemplates}
                  onChange={(e) => setActivateAutomation(e.target.checked)}
                  className="mt-1 w-4 h-4 accent-[#1C4430]"
                />
                <span className="text-sm text-[#1C2420]">
                  Enable automatic follow-up sending when transactional email delivery is connected (pauses automatically on customer reply or Won/Lost).
                </span>
              </label>
            </div>
          )}

          {/* Navigation Controls */}
          <div className="mt-8 pt-6 border-t border-[#DFE4E0] flex items-center justify-between gap-4">
            <button
              type="button"
              onClick={() => {
                setError(null);
                setStep((s) => Math.max(1, s - 1));
              }}
              disabled={step === 1 || saving}
              className={secondaryBtnClass}
            >
              <ArrowLeft className="w-4 h-4" />
              Back
            </button>

            {step < 8 ? (
              <button type="button" onClick={handleNext} className={primaryBtnClass}>
                Continue
                <ArrowRight className="w-4 h-4" />
              </button>
            ) : (
              <button type="button" onClick={handleFinish} disabled={saving} className={primaryBtnClass}>
                <Check className="w-4 h-4" />
                {saving ? 'Creating workspace…' : 'Open Dashboard'}
              </button>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
