import { useState } from 'react';
import { ArrowRight, ChevronDown, Check } from 'lucide-react';
import { SafeImage, primaryBtnClass, secondaryBtnClass } from './ui';
import type { FollowupTone } from '../types';

const HERO_IMG = '/src/assets/images/hero_contractor_office_1798381410319.jpg';
const HVAC_IMG = '/src/assets/images/contractor_hvac_service_1798381410263.jpg';
const RENO_IMG = '/src/assets/images/contractor_home_renovation_1798381411459.jpg';

const SAMPLE_TONE_COPY: Record<FollowupTone, { subject: string; body: string }> = {
  friendly: {
    subject: 'Checking in on your HVAC installation estimate',
    body: 'Hi John, just checking in to see if you had a chance to review the HVAC installation estimate ($4,500). Happy to answer any questions or clarify anything before you decide. Thanks!',
  },
  professional: {
    subject: 'Follow-up: HVAC installation quotation ($4,500)',
    body: 'Hi John, I wanted to follow up on the HVAC installation estimate we sent over on Tuesday for $4,500. Please let me know if you have any questions about the scope of work or would like to discuss next steps.',
  },
  persuasive: {
    subject: 'Any questions holding up your HVAC estimate?',
    body: "Hi John, homeowners often tell us the hardest part is comparing what's included in each quote. I'm glad to walk through our $4,500 HVAC installation estimate line by line whenever you're ready.",
  },
};

const FAQS = [
  {
    q: 'Will InTracker ever email a customer without my approval?',
    a: 'No. Automatic sending starts turned off. You must explicitly enable automation, connect email delivery credentials, and approve each message template before any automated email goes out.',
  },
  {
    q: 'What happens when a homeowner replies to my estimate?',
    a: 'Future scheduled follow-ups pause immediately so you never send an awkward reminder after a customer writes back. The estimate moves to Customer replied for your review.',
  },
  {
    q: 'Does it work if I do not connect automated email yet?',
    a: 'Yes. You can track quotations, draft personalized follow-ups with AI, copy or log messages manually, record customer replies, and track won revenue right away.',
  },
  {
    q: 'How does revenue recovery attribution work?',
    a: 'InTracker keeps numbers honest. It separates total won revenue from direct same-day approvals and follow-up-assisted wins, so you see which jobs actually had follow-up touches before closing.',
  },
  {
    q: 'Can I upload my existing estimate PDFs?',
    a: 'Yes. You can attach PDF estimates up to 5 MB to any quotation record, validated for file type and header integrity before saving.',
  },
];

