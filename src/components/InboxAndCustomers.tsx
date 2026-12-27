import { useMemo, useState } from 'react';
import { MessageSquarePlus, Plus, Search, Send, Pencil } from 'lucide-react';
import { EMAIL_PATTERN, formatCurrency, formatShortDate } from '../lib/validation';
import { sendFollowupEmailApi } from '../lib/api';
import {
  markConversationRead,
  recordCustomerReply,
  recordOwnerResponse,
  saveCustomer,
} from '../lib/firestoreService';
import { Modal, NoticeBanner, inputClass, labelClass, primaryBtnClass, secondaryBtnClass, statusTextTone } from './ui';
import type {
  Business,
  ConversationMessage,
  Customer,
  FollowupMessage,
  IntegrationStatus,
  Quotation,
} from '../types';

export function InboxSection({
  uid,
  actorEmail,
  business,
  quotations,
  messages,
  conversations,
  integrations,
  onReload,
}: {
  uid: string;
  actorEmail?: string;
  business: Business;
  quotations: Quotation[];
  messages: FollowupMessage[];
  conversations: ConversationMessage[];
  integrations: IntegrationStatus;
  onReload: (msg?: string) => Promise<void>;
}) {
  const [selectedQuoteId, setSelectedQuoteId] = useState<string>('');
  const [replyText, setReplyText] = useState('');
  const [logModalOpen, setLogModalOpen] = useState(false);
  const [logQuoteId, setLogQuoteId] = useState('');
  const [logBody, setLogBody] = useState('');
  const [sending, setSending] = useState(false);
  const [notice, setNotice] = useState<{ tone: 'info' | 'success' | 'warning' | 'error'; text: string } | null>(null);

  const threads = useMemo(() => {
    const map = new Map<string, ConversationMessage[]>();
    for (const c of conversations) {
      const list = map.get(c.quotationId) || [];
      list.push(c);
      map.set(c.quotationId, list);
    }
    return Array.from(map.entries())
      .map(([quotationId, items]) => ({
        quotationId,
        quotation: quotations.find((q) => q.quotationId === quotationId) || null,
        items,
        unreadCount: items.filter((i) => i.direction === 'inbound' && !i.read).length,
      }))
      .sort((a, b) => b.unreadCount - a.unreadCount);
  }, [conversations, quotations]);

  const activeThread = threads.find((t) => t.quotationId === selectedQuoteId) || threads[0] || null;

  const handleSelectThread = async (quotationId: string, items: ConversationMessage[]) => {
    setSelectedQuoteId(quotationId);
    const unread = items.filter((i) => i.direction === 'inbound' && !i.read);
    for (const u of unread) {
      await markConversationRead(u.conversationId);
    }
    if (unread.length > 0) await onReload();
  };

  const handleLogCustomerReply = async (e: React.FormEvent) => {
    e.preventDefault();
    const target = quotations.find((q) => q.quotationId === logQuoteId);
    if (!target || !logBody.trim()) {
      setNotice({ tone: 'error', text: 'Select a quotation and enter the customer reply text.' });
      return;
    }
    setSending(true);
    try {
      const pendingMessageIds = messages
        .filter((m) => m.quotationId === target.quotationId && m.deliveryStatus === 'scheduled')
        .map((m) => m.messageId);
      await recordCustomerReply({
        uid,
        businessId: business.businessId,
        actorEmail,
        quotation: target,
        body: logBody.trim(),
        pendingMessageIds,
      });
      setLogModalOpen(false);
      setLogBody('');
      setSelectedQuoteId(target.quotationId);
      await onReload(`Customer reply recorded for ${target.customerName}. Future follow-ups paused.`);
    } catch (err) {
      setNotice({ tone: 'error', text: err instanceof Error ? err.message : 'Unable to record reply.' });
    } finally {
      setSending(false);
    }
  };

  const handleOwnerRespond = async () => {
    if (!activeThread?.quotation || !replyText.trim()) return;
    setSending(true);
    setNotice(null);
    try {
      let source: 'manual_entry' | 'email_resend' = 'manual_entry';
      if (integrations.resend) {
        const res = await sendFollowupEmailApi({
          to: activeThread.quotation.customerEmail,
          replyTo: business.email,
          subject: `Re: ${activeThread.quotation.jobTitle}`,
          body: replyText.trim(),
          idempotencyKey: `reply_${activeThread.quotation.quotationId}_${Date.now()}`,
        });
        if (res.delivered) source = 'email_resend';
      }
      await recordOwnerResponse({
        uid,
        businessId: business.businessId,
        quotation: activeThread.quotation,
        body: replyText.trim(),
        source,
      });
      setReplyText('');
      await onReload(
        source === 'email_resend'
          ? 'Email response sent and saved to conversation.'
          : 'Response logged to conversation history.',
      );
    } catch (err) {
      setNotice({ tone: 'error', text: err instanceof Error ? err.message : 'Unable to save response.' });
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="space-y-5">
      <NoticeBanner
        tone="info"
        message="Automatic inbound email reply sync requires an inbound email webhook (such as Resend Inbound or Mailgun). Until configured, use Record customer reply to log responses—doing so immediately pauses scheduled follow-ups."
      />

      {notice && <NoticeBanner tone={notice.tone} message={notice.text} onDismiss={() => setNotice(null)} />}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-[#526058]">
          {threads.length} active conversation{threads.length === 1 ? '' : 's'}
        </p>
        <button
          type="button"
          onClick={() => {
            setLogQuoteId(quotations[0]?.quotationId || '');
            setLogModalOpen(true);
          }}
          disabled={quotations.length === 0}
          className={primaryBtnClass}
        >
          <MessageSquarePlus className="w-4 h-4" />
          Record customer reply
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 bg-[#FBFCFA] border border-[#DFE4E0] rounded-lg overflow-hidden min-h-[420px]">
        <div className="lg:col-span-4 border-b lg:border-b-0 lg:border-r border-[#DFE4E0] divide-y divide-[#DFE4E0]">
          {threads.length === 0 ? (
            <div className="p-6 text-sm text-[#526058]">
              No customer conversations recorded yet.
            </div>
          ) : (
            threads.map((t) => (
              <button
                key={t.quotationId}
                type="button"
                onClick={() => void handleSelectThread(t.quotationId, t.items)}
                className={`w-full text-left p-4 transition-colors cursor-pointer ${
                  activeThread?.quotationId === t.quotationId
                    ? 'bg-[#F1F5F2]'
                    : 'hover:bg-[#F6F7F5]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-medium text-[#1C2420] truncate">
                    {t.quotation?.customerName || t.items[0].customerName}
                  </span>
                  {t.unreadCount > 0 && (
                    <span className="text-xs font-medium text-[#1C4430]">New reply</span>
                  )}
                </div>
                <p className="text-xs text-[#526058] truncate mt-0.5">
                  {t.quotation?.jobTitle || 'Quotation thread'}
                </p>
                <p className="text-xs text-[#526058] truncate mt-1">
                  {t.items[t.items.length - 1]?.body}
                </p>
              </button>
            ))
          )}
        </div>

        <div className="lg:col-span-8 flex flex-col">
          {!activeThread ? (
            <div className="flex-1 flex items-center justify-center p-8 text-sm text-[#526058]">
              Select a conversation or record a customer reply to view messages.
            </div>
          ) : (
            <>
              <div className="px-6 py-4 border-b border-[#DFE4E0] flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-sm font-semibold text-[#1C2420]">
                    {activeThread.quotation?.customerName || activeThread.items[0].customerName}
                  </p>
                  <p className="text-xs text-[#526058]">
                    {activeThread.quotation?.jobTitle}
                    {activeThread.quotation ? ` · ${formatCurrency(activeThread.quotation.amount, business.currency)}` : ''}
                  </p>
                </div>
                {activeThread.quotation && (
                  <span className={`text-xs ${statusTextTone(activeThread.quotation.status)}`}>
                    {activeThread.quotation.status} · Automation {activeThread.quotation.automationStatus}
                  </span>
                )}
              </div>

              <div className="flex-1 p-6 space-y-3 overflow-y-auto max-h-[340px]">
                {activeThread.items.map((msg) => (
                  <div
                    key={msg.conversationId}
                    className={`max-w-[85%] p-4 rounded-lg border text-sm ${
                      msg.direction === 'inbound'
                        ? 'bg-[#F1F5F2] border-[#B8CBBE]'
                        : 'bg-[#F6F7F5] border-[#DFE4E0] ml-auto'
                    }`}
                  >
                    <p className="text-xs font-medium text-[#526058] mb-1">
                      {msg.direction === 'inbound' ? msg.customerName : business.name}
                    </p>
                    <p className="text-[#1C2420] whitespace-pre-line leading-relaxed">{msg.body}</p>
                  </div>
                ))}
              </div>

              <div className="p-4 border-t border-[#DFE4E0] flex flex-col sm:flex-row gap-3">
                <input
                  className={inputClass}
                  placeholder={integrations.resend ? 'Write an email response…' : 'Log your response to the customer…'}
                  value={replyText}
                  onChange={(e) => setReplyText(e.target.value)}
                  maxLength={4000}
                />
                <button
                  type="button"
                  onClick={() => void handleOwnerRespond()}
                  disabled={sending || !replyText.trim()}
                  className={primaryBtnClass}
                >
                  <Send className="w-4 h-4" />
                  {integrations.resend ? 'Send reply' : 'Log reply'}
                </button>
              </div>
            </>
          )}
        </div>
      </div>

      <Modal
        open={logModalOpen}
        onClose={() => setLogModalOpen(false)}
        title="Record customer reply"
        subtitle="Automatically marks the quotation as Customer replied and pauses future scheduled follow-ups."
      >
        <form onSubmit={handleLogCustomerReply} className="space-y-4">
          <div>
            <label className={labelClass} htmlFor="rep-qt">Quotation</label>
            <select
              id="rep-qt"
              className={inputClass}
              value={logQuoteId}
              onChange={(e) => setLogQuoteId(e.target.value)}
              required
            >
              {quotations.map((q) => (
                <option key={q.quotationId} value={q.quotationId}>
                  {q.customerName} — {q.jobTitle} ({formatCurrency(q.amount, business.currency)})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className={labelClass} htmlFor="rep-body">Customer message</label>
            <textarea
              id="rep-body"
              rows={4}
              className={`${inputClass} min-h-[120px]`}
              placeholder="Paste the customer's email reply or summarize their phone response…"
              value={logBody}
              onChange={(e) => setLogBody(e.target.value)}
              required
              maxLength={4000}
            />
          </div>
          <div className="pt-4 border-t border-[#DFE4E0] flex justify-end gap-3">
            <button type="button" onClick={() => setLogModalOpen(false)} className={secondaryBtnClass}>Cancel</button>
            <button type="submit" disabled={sending} className={primaryBtnClass}>
              {sending ? 'Saving…' : 'Save & pause follow-ups'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

export function CustomersSection({
  uid,
  business,
  customers,
  quotations,
  conversations,
  onReload,
}: {
  uid: string;
  business: Business;
  customers: Customer[];
  quotations: Quotation[];
  conversations: ConversationMessage[];
  onReload: (msg?: string) => Promise<void>;
}) {
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Customer | null>(null);
  const [viewing, setViewing] = useState<Customer | null>(null);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [notes, setNotes] = useState('');
  const [status, setStatus] = useState<Customer['status']>('active');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const openModal = (cust: Customer | null) => {
    setEditing(cust);
    setError(null);
    setName(cust?.name || '');
    setEmail(cust?.email || '');
    setPhone(cust?.phone || '');
    setAddress(cust?.address || '');
    setNotes(cust?.notes || '');
    setStatus(cust?.status || 'active');
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !EMAIL_PATTERN.test(email.trim())) {
      setError('Enter a valid customer name and email address.');
      return;
    }
    setSaving(true);
    try {
      await saveCustomer({
        uid,
        businessId: business.businessId,
        existingId: editing?.customerId,
        name: name.trim(),
        email: email.trim(),
        phone: phone.trim(),
        address: address.trim(),
        notes: notes.trim(),
        status,
      });
      setModalOpen(false);
      await onReload(editing ? 'Customer updated.' : 'Customer added.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save customer.');
    } finally {
      setSaving(false);
    }
  };

  const filtered = customers.filter((c) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return c.name.toLowerCase().includes(q) || c.email.toLowerCase().includes(q);
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-[#526058] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            className={`${inputClass} pl-9`}
            placeholder="Search customers…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <button type="button" onClick={() => openModal(null)} className={primaryBtnClass}>
          <Plus className="w-4 h-4" />
          Add customer
        </button>
      </div>

      <div className="bg-[#FBFCFA] border border-[#DFE4E0] rounded-lg overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-8 text-center text-sm text-[#526058]">
            {customers.length === 0 ? 'No customers added yet.' : 'No customers match your search.'}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-[#DFE4E0] bg-[#F6F7F5] text-xs font-medium text-[#526058]">
                  <th className="px-4 py-3">Customer</th>
                  <th className="px-4 py-3">Phone</th>
                  <th className="px-4 py-3 text-right">Quotations</th>
                  <th className="px-4 py-3 text-right">Total value</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#DFE4E0]">
                {filtered.map((c) => {
                  const custQuotes = quotations.filter((q) => q.customerId === c.customerId);
                  const totalValue = custQuotes.reduce((s, q) => s + q.amount, 0);
                  return (
                    <tr key={c.customerId} className="hover:bg-[#F6F7F5]/60 transition-colors">
                      <td className="px-4 py-3.5">
                        <button
                          type="button"
                          onClick={() => setViewing(c)}
                          className="font-medium text-[#1C2420] hover:underline underline-offset-4 text-left cursor-pointer"
                        >
                          {c.name}
                        </button>
                        <p className="text-xs text-[#526058]">{c.email}</p>
                      </td>
                      <td className="px-4 py-3.5 text-xs text-[#526058] font-mono tabular-nums whitespace-nowrap">
                        {c.phone || '—'}
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono tabular-nums text-[#1C2420]">
                        {custQuotes.length}
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono tabular-nums text-[#1C2420]">
                        {formatCurrency(totalValue, business.currency)}
                      </td>
                      <td className="px-4 py-3.5 text-xs capitalize text-[#526058]">{c.status}</td>
                      <td className="px-4 py-3.5 text-right">
                        <button
                          type="button"
                          onClick={() => openModal(c)}
                          aria-label="Edit customer"
                          className="min-w-[36px] min-h-[36px] inline-flex items-center justify-center rounded-md text-[#526058] hover:text-[#1C2420] hover:bg-[#E5ECE8]/70 cursor-pointer"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editing ? 'Edit customer' : 'Add customer'}>
        <form onSubmit={handleSave} className="space-y-4">
          {error && <NoticeBanner tone="error" message={error} onDismiss={() => setError(null)} />}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className={labelClass} htmlFor="cust-name">Name</label>
              <input id="cust-name" className={inputClass} value={name} onChange={(e) => setName(e.target.value)} required maxLength={120} />
            </div>
            <div>
              <label className={labelClass} htmlFor="cust-email">Email</label>
              <input id="cust-email" type="email" className={inputClass} value={email} onChange={(e) => setEmail(e.target.value)} required maxLength={254} />
            </div>
            <div>
              <label className={labelClass} htmlFor="cust-phone">Phone</label>
              <input id="cust-phone" className={inputClass} value={phone} onChange={(e) => setPhone(e.target.value)} maxLength={40} />
            </div>
            <div>
              <label className={labelClass} htmlFor="cust-status">Status</label>
              <select id="cust-status" className={inputClass} value={status} onChange={(e) => setStatus(e.target.value as Customer['status'])}>
                <option value="lead">Lead</option>
                <option value="active">Active</option>
                <option value="won">Won</option>
                <option value="inactive">Inactive</option>
              </select>
            </div>
          </div>
          <div>
            <label className={labelClass} htmlFor="cust-addr">Service address</label>
            <input id="cust-addr" className={inputClass} value={address} onChange={(e) => setAddress(e.target.value)} maxLength={240} />
          </div>
          <div>
            <label className={labelClass} htmlFor="cust-notes">Notes</label>
            <textarea id="cust-notes" rows={2} className={`${inputClass} min-h-[76px]`} value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={1500} />
          </div>
          <div className="pt-4 border-t border-[#DFE4E0] flex justify-end gap-3">
            <button type="button" onClick={() => setModalOpen(false)} className={secondaryBtnClass}>Cancel</button>
            <button type="submit" disabled={saving} className={primaryBtnClass}>
              {saving ? 'Saving…' : 'Save customer'}
            </button>
          </div>
        </form>
      </Modal>

      <Modal open={Boolean(viewing)} onClose={() => setViewing(null)} title={viewing?.name || 'Customer'}>
        {viewing && (
          <div className="space-y-4 text-sm">
            <div className="text-[#526058] space-y-1 pb-4 border-b border-[#DFE4E0]">
              <p>{viewing.email}</p>
              {viewing.phone && <p className="font-mono tabular-nums">{viewing.phone}</p>}
              {viewing.address && <p>{viewing.address}</p>}
            </div>
            <div>
              <p className="text-xs font-medium text-[#526058] mb-2">Quotation history</p>
              {quotations.filter((q) => q.customerId === viewing.customerId).length === 0 ? (
                <p className="text-xs text-[#526058]">No quotations yet.</p>
              ) : (
                <div className="divide-y divide-[#DFE4E0] border border-[#DFE4E0] rounded-md">
                  {quotations
                    .filter((q) => q.customerId === viewing.customerId)
                    .map((q) => (
                      <div key={q.quotationId} className="p-3 flex items-center justify-between gap-3 text-xs">
                        <div>
                          <p className="font-medium text-[#1C2420]">{q.jobTitle}</p>
                          <p className="text-[#526058]">{formatShortDate(q.quoteDate)}</p>
                        </div>
                        <div className="text-right">
                          <p className="font-mono tabular-nums text-[#1C2420]">{formatCurrency(q.amount, business.currency)}</p>
                          <p className={statusTextTone(q.status)}>{q.status}</p>
                        </div>
                      </div>
                    ))}
                </div>
              )}
            </div>
            <p className="text-xs text-[#526058]">
              {conversations.filter((c) => c.customerId === viewing.customerId).length} logged conversation message(s).
            </p>
          </div>
        )}
      </Modal>
    </div>
  );
}
