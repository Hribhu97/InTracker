import { useMemo, useState } from 'react';
import {
  Plus,
  Search,
  Send,
  Pause,
  Play,
  Pencil,
  Trash2,
  Eye,
  CheckCircle2,
  XCircle,
  FileText,
} from 'lucide-react';
import {
  ACTIVE_QUOTATION_STATUSES,
  QUOTATION_STATUSES,
  formatCurrency,
  formatShortDate,
  todayInTimezone,
} from '../lib/validation';
import { ConfirmDialog, Modal, NoticeBanner, inputClass, primaryBtnClass, secondaryBtnClass, statusTextTone } from './ui';
import type {
  Business,
  ConversationMessage,
  DashboardSection,
  FollowupMessage,
  Quotation,
  QuotationStatus,
} from '../types';

export function OverviewSection({
  business,
  quotations,
  messages,
  conversations,
  loadingDemo,
  onLoadDemo,
  onAddQuote,
  onNavigate,
  onSendFollowup,
  onSelectStatusFilter,
}: {
  business: Business;
  quotations: Quotation[];
  messages: FollowupMessage[];
  conversations: ConversationMessage[];
  loadingDemo: boolean;
  onLoadDemo: () => Promise<void>;
  onAddQuote: () => void;
  onNavigate: (section: DashboardSection) => void;
  onSendFollowup: (quote: Quotation) => void;
  onSelectStatusFilter: (status: QuotationStatus | 'All') => void;
}) {
  const today = todayInTimezone(business.timezone);
  const currentMonth = today.slice(0, 7);

  const metrics = useMemo(() => {
    const activeQuotes = quotations.filter((q) => ACTIVE_QUOTATION_STATUSES.includes(q.status));
    const outstandingValue = activeQuotes.reduce((sum, q) => sum + q.amount, 0);
    const dueTodayQuotes = activeQuotes.filter(
      (q) =>
        q.status === 'Follow-up due' ||
        (q.automationStatus === 'active' && q.nextFollowupDate && q.nextFollowupDate <= today),
    );
    const sentThisMonth = messages.filter(
      (m) =>
        (m.deliveryStatus === 'sent' || m.deliveryStatus === 'logged_manual') &&
        (m.sentAt || m.scheduledFor).startsWith(currentMonth),
    ).length;
    const unreadReplies = conversations.filter((c) => c.direction === 'inbound' && !c.read).length;
    const wonQuotes = quotations.filter((q) => q.status === 'Won');
    const wonRevenue = wonQuotes.reduce((sum, q) => sum + q.amount, 0);
    const assistedRevenue = wonQuotes
      .filter((q) => q.wonAttribution === 'followup_assisted' || q.followupsSentCount > 0)
      .reduce((sum, q) => sum + q.amount, 0);

    return {
      outstandingCount: activeQuotes.length,
      outstandingValue,
      dueTodayQuotes,
      sentThisMonth,
      unreadReplies,
      wonCount: wonQuotes.length,
      wonRevenue,
      assistedRevenue,
    };
  }, [quotations, messages, conversations, today, currentMonth]);

  const pipelineCounts = useMemo(() => {
    return QUOTATION_STATUSES.map((status) => {
      const items = quotations.filter((q) => q.status === status);
      return {
        status,
        count: items.length,
        total: items.reduce((sum, q) => sum + q.amount, 0),
      };
    });
  }, [quotations]);

  if (quotations.length === 0) {
    return (
      <div className="space-y-6">
        <div className="bg-[#FBFCFA] border border-[#DFE4E0] rounded-lg p-8 sm:p-10 max-w-2xl">
          <h2 className="text-xl font-semibold text-[#1C2420]">Start tracking open estimates</h2>
          <p className="text-sm text-[#526058] leading-relaxed mt-2 mb-6">
            Add your first real quotation to schedule follow-ups, or load a small set of sample US contractor records to explore the dashboard workflow.
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <button type="button" onClick={onAddQuote} className={primaryBtnClass}>
              <Plus className="w-4 h-4" />
              Add first quotation
            </button>
            {!business.demoDataLoaded && (
              <button
                type="button"
                onClick={() => void onLoadDemo()}
                disabled={loadingDemo}
                className={secondaryBtnClass}
              >
                {loadingDemo ? 'Loading samples…' : 'Load sample contractor data'}
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      {/* Primary KPI Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-[#FBFCFA] border border-[#DFE4E0] rounded-lg p-5">
          <p className="text-xs text-[#526058]">Outstanding quotations</p>
          <p className="font-mono tabular-nums text-2xl font-semibold text-[#1C2420] mt-2">
            {formatCurrency(metrics.outstandingValue, business.currency)}
          </p>
          <p className="text-xs text-[#526058] mt-1 font-mono tabular-nums">
            {metrics.outstandingCount} active estimate{metrics.outstandingCount === 1 ? '' : 's'}
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            onSelectStatusFilter('Follow-up due');
            onNavigate('quotations');
          }}
          className="text-left bg-[#FBFCFA] border border-[#DFE4E0] rounded-lg p-5 hover:border-[#1C4430] transition-colors cursor-pointer"
        >
          <p className="text-xs text-[#526058]">Follow-ups due today</p>
          <p className="font-mono tabular-nums text-2xl font-semibold text-[#9A5B06] mt-2">
            {metrics.dueTodayQuotes.length}
          </p>
          <p className="text-xs text-[#526058] mt-1">Click to review pending follow-ups</p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('inbox')}
          className="text-left bg-[#FBFCFA] border border-[#DFE4E0] rounded-lg p-5 hover:border-[#1C4430] transition-colors cursor-pointer"
        >
          <p className="text-xs text-[#526058]">Replies awaiting attention</p>
          <p className="font-mono tabular-nums text-2xl font-semibold text-[#1C2420] mt-2">
            {metrics.unreadReplies}
          </p>
          <p className="text-xs text-[#526058] mt-1 font-mono tabular-nums">
            {metrics.sentThisMonth} follow-up{metrics.sentThisMonth === 1 ? '' : 's'} sent this month
          </p>
        </button>

        <div className="bg-[#F1F5F2] border border-[#B8CBBE] rounded-lg p-5">
          <p className="text-xs text-[#2D4739]">Total won revenue</p>
          <p className="font-mono tabular-nums text-2xl font-semibold text-[#1C4430] mt-2">
            {formatCurrency(metrics.wonRevenue, business.currency)}
          </p>
          <p className="text-xs text-[#2D4739] mt-1 font-mono tabular-nums">
            {formatCurrency(metrics.assistedRevenue, business.currency)} follow-up-assisted
          </p>
        </div>
      </div>

      {/* Visual Quotation Pipeline */}
      <section className="bg-[#FBFCFA] border border-[#DFE4E0] rounded-lg p-6">
        <div className="flex flex-wrap items-center justify-between gap-4 mb-5">
          <div>
            <h2 className="text-base font-semibold text-[#1C2420]">Quotation pipeline</h2>
            <p className="text-xs text-[#526058] mt-0.5">Select any stage to filter your quotations table</p>
          </div>
          <button
            type="button"
            onClick={() => {
              onSelectStatusFilter('All');
              onNavigate('quotations');
            }}
            className="text-xs font-medium text-[#1C4430] hover:underline underline-offset-4 cursor-pointer"
          >
            View all quotations
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2">
          {pipelineCounts.map((stage) => (
            <button
              key={stage.status}
              type="button"
              onClick={() => {
                onSelectStatusFilter(stage.status);
                onNavigate('quotations');
              }}
              className="text-left p-3 rounded-md border border-[#DFE4E0] bg-[#F6F7F5] hover:border-[#1C4430] transition-colors cursor-pointer"
            >
              <p className={`text-xs truncate ${statusTextTone(stage.status)}`}>{stage.status}</p>
              <p className="font-mono tabular-nums text-lg font-semibold text-[#1C2420] mt-1">{stage.count}</p>
              <p className="font-mono tabular-nums text-xs text-[#526058] mt-0.5">
                {formatCurrency(stage.total, business.currency)}
              </p>
            </button>
          ))}
        </div>
      </section>

      {/* Next Actions Queue */}
      <section className="bg-[#FBFCFA] border border-[#DFE4E0] rounded-lg overflow-hidden">
        <div className="px-6 py-4 border-b border-[#DFE4E0] flex items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-[#1C2420]">Needs follow-up</h2>
            <p className="text-xs text-[#526058] mt-0.5">Open estimates scheduled for check-in today or overdue</p>
          </div>
        </div>
        {metrics.dueTodayQuotes.length === 0 ? (
          <div className="p-6 text-sm text-[#526058]">
            You're caught up. No follow-ups are due today.
          </div>
        ) : (
          <div className="divide-y divide-[#DFE4E0]">
            {metrics.dueTodayQuotes.slice(0, 6).map((q) => (
              <div
                key={q.quotationId}
                className="px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-[#F6F7F5]/70 transition-colors"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium text-[#1C2420]">
                    {q.customerName}
                    <span className="text-[#526058] font-normal"> · {q.jobTitle}</span>
                  </p>
                  <p className="text-xs text-[#526058] mt-0.5 font-mono tabular-nums">
                    {formatCurrency(q.amount, business.currency)} · Due {formatShortDate(q.nextFollowupDate || q.quoteDate)} · {q.followupsSentCount} sent so far
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onSendFollowup(q)}
                  className={primaryBtnClass}
                >
                  <Send className="w-4 h-4" />
                  Send follow-up
                </button>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

export function QuotationsSection({
  business,
  quotations,
  conversations,
  messages,
  statusFilter,
  onStatusFilterChange,
  onAddQuote,
  onEditQuote,
  onSendFollowup,
  onToggleAutomation,
  onMarkOutcome,
  onDeleteQuote,
}: {
  business: Business;
  quotations: Quotation[];
  conversations: ConversationMessage[];
  messages: FollowupMessage[];
  statusFilter: QuotationStatus | 'All';
  onStatusFilterChange: (s: QuotationStatus | 'All') => void;
  onAddQuote: () => void;
  onEditQuote: (q: Quotation) => void;
  onSendFollowup: (q: Quotation) => void;
  onToggleAutomation: (q: Quotation) => Promise<void>;
  onMarkOutcome: (q: Quotation, outcome: 'Won' | 'Lost') => Promise<void>;
  onDeleteQuote: (q: Quotation) => Promise<void>;
}) {
  const [search, setSearch] = useState('');
  const [viewing, setViewing] = useState<Quotation | null>(null);
  const [deleting, setDeleting] = useState<Quotation | null>(null);
  const [busyDelete, setBusyDelete] = useState(false);

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return quotations.filter((q) => {
      if (statusFilter !== 'All' && q.status !== statusFilter) return false;
      if (!term) return true;
      return (
        q.customerName.toLowerCase().includes(term) ||
        q.customerEmail.toLowerCase().includes(term) ||
        q.jobTitle.toLowerCase().includes(term)
      );
    });
  }, [quotations, statusFilter, search]);

  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-[#526058] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search customer or job description…"
            className={`${inputClass} pl-9`}
          />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Filter by quotation status"
            value={statusFilter}
            onChange={(e) => onStatusFilterChange(e.target.value as QuotationStatus | 'All')}
            className={`${inputClass} w-auto min-w-[160px]`}
          >
            <option value="All">All statuses ({quotations.length})</option>
            {QUOTATION_STATUSES.map((st) => (
              <option key={st} value={st}>
                {st} ({quotations.filter((q) => q.status === st).length})
              </option>
            ))}
          </select>
          <button type="button" onClick={onAddQuote} className={primaryBtnClass}>
            <Plus className="w-4 h-4" />
            Add quotation
          </button>
        </div>
      </div>

      {/* Table */}
      <div className="bg-[#FBFCFA] border border-[#DFE4E0] rounded-lg overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-8 text-center">
            <p className="text-sm text-[#526058] mb-4">
              {quotations.length === 0
                ? 'No quotations added yet.'
                : 'No quotations match your current search or filter.'}
            </p>
            {quotations.length === 0 && (
              <button type="button" onClick={onAddQuote} className={primaryBtnClass}>
                <Plus className="w-4 h-4" />
                Add first quotation
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#DFE4E0] bg-[#F6F7F5] text-xs font-medium text-[#526058]">
                  <th className="px-4 py-3 whitespace-nowrap">Customer</th>
                  <th className="px-4 py-3">Job description</th>
                  <th className="px-4 py-3 text-right whitespace-nowrap">Quote value</th>
                  <th className="px-4 py-3 whitespace-nowrap">Date sent</th>
                  <th className="px-4 py-3 whitespace-nowrap">Next follow-up</th>
                  <th className="px-4 py-3 whitespace-nowrap">Status</th>
                  <th className="px-4 py-3 text-right whitespace-nowrap">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#DFE4E0] text-sm">
                {filtered.map((q) => {
                  const isTerminal = q.status === 'Won' || q.status === 'Lost' || q.status === 'Expired';
                  return (
                    <tr key={q.quotationId} className="hover:bg-[#F6F7F5]/60 transition-colors">
                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <div className="font-medium text-[#1C2420]">{q.customerName}</div>
                        <div className="text-xs text-[#526058]">{q.customerEmail}</div>
                      </td>
                      <td className="px-4 py-3.5 max-w-[260px]">
                        <div className="truncate text-[#1C2420]">{q.jobTitle}</div>
                        {q.pdfFileName && (
                          <div className="inline-flex items-center gap-1 text-xs text-[#526058] mt-0.5">
                            <FileText className="w-3 h-3" />
                            <span className="truncate max-w-[180px]">{q.pdfFileName}</span>
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono tabular-nums whitespace-nowrap text-[#1C2420]">
                        {formatCurrency(q.amount, business.currency)}
                      </td>
                      <td className="px-4 py-3.5 whitespace-nowrap text-xs text-[#526058] font-mono tabular-nums">
                        {formatShortDate(q.quoteDate)}
                      </td>
                      <td className="px-4 py-3.5 whitespace-nowrap text-xs text-[#526058]">
                        {isTerminal
                          ? 'Stopped'
                          : q.automationStatus === 'paused'
                            ? 'Paused'
                            : q.nextFollowupDate
                              ? formatShortDate(q.nextFollowupDate)
                              : '—'}
                      </td>
                      <td className="px-4 py-3.5 whitespace-nowrap text-xs">
                        <span className={statusTextTone(q.status)}>{q.status}</span>
                      </td>
                      <td className="px-4 py-3.5 whitespace-nowrap text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setViewing(q)}
                            title="View details"
                            aria-label="View details"
                            className="min-w-[36px] min-h-[36px] inline-flex items-center justify-center rounded-md text-[#526058] hover:text-[#1C2420] hover:bg-[#E5ECE8]/70 cursor-pointer"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onEditQuote(q)}
                            title="Edit"
                            aria-label="Edit quotation"
                            className="min-w-[36px] min-h-[36px] inline-flex items-center justify-center rounded-md text-[#526058] hover:text-[#1C2420] hover:bg-[#E5ECE8]/70 cursor-pointer"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          {!isTerminal && (
                            <>
                              <button
                                type="button"
                                onClick={() => onSendFollowup(q)}
                                title="Send follow-up"
                                aria-label="Send follow-up"
                                className="min-w-[36px] min-h-[36px] inline-flex items-center justify-center rounded-md text-[#1C4430] hover:bg-[#E5ECE8] cursor-pointer"
                              >
                                <Send className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => void onToggleAutomation(q)}
                                title={q.automationStatus === 'paused' ? 'Resume automation' : 'Pause automation'}
                                aria-label={q.automationStatus === 'paused' ? 'Resume automation' : 'Pause automation'}
                                className="min-w-[36px] min-h-[36px] inline-flex items-center justify-center rounded-md text-[#526058] hover:text-[#1C2420] hover:bg-[#E5ECE8]/70 cursor-pointer"
                              >
                                {q.automationStatus === 'paused' ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
                              </button>
                              <button
                                type="button"
                                onClick={() => void onMarkOutcome(q, 'Won')}
                                title="Mark Won"
                                aria-label="Mark Won"
                                className="min-w-[36px] min-h-[36px] inline-flex items-center justify-center rounded-md text-[#1C4430] hover:bg-[#E5ECE8] cursor-pointer"
                              >
                                <CheckCircle2 className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => void onMarkOutcome(q, 'Lost')}
                                title="Mark Lost"
                                aria-label="Mark Lost"
                                className="min-w-[36px] min-h-[36px] inline-flex items-center justify-center rounded-md text-[#992F2F] hover:bg-[#FBF0F0] cursor-pointer"
                              >
                                <XCircle className="w-4 h-4" />
                              </button>
                            </>
                          )}
                          <button
                            type="button"
                            onClick={() => setDeleting(q)}
                            title="Delete"
                            aria-label="Delete quotation"
                            className="min-w-[36px] min-h-[36px] inline-flex items-center justify-center rounded-md text-[#526058] hover:text-[#992F2F] hover:bg-[#FBF0F0] cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* View Detail Modal */}
      <Modal
        open={Boolean(viewing)}
        onClose={() => setViewing(null)}
        title={viewing?.jobTitle || 'Quotation details'}
        subtitle={viewing ? `${viewing.customerName} · ${formatCurrency(viewing.amount, business.currency)}` : undefined}
        maxWidth="max-w-2xl"
      >
        {viewing && (
          <div className="space-y-5 text-sm">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pb-4 border-b border-[#DFE4E0]">
              <div>
                <p className="text-xs text-[#526058]">Status</p>
                <p className={`mt-1 ${statusTextTone(viewing.status)}`}>{viewing.status}</p>
              </div>
              <div>
                <p className="text-xs text-[#526058]">Automation</p>
                <p className="mt-1 text-[#1C2420] capitalize">{viewing.automationStatus}</p>
              </div>
              <div>
                <p className="text-xs text-[#526058]">Quote date</p>
                <p className="mt-1 font-mono tabular-nums text-[#1C2420]">{formatShortDate(viewing.quoteDate)}</p>
              </div>
              <div>
                <p className="text-xs text-[#526058]">Attribution</p>
                <p className="mt-1 text-[#1C2420] capitalize">{viewing.wonAttribution.replace('_', ' ')}</p>
              </div>
            </div>

            {viewing.description && (
              <div>
                <p className="text-xs font-medium text-[#526058] mb-1">Scope description</p>
                <p className="text-[#1C2420] leading-relaxed">{viewing.description}</p>
              </div>
            )}

            {viewing.internalNotes && (
              <div>
                <p className="text-xs font-medium text-[#526058] mb-1">Internal notes</p>
                <p className="text-[#526058] leading-relaxed">{viewing.internalNotes}</p>
              </div>
            )}

            <div>
              <p className="text-xs font-medium text-[#526058] mb-2">Follow-up history</p>
              {messages.filter((m) => m.quotationId === viewing.quotationId).length === 0 ? (
                <p className="text-xs text-[#526058]">No follow-up messages scheduled yet.</p>
              ) : (
                <div className="divide-y divide-[#DFE4E0] border border-[#DFE4E0] rounded-md">
                  {messages
                    .filter((m) => m.quotationId === viewing.quotationId)
                    .map((m) => (
                      <div key={m.messageId} className="p-3 text-xs flex items-center justify-between gap-3">
                        <div>
                          <p className="font-medium text-[#1C2420]">Step {m.stepNumber}: {m.subject}</p>
                          <p className="text-[#526058] mt-0.5">Scheduled {formatShortDate(m.scheduledFor)}</p>
                        </div>
                        <span className="capitalize text-[#526058]">{m.deliveryStatus.replace('_', ' ')}</span>
                      </div>
                    ))}
                </div>
              )}
            </div>

            <div>
              <p className="text-xs font-medium text-[#526058] mb-2">Conversation thread</p>
              {conversations.filter((c) => c.quotationId === viewing.quotationId).length === 0 ? (
                <p className="text-xs text-[#526058]">No replies logged yet.</p>
              ) : (
                <div className="space-y-2">
                  {conversations
                    .filter((c) => c.quotationId === viewing.quotationId)
                    .map((c) => (
                      <div
                        key={c.conversationId}
                        className={`p-3 rounded-md border text-xs ${
                          c.direction === 'inbound'
                            ? 'bg-[#F1F5F2] border-[#B8CBBE]'
                            : 'bg-[#F6F7F5] border-[#DFE4E0]'
                        }`}
                      >
                        <p className="font-medium text-[#1C2420] mb-1">
                          {c.direction === 'inbound' ? viewing.customerName : business.name}
                        </p>
                        <p className="text-[#1C2420]/90 whitespace-pre-line">{c.body}</p>
                      </div>
                    ))}
                </div>
              )}
            </div>

            {viewing.isDemo && (
              <NoticeBanner tone="info" message="This is a sample contractor record you loaded for exploration." />
            )}
          </div>
        )}
      </Modal>

      {/* Delete Confirmation */}
      <ConfirmDialog
        open={Boolean(deleting)}
        title="Delete quotation?"
        message={
          deleting
            ? `Permanently delete "${deleting.jobTitle}" for ${deleting.customerName} and its scheduled follow-up messages? This cannot be undone.`
            : ''
        }
        confirmLabel="Delete quotation"
        danger
        busy={busyDelete}
        onCancel={() => setDeleting(null)}
        onConfirm={async () => {
          if (!deleting) return;
          setBusyDelete(true);
          try {
            await onDeleteQuote(deleting);
            setDeleting(null);
          } finally {
            setBusyDelete(false);
          }
        }}
      />
    </div>
  );
}