export function LandingPage({
  onStartAuth,
  authLoading,
  authError,
}: {
  onStartAuth: () => void;
  authLoading: boolean;
  authError: string | null;
}) {
  const [previewTab, setPreviewTab] = useState<'pipeline' | 'sequence' | 'revenue'>('pipeline');
  const [demoTone, setDemoTone] = useState<FollowupTone>('friendly');
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  return (
    <div className="min-h-screen bg-[#F6F7F5] text-[#1C2420]">
      {/* Strict 3-zone Top Bar Contract */}
      <header className="sticky top-0 z-30 bg-[#F6F7F5]/95 border-b border-[#DFE4E0]">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <a href="#top" className="text-lg font-bold tracking-tight text-[#1C4430] whitespace-nowrap shrink-0">
            InTracker
          </a>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-[#526058]">
            <a href="#how-it-works" className="hover:text-[#1C2420] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0">
              How it works
            </a>
            <a href="#automation" className="hover:text-[#1C2420] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0">
              Automation
            </a>
            <a href="#pricing" className="hover:text-[#1C2420] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0">
              Pricing
            </a>
            <a href="#faq" className="hover:text-[#1C2420] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0">
              FAQ
            </a>
          </nav>

          <button
            type="button"
            onClick={onStartAuth}
            disabled={authLoading}
            className={primaryBtnClass}
          >
            {authLoading ? 'Signing in…' : 'Start Free'}
          </button>
        </div>
      </header>

      <main id="top">
        {authError && (
          <div className="max-w-7xl mx-auto px-6 pt-4">
            <div className="px-4 py-3 text-sm bg-[#FBF0F0] border border-[#E3BABA] text-[#7F2424] rounded-md">
              {authError}
            </div>
          </div>
        )}

        {/* 1. Hero Section */}
        <section className="max-w-7xl mx-auto px-6 pt-14 pb-16 lg:pt-20 lg:pb-24">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-center">
              <p className="text-xs font-medium text-[#526058] mb-4">
                Built for US plumbing, HVAC, roofing, electrical, and renovation teams
              </p>
              <h1
                className="font-semibold tracking-tight text-[#1C2420] leading-[1.08] mb-6"
                style={{ fontSize: 'clamp(2.25rem, 4vw, 3.5rem)', textWrap: 'balance' }}
              >
                Stop Losing Jobs to Forgotten Follow-Ups.
              </h1>
              <p className="text-base md:text-lg text-[#526058] leading-relaxed max-w-xl mb-8">
                InTracker automatically follows up on your outstanding estimates, keeps opportunities moving, and helps you win more of the jobs you've already quoted.
              </p>
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={onStartAuth}
                  disabled={authLoading}
                  className={primaryBtnClass}
                >
                  {authLoading ? 'Connecting Google…' : 'Start Free'}
                  <ArrowRight className="w-4 h-4" />
                </button>
                <a href="#how-it-works" className={secondaryBtnClass}>
                  See How It Works
                </a>
              </div>
              <p className="text-xs text-[#526058] mt-5">
                Free for up to 5 active quotations · No credit card required · Sign in with Google
              </p>
            </div>

            <div className="lg:col-span-6">
              <div className="h-full min-h-[280px] lg:min-h-[420px] rounded-lg overflow-hidden border border-[#DFE4E0] bg-[#E5ECE8]">
                <SafeImage
                  src={HERO_IMG}
                  alt="Service business owner reviewing pending job estimates at an office desk"
                  fallbackTitle="InTracker Workspace"
                  className="w-full h-full object-cover"
                />
              </div>
            </div>
          </div>
        </section>

        {/* 2. Problem Explanation */}
        <section className="border-y border-[#DFE4E0] bg-[#FBFCFA]">
          <div className="max-w-7xl mx-auto px-6 py-16 lg:py-20">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
              <div className="lg:col-span-5">
                <h2 className="text-2xl md:text-3xl font-semibold tracking-tight text-[#1C2420]" style={{ textWrap: 'balance' }}>
                  Most lost jobs aren't rejected on price. They just go quiet.
                </h2>
              </div>
              <div className="lg:col-span-7 space-y-5 text-[15px] leading-relaxed text-[#526058]">
                <p>
                  You inspect the job site, write a fair estimate, and email it out. Then three emergency calls come in, the crew needs parts, and two weeks slip by.
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 pt-4 border-t border-[#DFE4E0]">
                  <div>
                    <p className="font-mono tabular-nums text-lg font-semibold text-[#1C2420]">Day 0</p>
                    <p className="text-sm text-[#526058] mt-1">Estimate sent from the truck or office between jobs.</p>
                  </div>
                  <div>
                    <p className="font-mono tabular-nums text-lg font-semibold text-[#1C2420]">Day 5</p>
                    <p className="text-sm text-[#526058] mt-1">Homeowner gets busy or has one unanswered question.</p>
                  </div>
                  <div>
                    <p className="font-mono tabular-nums text-lg font-semibold text-[#1C2420]">Day 14</p>
                    <p className="text-sm text-[#526058] mt-1">The competitor who sent a quick check-in books the work.</p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 3. How InTracker Works */}
        <section id="how-it-works" className="max-w-7xl mx-auto px-6 py-16 lg:py-24">
          <div className="max-w-2xl mb-12">
            <h2 className="text-2xl md:text-3xl font-semibold tracking-tight text-[#1C2420]">
              How InTracker works
            </h2>
            <p className="text-[15px] text-[#526058] mt-3 leading-relaxed">
              Four practical steps built for busy owner-operators—without bloated CRM menus or team training.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-8 border-t border-[#DFE4E0] pt-10">
            {[
              {
                num: '01.',
                title: 'Log the quotation',
                desc: 'Add customer contact details, job description, quote amount, expiration date, and optional PDF estimate.',
              },
              {
                num: '02.',
                title: 'Set your follow-up pace',
                desc: 'Start with Day 2, Day 5, and Day 10 reminders. Edit wording, pause anytime, or disable individual steps.',
              },
              {
                num: '03.',
                title: 'Review & approve drafts',
                desc: 'Generate concise check-in messages tailored to the job and tone. Nothing sends automatically until you approve it.',
              },
              {
                num: '04.',
                title: 'Pause on reply & track wins',
                desc: 'When a homeowner responds, follow-ups stop automatically. Won jobs show whether follow-up helped close the work.',
              },
            ].map((item) => (
              <div key={item.num} className="space-y-3">
                <p className="font-mono text-sm font-medium text-[#1C4430]">{item.num}</p>
                <h3 className="text-base font-semibold text-[#1C2420]">{item.title}</h3>
                <p className="text-sm text-[#526058] leading-relaxed">{item.desc}</p>
              </div>
            ))}
          </div>
        </section>

        {/* 4. Interactive Product Dashboard Preview */}
        <section className="max-w-7xl mx-auto px-6 pb-16 lg:pb-24">
          <div className="bg-[#FBFCFA] border border-[#DFE4E0] rounded-lg overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-4 px-6 py-4 border-b border-[#DFE4E0]">
              <div>
                <h2 className="text-base font-semibold text-[#1C2420]">Inside the InTracker dashboard</h2>
                <p className="text-xs text-[#526058] mt-0.5">Sample contractor workspace preview</p>
              </div>
              <div className="flex items-center gap-1 p-1 bg-[#F1F5F2] rounded-md border border-[#DFE4E0]">
                {(['pipeline', 'sequence', 'revenue'] as const).map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setPreviewTab(tab)}
                    className={`min-h-[36px] px-3 py-1.5 text-xs font-medium rounded-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      previewTab === tab
                        ? 'bg-[#FBFCFA] text-[#1C4430] border border-[#DFE4E0]'
                        : 'text-[#526058] hover:text-[#1C2420]'
                    }`}
                  >
                    {tab === 'pipeline' ? 'Quote Pipeline' : tab === 'sequence' ? 'Follow-up Queue' : 'Revenue Recovery'}
                  </button>
                ))}
              </div>
            </div>

            {previewTab === 'pipeline' && (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[#DFE4E0] text-xs font-medium text-[#526058]">
                      <th className="px-6 py-3">Customer</th>
                      <th className="px-6 py-3">Job description</th>
                      <th className="px-6 py-3 text-right">Amount</th>
                      <th className="px-6 py-3">Next follow-up</th>
                      <th className="px-6 py-3">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#DFE4E0] text-sm">
                    <tr>
                      <td className="px-6 py-3.5 font-medium text-[#1C2420]">John Miller</td>
                      <td className="px-6 py-3.5 text-[#526058]">HVAC condenser replacement</td>
                      <td className="px-6 py-3.5 text-right font-mono tabular-nums">$4,850</td>
                      <td className="px-6 py-3.5 text-[#526058]">Today (Day 2)</td>
                      <td className="px-6 py-3.5 text-[#9A5B06] font-medium">Follow-up due</td>
                    </tr>
                    <tr>
                      <td className="px-6 py-3.5 font-medium text-[#1C2420]">Sarah Jenkins</td>
                      <td className="px-6 py-3.5 text-[#526058]">Tankless water heater install</td>
                      <td className="px-6 py-3.5 text-right font-mono tabular-nums">$3,400</td>
                      <td className="px-6 py-3.5 text-[#526058]">Paused on reply</td>
                      <td className="px-6 py-3.5 text-[#1C4430] font-medium">Customer replied</td>
                    </tr>
                    <tr>
                      <td className="px-6 py-3.5 font-medium text-[#1C2420]">David Alvarez</td>
                      <td className="px-6 py-3.5 text-[#526058]">200A electrical panel upgrade</td>
                      <td className="px-6 py-3.5 text-right font-mono tabular-nums">$6,200</td>
                      <td className="px-6 py-3.5 text-[#526058]">Stopped</td>
                      <td className="px-6 py-3.5 text-[#1C4430] font-medium">Won</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            )}

            {previewTab === 'sequence' && (
              <div className="grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-[#DFE4E0]">
                {[
                  { day: 'Day 2', title: 'Friendly check-in', note: 'Confirm they received the estimate and welcome quick questions.' },
                  { day: 'Day 5', title: 'Value-focused follow-up', note: 'Offer to walk through scope details or clarify line items.' },
                  { day: 'Day 10', title: 'Final follow-up', note: 'Close the loop politely without pressure or fake urgency.' },
                ].map((s) => (
                  <div key={s.day} className="p-6 space-y-2">
                    <p className="font-mono text-xs font-medium text-[#1C4430]">{s.day}</p>
                    <h3 className="text-sm font-semibold text-[#1C2420]">{s.title}</h3>
                    <p className="text-sm text-[#526058] leading-relaxed">{s.note}</p>
                  </div>
                ))}
              </div>
            )}

            {previewTab === 'revenue' && (
              <div className="grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-[#DFE4E0]">
                <div className="p-6">
                  <p className="text-xs text-[#526058]">Total won revenue</p>
                  <p className="font-mono tabular-nums text-2xl font-semibold text-[#1C2420] mt-2">$14,850</p>
                  <p className="text-xs text-[#526058] mt-1">All closed-won estimates combined</p>
                </div>
                <div className="p-6">
                  <p className="text-xs text-[#526058]">Follow-up-assisted won</p>
                  <p className="font-mono tabular-nums text-2xl font-semibold text-[#1C4430] mt-2">$6,200</p>
                  <p className="text-xs text-[#526058] mt-1">Won after at least one tracked follow-up</p>
                </div>
                <div className="p-6">
                  <p className="text-xs text-[#526058]">Direct same-day wins</p>
                  <p className="font-mono tabular-nums text-2xl font-semibold text-[#1C2420] mt-2">$8,650</p>
                  <p className="text-xs text-[#526058] mt-1">Never misattributed to automation</p>
                </div>
              </div>
            )}
          </div>
        </section>

        {/* 5. Benefits for Contractors */}
        <section className="max-w-7xl mx-auto px-6 pb-16 lg:pb-24">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 items-stretch">
            <div className="bg-[#FBFCFA] border border-[#DFE4E0] rounded-lg overflow-hidden flex flex-col">
              <div className="h-56 sm:h-64 bg-[#E5ECE8] overflow-hidden">
                <SafeImage
                  src={HVAC_IMG}
                  alt="Residential HVAC heat pump installed outside a home"
                  fallbackTitle="HVAC & Plumbing Trades"
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="p-6 flex-1">
                <p className="text-xs text-[#526058] mb-2">HVAC · Plumbing · Electrical</p>
                <h3 className="text-lg font-semibold text-[#1C2420] mb-2">
                  Stay top of mind on high-ticket replacements
                </h3>
                <p className="text-sm text-[#526058] leading-relaxed">
                  Homeowners rarely say yes on the spot to a $4,000+ condenser, repipe, or panel upgrade. Calm, timely reminders bring estimates back to the top of their inbox when they're ready to decide.
                </p>
              </div>
            </div>

            <div className="bg-[#FBFCFA] border border-[#DFE4E0] rounded-lg overflow-hidden flex flex-col">
              <div className="h-56 sm:h-64 bg-[#E5ECE8] overflow-hidden">
                <SafeImage
                  src={RENO_IMG}
                  alt="Completed home kitchen renovation with muted sage cabinetry"
                  fallbackTitle="Roofing & Renovation"
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="p-6 flex-1">
                <p className="text-xs text-[#526058] mb-2">Roofing · Home Renovation · Remodeling</p>
                <h3 className="text-lg font-semibold text-[#1C2420] mb-2">
                  Track every quote without hiring a sales coordinator
                </h3>
                <p className="text-sm text-[#526058] leading-relaxed">
                  Keep quotes, PDFs, follow-up history, and customer replies in one calm list built for owners running 2–10 person crews—not full-time sales reps.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* 6. Follow-up Automation Demonstration */}
        <section id="automation" className="border-y border-[#DFE4E0] bg-[#FBFCFA]">
          <div className="max-w-7xl mx-auto px-6 py-16 lg:py-24">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
              <div className="lg:col-span-5">
                <h2 className="text-2xl md:text-3xl font-semibold tracking-tight text-[#1C2420]" style={{ textWrap: 'balance' }}>
                  Short, respectful messages that sound like your business
                </h2>
                <p className="text-[15px] text-[#526058] mt-3 leading-relaxed mb-6">
                  Pick the tone that fits your customers. AI drafting uses only the estimate facts you provide—never invented discounts, deadlines, or warranties.
                </p>
                <div className="flex flex-wrap gap-2">
                  {(['friendly', 'professional', 'persuasive'] as FollowupTone[]).map((tone) => (
                    <button
                      key={tone}
                      type="button"
                      onClick={() => setDemoTone(tone)}
                      className={`min-h-[40px] px-4 py-2 text-xs font-medium rounded-md border transition-colors cursor-pointer ${
                        demoTone === tone
                          ? 'bg-[#1C4430] text-[#F6F7F5] border-[#1C4430]'
                          : 'bg-[#F6F7F5] text-[#1C2420] border-[#DFE4E0] hover:bg-[#E5ECE8]'
                      }`}
                    >
                      {tone === 'friendly'
                        ? 'Friendly & conversational'
                        : tone === 'professional'
                          ? 'Professional'
                          : 'Persuasive, not pushy'}
                    </button>
                  ))}
                </div>
              </div>

              <div className="lg:col-span-7">
                <div className="bg-[#F6F7F5] border border-[#DFE4E0] rounded-lg p-6">
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-[#DFE4E0] text-xs text-[#526058]">
                    <span>To: john.miller@example.com</span>
                    <span className="font-mono">HVAC installation · $4,500 · Day 2</span>
                  </div>
                  <p className="text-sm font-semibold text-[#1C2420] mt-4">
                    Subject: {SAMPLE_TONE_COPY[demoTone].subject}
                  </p>
                  <p className="text-sm text-[#1C2420]/90 leading-relaxed mt-3 whitespace-pre-line">
                    {SAMPLE_TONE_COPY[demoTone].body}
                  </p>
                  <p className="text-xs text-[#526058] mt-5 pt-4 border-t border-[#DFE4E0]">
                    Example draft · Owner approval required before enabling automatic sending
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 7. Illustrative Revenue Recovery Example */}
        <section className="max-w-7xl mx-auto px-6 py-16 lg:py-24">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
            <div className="lg:col-span-6 space-y-4">
              <h2 className="text-2xl md:text-3xl font-semibold tracking-tight text-[#1C2420]">
                One recovered estimate can pay for years of software
              </h2>
              <p className="text-[15px] text-[#526058] leading-relaxed">
                This is an illustrative math example—not a guaranteed result. Every market and trade closes differently.
              </p>
            </div>
            <div className="lg:col-span-6 bg-[#FBFCFA] border border-[#DFE4E0] rounded-lg divide-y divide-[#DFE4E0]">
              <div className="flex items-center justify-between px-6 py-4 text-sm">
                <span className="text-[#526058]">Illustrative average residential estimate</span>
                <span className="font-mono tabular-nums font-medium text-[#1C2420]">$3,200</span>
              </div>
              <div className="flex items-center justify-between px-6 py-4 text-sm">
                <span className="text-[#526058]">InTracker Pro annual cost ($29 × 12)</span>
                <span className="font-mono tabular-nums font-medium text-[#1C2420]">$348</span>
              </div>
              <div className="flex items-center justify-between px-6 py-4 text-sm">
                <span className="text-[#1C2420] font-medium">Closing even 1 otherwise-forgotten job per year</span>
                <span className="font-mono tabular-nums font-semibold text-[#1C4430]">$3,200 gross revenue</span>
              </div>
            </div>
          </div>
        </section>

        {/* 8. Pricing */}
        <section id="pricing" className="border-t border-[#DFE4E0] bg-[#FBFCFA]">
          <div className="max-w-7xl mx-auto px-6 py-16 lg:py-24">
            <div className="max-w-2xl mb-12">
              <h2 className="text-2xl md:text-3xl font-semibold tracking-tight text-[#1C2420]">
                Straightforward pricing
              </h2>
              <p className="text-[15px] text-[#526058] mt-3">
                Start free while you evaluate the workflow. Upgrade when you need more active quotations or team access.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {[
                {
                  name: 'Free',
                  price: '$0',
                  cadence: 'forever',
                  audience: 'For trying the workflow',
                  features: ['Up to 5 active quotations', 'Manual follow-up tracking', 'Basic revenue dashboard'],
                  cta: 'Start Free',
                  highlighted: false,
                },
                {
                  name: 'Pro',
                  price: '$29',
                  cadence: 'per month',
                  audience: 'For owner-operated businesses',
                  features: [
                    'Unlimited active quotations (fair-use)',
                    'Automated email follow-ups (with Resend)',
                    'AI-generated follow-up drafts',
                    'Customer reply tracking & analytics',
                    'Reusable follow-up templates',
                  ],
                  cta: 'Start with Pro',
                  highlighted: true,
                },
                {
                  name: 'Team',
                  price: '$59',
                  cadence: 'per month',
                  audience: 'For 2–10 person service crews',
                  features: [
                    'Everything in Pro',
                    'Multiple team members',
                    'Shared quotation workspace',
                    'Team activity tracking',
                    'Detailed recovery reporting',
                  ],
                  cta: 'Start with Team',
                  highlighted: false,
                },
              ].map((tier) => (
                <div
                  key={tier.name}
                  className={`flex flex-col p-7 rounded-lg border ${
                    tier.highlighted
                      ? 'bg-[#F1F5F2] border-[#1C4430]'
                      : 'bg-[#F6F7F5] border-[#DFE4E0]'
                  }`}
                >
                  <p className="text-xs text-[#526058]">{tier.audience}</p>
                  <h3 className="text-xl font-semibold text-[#1C2420] mt-1">{tier.name}</h3>
                  <div className="mt-4 pb-5 border-b border-[#DFE4E0] flex items-baseline gap-1.5">
                    <span className="font-mono tabular-nums text-3xl font-semibold text-[#1C2420]">{tier.price}</span>
                    <span className="text-sm text-[#526058]">{tier.cadence}</span>
                  </div>
                  <ul className="space-y-3 py-6 flex-1 text-sm text-[#1C2420]">
                    {tier.features.map((feat) => (
                      <li key={feat} className="flex items-start gap-2.5">
                        <Check className="w-4 h-4 text-[#1C4430] shrink-0 mt-0.5" />
                        <span>{feat}</span>
                      </li>
                    ))}
                  </ul>
                  <button
                    type="button"
                    onClick={onStartAuth}
                    disabled={authLoading}
                    className={tier.highlighted ? primaryBtnClass : secondaryBtnClass}
                  >
                    {tier.cta}
                  </button>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* 9. FAQ */}
        <section id="faq" className="max-w-3xl mx-auto px-6 py-16 lg:py-24">
          <h2 className="text-2xl md:text-3xl font-semibold tracking-tight text-[#1C2420] mb-8">
            Frequently asked questions
          </h2>
          <div className="divide-y divide-[#DFE4E0] border-y border-[#DFE4E0]">
            {FAQS.map((item, idx) => {
              const isOpen = openFaq === idx;
              return (
                <div key={item.q}>
                  <button
                    type="button"
                    onClick={() => setOpenFaq(isOpen ? null : idx)}
                    className="w-full min-h-[56px] py-4 flex items-center justify-between gap-4 text-left text-sm md:text-base font-medium text-[#1C2420] cursor-pointer"
                  >
                    <span>{item.q}</span>
                    <ChevronDown
                      className={`w-4 h-4 text-[#526058] shrink-0 transition-transform ${
                        isOpen ? 'rotate-180' : ''
                      }`}
                    />
                  </button>
                  {isOpen && (
                    <p className="pb-5 text-sm text-[#526058] leading-relaxed">{item.a}</p>
                  )}
                </div>
              );
            })}
          </div>
        </section>

        {/* 10. Final CTA */}
        <section className="border-t border-[#DFE4E0] bg-[#163324] text-[#F6F7F5]">
          <div className="max-w-7xl mx-auto px-6 py-16 lg:py-20 flex flex-col md:flex-row items-start md:items-center justify-between gap-8">
            <div className="max-w-xl">
              <h2 className="text-2xl md:text-3xl font-semibold tracking-tight">
                Never let a quotation go cold.
              </h2>
              <p className="text-sm md:text-base text-[#D3DFD7] mt-2 leading-relaxed">
                Set up your business profile in under 5 minutes and start tracking every open estimate today.
              </p>
            </div>
            <button
              type="button"
              onClick={onStartAuth}
              disabled={authLoading}
              className="min-h-[44px] inline-flex items-center gap-2 px-6 py-3 text-sm font-medium bg-[#F6F7F5] text-[#163324] rounded-md hover:bg-[#E5ECE8] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {authLoading ? 'Signing in…' : 'Start Free'}
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </section>
      </main>

      <footer className="border-t border-[#DFE4E0] bg-[#F6F7F5]">
        <div className="max-w-7xl mx-auto px-6 py-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-[#526058]">
          <div>
            <span className="font-semibold text-[#1C4430]">InTracker</span>
            <span className="mx-2">·</span>
            <span>Never let a quotation go cold.</span>
          </div>
          <div className="flex items-center gap-6">
            <a href="#how-it-works" className="hover:text-[#1C2420]">How it works</a>
            <a href="#pricing" className="hover:text-[#1C2420]">Pricing</a>
            <a href="#faq" className="hover:text-[#1C2420]">FAQ</a>
            <span>© {new Date().getFullYear()} InTracker</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
