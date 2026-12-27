import { useMemo, useState } from 'react';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from 'recharts';
import { Trash2, UserPlus } from 'lucide-react';
import {
  BUSINESS_CATEGORIES,
  EMAIL_PATTERN,
  PLAN_LIMITS,
  US_TIMEZONES,
  formatCurrency,
} from '../lib/validation';
import { startCheckoutApi } from '../lib/api';
import {
  addTeamMember,
  removeTeamMember,
  updateBusinessSettings,
  updateSubscriptionPlan,
} from '../lib/firestoreService';
import { NoticeBanner, inputClass, labelClass, primaryBtnClass, secondaryBtnClass } from './ui';
import type {
  ActivityLog,
  Business,
  BusinessCategory,
  BusinessMember,
  ConversationMessage,
  FollowupMessage,
  FollowupTone,
  IntegrationStatus,
  Quotation,
  Subscription,
  SubscriptionPlan,
} from '../types';

export function AnalyticsSection({
  business,
  quotations,
  messages,
  conversations,
}: {
  business: Business;
  quotations: Quotation[];
  messages: FollowupMessage[];
  conversations: ConversationMessage[];
}) {
  const stats = useMemo(() => {
    const totalSent = quotations.filter((q) => q.status !== 'Draft').length;
    const wonQuotes = quotations.filter((q) => q.status === 'Won');
    const lostQuotes = quotations.filter((q) => q.status === 'Lost');
    const totalWonRev = wonQuotes.reduce((s, q) => s + q.amount, 0);
    const assistedWonRev = wonQuotes
      .filter((q) => q.wonAttribution === 'followup_assisted' || q.followupsSentCount > 0)
      .reduce((s, q) => s + q.amount, 0);
    const directWonRev = wonQuotes
      .filter((q) => q.wonAttribution === 'direct' || (q.wonAttribution !== 'followup_assisted' && q.followupsSentCount === 0))
      .reduce((s, q) => s + q.amount, 0);

    const influencedQuotes = quotations.filter(
      (q) => q.status === 'Won' && q.followupsSentCount > 0,
    );
    const estimatedInfluencedRev = influencedQuotes.reduce((s, q) => s + q.amount, 0);

    const followupsSent = messages.filter(
      (m) => m.deliveryStatus === 'sent' || m.deliveryStatus === 'logged_manual',
    ).length;

    const repliedQuoteIds = new Set(
      conversations.filter((c) => c.direction === 'inbound').map((c) => c.quotationId),
    );
    const quotesWithFollowup = new Set(
      quotations.filter((q) => q.followupsSentCount > 0).map((q) => q.quotationId),
    );
    const responseRate =
      quotesWithFollowup.size > 0
        ? Math.round((repliedQuoteIds.size / Math.max(quotesWithFollowup.size, repliedQuoteIds.size)) * 100)
        : 0;
    const conversionRate = totalSent > 0 ? Math.round((wonQuotes.length / totalSent) * 100) : 0;

    // Group monthly quotation value vs won value
    const monthlyMap = new Map<string, { month: string; quoted: number; won: number }>();
    for (const q of quotations) {
      const m = (q.quoteDate || '').slice(0, 7) || 'Unknown';
      const entry = monthlyMap.get(m) || { month: m, quoted: 0, won: 0 };
      entry.quoted += q.amount;
      if (q.status === 'Won') entry.won += q.amount;
      monthlyMap.set(m, entry);
    }
    const monthlyData = Array.from(monthlyMap.values()).sort((a, b) => a.month.localeCompare(b.month));

    const outcomeData = [
      { label: 'Won', count: wonQuotes.length },
      { label: 'Lost', count: lostQuotes.length },
      { label: 'Open', count: quotations.length - wonQuotes.length - lostQuotes.length },
    ];

    return {
      totalSent,
      wonCount: wonQuotes.length,
      lostCount: lostQuotes.length,
      totalWonRev,
      assistedWonRev,
      directWonRev,
      estimatedInfluencedRev,
      followupsSent,
      responseRate,
      conversionRate,
      monthlyData,
      outcomeData,
    };
  }, [quotations, messages, conversations]);

  return (
    <div className="space-y-6">
      {/* Honest Attribution Breakdown */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-[#FBFCFA] border border-[#DFE4E0] rounded-lg p-5">
          <p className="text-xs text-[#526058]">Total won revenue</p>
          <p className="font-mono tabular-nums text-2xl font-semibold text-[#1C2420] mt-2">
            {formatCurrency(stats.totalWonRev, business.currency)}
          </p>
          <p className="text-xs text-[#526058] mt-1 font-mono tabular-nums">
            {stats.wonCount} won · {stats.lostCount} lost
          </p>
        </div>

        <div className="bg-[#F1F5F2] border border-[#B8CBBE] rounded-lg p-5">
          <p className="text-xs text-[#2D4739]">Follow-up-assisted won</p>
          <p className="font-mono tabular-nums text-2xl font-semibold text-[#1C4430] mt-2">
            {formatCurrency(stats.assistedWonRev, business.currency)}
          </p>
          <p className="text-xs text-[#2D4739] mt-1">Won after 1+ tracked follow-ups</p>
        </div>

        <div className="bg-[#FBFCFA] border border-[#DFE4E0] rounded-lg p-5">
          <p className="text-xs text-[#526058]">Direct won (no follow-up)</p>
          <p className="font-mono tabular-nums text-2xl font-semibold text-[#1C2420] mt-2">
            {formatCurrency(stats.directWonRev, business.currency)}
          </p>
          <p className="text-xs text-[#526058] mt-1">Excluded from assisted attribution</p>
        </div>

        <div className="bg-[#FBFCFA] border border-[#DFE4E0] rounded-lg p-5">
          <p className="text-xs text-[#526058]">Conversion / Response rate</p>
          <p className="font-mono tabular-nums text-2xl font-semibold text-[#1C2420] mt-2">
            {stats.conversionRate}% / {stats.responseRate}%
          </p>
          <p className="text-xs text-[#526058] mt-1 font-mono tabular-nums">
            {stats.followupsSent} follow-ups sent
          </p>
        </div>
      </div>

      <p className="text-xs text-[#526058]">
        Estimated influenced revenue ({formatCurrency(stats.estimatedInfluencedRev, business.currency)}) counts only closed-won jobs that received at least one tracked follow-up before closing. Same-day direct approvals are never attributed to automation.
      </p>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-8 bg-[#FBFCFA] border border-[#DFE4E0] rounded-lg p-6">
          <h3 className="text-base font-semibold text-[#1C2420] mb-1">Monthly quotation value vs won revenue</h3>
          <p className="text-xs text-[#526058] mb-5">Grouped by quote date</p>
          {stats.monthlyData.length === 0 ? (
            <p className="text-sm text-[#526058] py-16 text-center">Add quotations to populate monthly trends.</p>
          ) : (
            <div className="h-[280px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={stats.monthlyData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E5ECE8" vertical={false} />
                  <XAxis dataKey="month" tick={{ fontSize: 12, fill: '#526058' }} axisLine={{ stroke: '#DFE4E0' }} />
                  <YAxis tick={{ fontSize: 12, fill: '#526058' }} axisLine={false} tickLine={false} />
                  <Tooltip
                    formatter={(value: unknown) => formatCurrency(Number(value), business.currency)}
                    contentStyle={{
                      backgroundColor: '#FBFCFA',
                      border: '1px solid #DFE4E0',
                      borderRadius: '6px',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="quoted" name="Quoted" fill="#A9BCB0" radius={[3, 3, 0, 0]} />
                  <Bar dataKey="won" name="Won" fill="#1C4430" radius={[3, 3, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="lg:col-span-4 bg-[#FBFCFA] border border-[#DFE4E0] rounded-lg p-6">
          <h3 className="text-base font-semibold text-[#1C2420] mb-1">Won vs lost vs open</h3>
          <p className="text-xs text-[#526058] mb-5">Quotation counts</p>
          <div className="h-[280px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={stats.outcomeData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E5ECE8" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 12, fill: '#526058' }} axisLine={{ stroke: '#DFE4E0' }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: '#526058' }} axisLine={false} tickLine={false} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#FBFCFA',
                    border: '1px solid #DFE4E0',
                    borderRadius: '6px',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="count" name="Quotations" fill="#1C4430" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </div>
  );
}

export function SettingsSection({
  uid,
  business,
  subscription,
  members,
  activityLogs,
  integrations,
  onReload,
}: {
  uid: string;
  business: Business;
  subscription: Subscription | null;
  members: BusinessMember[];
  activityLogs: ActivityLog[];
  integrations: IntegrationStatus;
  onReload: (msg?: string) => Promise<void>;
}) {
  const [name, setName] = useState(business.name);
  const [category, setCategory] = useState<BusinessCategory>(business.category);
  const [email, setEmail] = useState(business.email);
  const [phone, setPhone] = useState(business.phone || '');
  const [address, setAddress] = useState(business.address || '');
  const [logoUrl, setLogoUrl] = useState(business.logoUrl || '');
  const [currency, setCurrency] = useState<'USD' | 'CAD'>(business.currency);
  const [timezone, setTimezone] = useState(business.timezone);
  const [defaultTone, setDefaultTone] = useState<FollowupTone>(business.defaultTone);

  const [memberName, setMemberName] = useState('');
  const [memberEmail, setMemberEmail] = useState('');
  const [memberRole, setMemberRole] = useState<'estimator' | 'dispatcher'>('estimator');

  const [savingProfile, setSavingProfile] = useState(false);
  const [billingBusy, setBillingBusy] = useState<SubscriptionPlan | null>(null);
  const [notice, setNotice] = useState<{ tone: 'info' | 'success' | 'warning' | 'error'; text: string } | null>(null);

  const currentPlan = subscription?.plan || 'free';

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !EMAIL_PATTERN.test(email.trim())) {
      setNotice({ tone: 'error', text: 'Enter a valid business name and email.' });
      return;
    }
    setSavingProfile(true);
    setNotice(null);
    try {
      await updateBusinessSettings(business.businessId, {
        name: name.trim(),
        category,
        email: email.trim(),
        phone: phone.trim(),
        address: address.trim(),
        logoUrl: logoUrl.trim(),
        currency,
        timezone,
        defaultTone,
      });
      await onReload('Business profile saved.');
      setNotice({ tone: 'success', text: 'Business profile saved.' });
    } catch (err) {
      setNotice({ tone: 'error', text: err instanceof Error ? err.message : 'Unable to save settings.' });
    } finally {
      setSavingProfile(false);
    }
  };

  const handleSwitchPlan = async (plan: SubscriptionPlan) => {
    setBillingBusy(plan);
    setNotice(null);
    try {
      if (plan === 'free') {
        await updateSubscriptionPlan({
          businessId: business.businessId,
          plan: 'free',
          billingMode: integrations.stripe ? 'stripe_test' : 'dev_fallback',
        });
        await onReload('Switched to Free plan (up to 5 active quotations).');
        return;
      }

      const res = await startCheckoutApi({ plan, businessId: business.businessId });
      if (res.configured && res.checkoutUrl && res.checkoutUrl.startsWith('https://checkout.stripe.com/')) {
        window.location.assign(res.checkoutUrl);
        return;
      }
      await updateSubscriptionPlan({
        businessId: business.businessId,
        plan,
        billingMode: 'dev_fallback',
      });
      setNotice({
        tone: 'info',
        text: `Stripe credentials are not configured, so your workspace switched to the ${plan.toUpperCase()} plan in development preview mode (limit: ${PLAN_LIMITS[plan]} active quotations).`,
      });
      await onReload();
    } catch (err) {
      setNotice({ tone: 'error', text: err instanceof Error ? err.message : 'Unable to update subscription.' });
    } finally {
      setBillingBusy(null);
    }
  };

  const handleAddMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (currentPlan !== 'team') {
      setNotice({ tone: 'warning', text: 'Adding team members requires the Team plan ($59/mo).' });
      return;
    }
    if (!memberName.trim() || !EMAIL_PATTERN.test(memberEmail.trim())) {
      setNotice({ tone: 'error', text: 'Enter a valid member name and email.' });
      return;
    }
    try {
      await addTeamMember({
        uid,
        businessId: business.businessId,
        name: memberName.trim(),
        email: memberEmail.trim(),
        role: memberRole,
      });
      setMemberName('');
      setMemberEmail('');
      await onReload('Team member added.');
    } catch (err) {
      setNotice({ tone: 'error', text: err instanceof Error ? err.message : 'Unable to add member.' });
    }
  };

  return (
    <div className="space-y-8 max-w-4xl">
      {notice && <NoticeBanner tone={notice.tone} message={notice.text} onDismiss={() => setNotice(null)} />}

      {/* Business Profile */}
      <form onSubmit={handleSaveProfile} className="bg-[#FBFCFA] border border-[#DFE4E0] rounded-lg p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-[#DFE4E0]">
          <div>
            <h2 className="text-base font-semibold text-[#1C2420]">Business profile</h2>
            <p className="text-xs text-[#526058] mt-0.5">Used on follow-up sign-offs and reply-to headers.</p>
          </div>
          <button type="submit" disabled={savingProfile} className={primaryBtnClass}>
            {savingProfile ? 'Saving…' : 'Save changes'}
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className={labelClass} htmlFor="set-name">Business name</label>
            <input id="set-name" className={inputClass} value={name} onChange={(e) => setName(e.target.value)} maxLength={140} />
          </div>
          <div>
            <label className={labelClass} htmlFor="set-cat">Category</label>
            <select id="set-cat" className={inputClass} value={category} onChange={(e) => setCategory(e.target.value as BusinessCategory)}>
              {BUSINESS_CATEGORIES.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </div>
          <div>
            <label className={labelClass} htmlFor="set-email">Business email</label>
            <input id="set-email" type="email" className={inputClass} value={email} onChange={(e) => setEmail(e.target.value)} maxLength={254} />
          </div>
          <div>
            <label className={labelClass} htmlFor="set-phone">Contact phone</label>
            <input id="set-phone" className={inputClass} value={phone} onChange={(e) => setPhone(e.target.value)} maxLength={40} />
          </div>
          <div className="sm:col-span-2">
            <label className={labelClass} htmlFor="set-addr">Business address</label>
            <input id="set-addr" className={inputClass} value={address} onChange={(e) => setAddress(e.target.value)} maxLength={240} />
          </div>
          <div>
            <label className={labelClass} htmlFor="set-logo">Logo URL (optional)</label>
            <input id="set-logo" className={inputClass} placeholder="https://…" value={logoUrl} onChange={(e) => setLogoUrl(e.target.value)} maxLength={500} />
          </div>
          <div>
            <label className={labelClass} htmlFor="set-curr">Currency</label>
            <select id="set-curr" className={inputClass} value={currency} onChange={(e) => setCurrency(e.target.value as 'USD' | 'CAD')}>
              <option value="USD">USD ($)</option>
              <option value="CAD">CAD ($)</option>
            </select>
          </div>
          <div>
            <label className={labelClass} htmlFor="set-tz">Time zone</label>
            <select id="set-tz" className={inputClass} value={timezone} onChange={(e) => setTimezone(e.target.value)}>
              {US_TIMEZONES.map((tz) => (
                <option key={tz} value={tz}>{tz}</option>
              ))}
            </select>
          </div>
          <div>
            <label className={labelClass} htmlFor="set-tone">Default follow-up tone</label>
            <select id="set-tone" className={inputClass} value={defaultTone} onChange={(e) => setDefaultTone(e.target.value as FollowupTone)}>
              <option value="friendly">Friendly & conversational</option>
              <option value="professional">Professional</option>
              <option value="persuasive">Persuasive, not pushy</option>
            </select>
          </div>
        </div>
      </form>

      {/* Subscription Management */}
      <section className="bg-[#FBFCFA] border border-[#DFE4E0] rounded-lg p-6 space-y-5">
        <div className="pb-4 border-b border-[#DFE4E0]">
          <h2 className="text-base font-semibold text-[#1C2420]">Subscription & billing</h2>
          <p className="text-xs text-[#526058] mt-0.5">
            Current plan: <span className="font-medium text-[#1C2420] uppercase">{currentPlan}</span> · Mode:{' '}
            {subscription?.billingMode === 'stripe_test' ? 'Stripe test checkout' : 'Development preview fallback'}
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {[
            { id: 'free' as const, label: 'Free', price: '$0/mo', desc: 'Up to 5 active quotations' },
            { id: 'pro' as const, label: 'Pro', price: '$29/mo', desc: 'Unlimited fair-use + AI + automation' },
            { id: 'team' as const, label: 'Team', price: '$59/mo', desc: 'Everything in Pro + team members' },
          ].map((p) => {
            const active = currentPlan === p.id;
            return (
              <div
                key={p.id}
                className={`p-4 rounded-lg border ${
                  active ? 'bg-[#F1F5F2] border-[#1C4430]' : 'bg-[#F6F7F5] border-[#DFE4E0]'
                }`}
              >
                <p className="text-sm font-semibold text-[#1C2420]">{p.label}</p>
                <p className="font-mono tabular-nums text-xl font-semibold text-[#1C2420] mt-1">{p.price}</p>
                <p className="text-xs text-[#526058] mt-1 mb-4">{p.desc}</p>
                <button
                  type="button"
                  disabled={active || billingBusy !== null}
                  onClick={() => void handleSwitchPlan(p.id)}
                  className={`w-full ${active ? secondaryBtnClass : primaryBtnClass}`}
                >
                  {active ? 'Current plan' : billingBusy === p.id ? 'Updating…' : `Select ${p.label}`}
                </button>
              </div>
            );
          })}
        </div>
      </section>

      {/* Integration Status (Read-only truth check — no API key input forms!) */}
      <section className="bg-[#FBFCFA] border border-[#DFE4E0] rounded-lg p-6 space-y-4">
        <div className="pb-3 border-b border-[#DFE4E0]">
          <h2 className="text-base font-semibold text-[#1C2420]">Server integrations</h2>
          <p className="text-xs text-[#526058] mt-0.5">
            Configured through server environment variables in Settings &gt; Secrets.
          </p>
        </div>
        <div className="divide-y divide-[#DFE4E0] text-sm">
          {[
            { name: 'AI Follow-up Drafting (Gemini)', ready: integrations.gemini, note: 'GEMINI_API_KEY' },
            { name: 'Automated Email Delivery (Resend)', ready: integrations.resend, note: 'RESEND_API_KEY + RESEND_FROM_EMAIL' },
            { name: 'Billing Checkout (Stripe)', ready: integrations.stripe, note: 'STRIPE_SECRET_KEY + STRIPE_PRICE_PRO/TEAM' },
            { name: 'External Cron Trigger', ready: integrations.cron, note: 'CRON_SECRET' },
          ].map((row) => (
            <div key={row.name} className="py-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="font-medium text-[#1C2420]">{row.name}</p>
                <p className="text-xs font-mono text-[#526058]">{row.note}</p>
              </div>
              <span className={`text-xs font-medium ${row.ready ? 'text-[#1C4430]' : 'text-[#9A5B06]'}`}>
                {row.ready ? 'Configured' : 'Needs configuration'}
              </span>
            </div>
          ))}
        </div>
      </section>

      {/* Team Members */}
      <section className="bg-[#FBFCFA] border border-[#DFE4E0] rounded-lg p-6 space-y-4">
        <div className="pb-3 border-b border-[#DFE4E0]">
          <h2 className="text-base font-semibold text-[#1C2420]">Team members</h2>
          <p className="text-xs text-[#526058] mt-0.5">
            {currentPlan === 'team' ? 'Manage estimators and dispatchers in your workspace.' : 'Upgrade to Team ($59/mo) to invite additional members.'}
          </p>
        </div>

        <div className="divide-y divide-[#DFE4E0] text-sm">
          {members.map((m) => (
            <div key={m.memberId} className="py-3 flex items-center justify-between gap-3">
              <div>
                <p className="font-medium text-[#1C2420]">{m.name}</p>
                <p className="text-xs text-[#526058]">{m.email} · {m.role} · {m.status}</p>
              </div>
              {m.role !== 'owner' && (
                <button
                  type="button"
                  onClick={async () => {
                    await removeTeamMember(business.businessId, m.memberId);
                    await onReload('Team member removed.');
                  }}
                  aria-label="Remove team member"
                  className="min-w-[36px] min-h-[36px] inline-flex items-center justify-center rounded-md text-[#526058] hover:text-[#992F2F] hover:bg-[#FBF0F0] cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
            </div>
          ))}
        </div>

        <form onSubmit={handleAddMember} className="grid grid-cols-1 sm:grid-cols-12 gap-3 pt-2">
          <input
            className={`${inputClass} sm:col-span-4`}
            placeholder="Name"
            value={memberName}
            onChange={(e) => setMemberName(e.target.value)}
            disabled={currentPlan !== 'team'}
          />
          <input
            type="email"
            className={`${inputClass} sm:col-span-4`}
            placeholder="Email address"
            value={memberEmail}
            onChange={(e) => setMemberEmail(e.target.value)}
            disabled={currentPlan !== 'team'}
          />
          <select
            className={`${inputClass} sm:col-span-2`}
            value={memberRole}
            onChange={(e) => setMemberRole(e.target.value as 'estimator' | 'dispatcher')}
            disabled={currentPlan !== 'team'}
          >
            <option value="estimator">Estimator</option>
            <option value="dispatcher">Dispatcher</option>
          </select>
          <button
            type="submit"
            disabled={currentPlan !== 'team'}
            className={`${secondaryBtnClass} sm:col-span-2`}
          >
            <UserPlus className="w-4 h-4" />
            Add
          </button>
        </form>
      </section>

      {/* Recent Audit Log */}
      <section className="bg-[#FBFCFA] border border-[#DFE4E0] rounded-lg p-6 space-y-3">
        <h2 className="text-base font-semibold text-[#1C2420] pb-2 border-b border-[#DFE4E0]">Recent activity log</h2>
        {activityLogs.length === 0 ? (
          <p className="text-xs text-[#526058]">No activity recorded yet.</p>
        ) : (
          <div className="divide-y divide-[#DFE4E0] text-xs">
            {activityLogs.slice(0, 12).map((log) => (
              <div key={log.logId} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
                <span className="text-[#1C2420]">{log.summary}</span>
                <span className="text-[#526058] font-mono">{log.action}</span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
