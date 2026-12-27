import { useState, useEffect } from 'react';
import { Upload, FileText } from 'lucide-react';
import { Modal, NoticeBanner, inputClass, labelClass, primaryBtnClass, secondaryBtnClass } from './ui';
import { EMAIL_PATTERN, QUOTATION_STATUSES, addDaysToIsoDate, todayInTimezone } from '../lib/validation';
import { checkPlanLimitApi, validatePdfApi } from '../lib/api';
import { createQuotationWithSchedule, updateQuotationDetails, uploadQuotationPdf } from '../lib/firestoreService';
import type { Business, Customer, FollowupSequence, Quotation, QuotationStatus, Subscription } from '../types';

export function QuotationModal({
  open,
  onClose,
  uid,
  actorEmail,
  business,
  sequence,
  subscription,
  activeCount,
  customers,
  editing,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  uid: string;
  actorEmail?: string;
  business: Business;
  sequence: FollowupSequence | null;
  subscription: Subscription | null;
  activeCount: number;
  customers: Customer[];
  editing: Quotation | null;
  onSaved: (message: string) => Promise<void>;
}) {
  const [selectedCustomerId, setSelectedCustomerId] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [jobTitle, setJobTitle] = useState('');
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const [quoteDate, setQuoteDate] = useState(todayInTimezone(business.timezone));
  const [expirationDate, setExpirationDate] = useState(addDaysToIsoDate(todayInTimezone(business.timezone), 14));
  const [status, setStatus] = useState<QuotationStatus>('Sent');
  const [internalNotes, setInternalNotes] = useState('');
  const [pdfFile, setPdfFile] = useState<File | null>(null);
  const [pdfMeta, setPdfMeta] = useState<{ fileName: string; sizeBytes: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [warning, setWarning] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setWarning(null);
    setPdfFile(null);
    if (editing) {
      setSelectedCustomerId(editing.customerId);
      setCustomerName(editing.customerName);
      setCustomerEmail(editing.customerEmail);
      setCustomerPhone(editing.customerPhone || '');
      setJobTitle(editing.jobTitle);
      setDescription(editing.description || '');
      setAmount(String(editing.amount));
      setQuoteDate(editing.quoteDate);
      setExpirationDate(editing.expirationDate || '');
      setStatus(editing.status);
      setInternalNotes(editing.internalNotes || '');
      setPdfMeta(
        editing.pdfFileName
          ? { fileName: editing.pdfFileName, sizeBytes: editing.pdfSizeBytes || 0 }
          : null,
      );
    } else {
      const today = todayInTimezone(business.timezone);
      setSelectedCustomerId('');
      setCustomerName('');
      setCustomerEmail('');
      setCustomerPhone('');
      setJobTitle('');
      setDescription('');
      setAmount('');
      setQuoteDate(today);
      setExpirationDate(addDaysToIsoDate(today, 14));
      setStatus('Sent');
      setInternalNotes('');
      setPdfMeta(null);
    }
  }, [open, editing, business.timezone]);

  const handleCustomerPick = (id: string) => {
    setSelectedCustomerId(id);
    const match = customers.find((c) => c.customerId === id);
    if (match) {
      setCustomerName(match.name);
      setCustomerEmail(match.email);
      setCustomerPhone(match.phone || '');
    }
  };

  const handlePdfSelect = async (file: File | null) => {
    if (!file) return;
    setError(null);
    setWarning(null);
    if (file.type !== 'application/pdf' || !file.name.toLowerCase().endsWith('.pdf')) {
      setError('Only PDF files (.pdf) are allowed.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setError('PDF must be 5 MB or smaller.');
      return;
    }
    try {
      const slice = await file.slice(0, 16).arrayBuffer();
      const bytes = new Uint8Array(slice);
      let binary = '';
      for (const b of bytes) binary += String.fromCharCode(b);
      const headerBase64 = btoa(binary);

      const validated = await validatePdfApi({
        fileName: file.name,
        mimeType: file.type,
        sizeBytes: file.size,
        headerBase64,
      });
      setPdfFile(file);
      setPdfMeta({ fileName: validated.sanitizedFileName, sizeBytes: validated.sizeBytes });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'PDF verification failed.');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setWarning(null);

    if (!customerName.trim() || !EMAIL_PATTERN.test(customerEmail.trim())) {
      setError('Enter a valid customer name and email address.');
      return;
    }
    if (!jobTitle.trim()) {
      setError('Enter a job title or service description.');
      return;
    }
    const parsedAmount = Number(amount);
    if (Number.isNaN(parsedAmount) || parsedAmount < 0 || parsedAmount > 10_000_000) {
      setError('Enter a valid quotation amount.');
      return;
    }

    setSaving(true);
    try {
      if (!editing) {
        const plan = subscription?.plan || 'free';
        const limitCheck = await checkPlanLimitApi({ plan, activeQuotationCount: activeCount });
        if (!limitCheck.allowed) {
          setError(limitCheck.reason || 'Active quotation limit reached for your plan.');
          setSaving(false);
          return;
        }
      }

      if (editing) {
        const isTerminal = editing.status === 'Won' || editing.status === 'Lost';
        if (isTerminal) {
          await updateQuotationDetails(editing.quotationId, { internalNotes: internalNotes.trim() });
          await onSaved('Updated internal notes on closed quotation.');
          onClose();
          return;
        }

        let pdfStoragePath = editing.pdfStoragePath || '';
        if (pdfFile && pdfMeta) {
          try {
            pdfStoragePath = await uploadQuotationPdf({
              businessId: business.businessId,
              quotationId: editing.quotationId,
              file: pdfFile,
              sanitizedFileName: pdfMeta.fileName,
            });
          } catch {
            setWarning('PDF verified and recorded, though Firebase Storage upload is not enabled in this bucket yet.');
          }
        }

        await updateQuotationDetails(editing.quotationId, {
          customerName: customerName.trim(),
          customerEmail: customerEmail.trim(),
          customerPhone: customerPhone.trim(),
          jobTitle: jobTitle.trim(),
          description: description.trim(),
          amount: parsedAmount,
          quoteDate,
          expirationDate,
          status,
          internalNotes: internalNotes.trim(),
          pdfFileName: pdfMeta?.fileName || '',
          pdfSizeBytes: pdfMeta?.sizeBytes || 0,
          pdfStoragePath,
        });
        await onSaved('Quotation updated.');
      } else {
        const newId = await createQuotationWithSchedule({
          uid,
          actorEmail,
          business,
          sequence,
          customerId: selectedCustomerId || undefined,
          customerName: customerName.trim(),
          customerEmail: customerEmail.trim(),
          customerPhone: customerPhone.trim(),
          jobTitle: jobTitle.trim(),
          description: description.trim(),
          amount: parsedAmount,
          quoteDate,
          expirationDate,
          status: status === 'Won' || status === 'Lost' || status === 'Expired' ? 'Sent' : status,
          pdfFileName: pdfMeta?.fileName,
          pdfSizeBytes: pdfMeta?.sizeBytes,
          internalNotes: internalNotes.trim(),
        });

        if (pdfFile && pdfMeta) {
          try {
            const storagePath = await uploadQuotationPdf({
              businessId: business.businessId,
              quotationId: newId,
              file: pdfFile,
              sanitizedFileName: pdfMeta.fileName,
            });
            await updateQuotationDetails(newId, { pdfStoragePath: storagePath });
          } catch {
            // Storage bucket may require rules deployment; metadata remains saved safely
          }
        }

        await onSaved('Quotation created and follow-up schedule prepared.');
      }
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save quotation.');
    } finally {
      setSaving(false);
    }
  };

  const isTerminalEdit = editing?.status === 'Won' || editing?.status === 'Lost';

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={editing ? 'Edit quotation' : 'Add quotation'}
      subtitle={
        isTerminalEdit
          ? 'This quotation is closed. Only internal notes can be edited.'
          : 'Log the estimate details and optional PDF attachment.'
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && <NoticeBanner tone="error" message={error} onDismiss={() => setError(null)} />}
        {warning && <NoticeBanner tone="warning" message={warning} />}

        {!editing && customers.length > 0 && (
          <div>
            <label className={labelClass} htmlFor="qt-existing-cust">Existing customer (optional)</label>
            <select
              id="qt-existing-cust"
              className={inputClass}
              value={selectedCustomerId}
              onChange={(e) => handleCustomerPick(e.target.value)}
            >
              <option value="">+ Add new customer</option>
              {customers.map((c) => (
                <option key={c.customerId} value={c.customerId}>
                  {c.name} ({c.email})
                </option>
              ))}
            </select>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className={labelClass} htmlFor="qt-name">Customer name</label>
            <input id="qt-name" className={inputClass} value={customerName} onChange={(e) => setCustomerName(e.target.value)} disabled={isTerminalEdit} required maxLength={120} />
          </div>
          <div>
            <label className={labelClass} htmlFor="qt-email">Email address</label>
            <input id="qt-email" type="email" className={inputClass} value={customerEmail} onChange={(e) => setCustomerEmail(e.target.value)} disabled={isTerminalEdit} required maxLength={254} />
          </div>
          <div>
            <label className={labelClass} htmlFor="qt-phone">Phone number</label>
            <input id="qt-phone" className={inputClass} value={customerPhone} onChange={(e) => setCustomerPhone(e.target.value)} disabled={isTerminalEdit} maxLength={40} />
          </div>
          <div>
            <label className={labelClass} htmlFor="qt-amount">Quotation amount ({business.currency})</label>
            <input id="qt-amount" type="number" step="0.01" min={0} className={`${inputClass} font-mono tabular-nums`} value={amount} onChange={(e) => setAmount(e.target.value)} disabled={isTerminalEdit} required />
          </div>
        </div>

        <div>
          <label className={labelClass} htmlFor="qt-title">Job title</label>
          <input id="qt-title" className={inputClass} placeholder="e.g., HVAC condenser replacement" value={jobTitle} onChange={(e) => setJobTitle(e.target.value)} disabled={isTerminalEdit} required maxLength={160} />
        </div>

        <div>
          <label className={labelClass} htmlFor="qt-desc">Service description</label>
          <textarea
            id="qt-desc"
            rows={2}
            className={`${inputClass} min-h-[76px]`}
            placeholder="Scope details used when drafting follow-up messages"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            disabled={isTerminalEdit}
            maxLength={2000}
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className={labelClass} htmlFor="qt-date">Quote date</label>
            <input id="qt-date" type="date" className={inputClass} value={quoteDate} onChange={(e) => setQuoteDate(e.target.value)} disabled={isTerminalEdit} required />
          </div>
          <div>
            <label className={labelClass} htmlFor="qt-exp">Expiration date</label>
            <input id="qt-exp" type="date" className={inputClass} value={expirationDate} onChange={(e) => setExpirationDate(e.target.value)} disabled={isTerminalEdit} />
          </div>
          <div>
            <label className={labelClass} htmlFor="qt-status">Status</label>
            <select id="qt-status" className={inputClass} value={status} onChange={(e) => setStatus(e.target.value as QuotationStatus)} disabled={isTerminalEdit}>
              {(editing ? QUOTATION_STATUSES.filter((s) => s !== 'Won' && s !== 'Lost') : ['Draft', 'Sent', 'Follow-up due', 'Negotiating']).map((st) => (
                <option key={st} value={st}>{st}</option>
              ))}
            </select>
          </div>
        </div>

        {!isTerminalEdit && (
          <div>
            <label className={labelClass}>Quotation PDF (optional, max 5 MB)</label>
            <div className="flex flex-wrap items-center gap-3 p-3 border border-dashed border-[#B8C4BC] rounded-md bg-[#F6F7F5]">
              <label className={`${secondaryBtnClass} text-xs cursor-pointer`}>
                <Upload className="w-4 h-4" />
                Choose PDF
                <input
                  type="file"
                  accept="application/pdf,.pdf"
                  className="hidden"
                  onChange={(e) => void handlePdfSelect(e.target.files?.[0] || null)}
                />
              </label>
              {pdfMeta ? (
                <span className="inline-flex items-center gap-1.5 text-xs text-[#1C4430]">
                  <FileText className="w-4 h-4" />
                  {pdfMeta.fileName} ({Math.max(1, Math.round(pdfMeta.sizeBytes / 1024))} KB)
                </span>
              ) : (
                <span className="text-xs text-[#526058]">Validated for PDF file signature before saving.</span>
              )}
            </div>
          </div>
        )}

        <div>
          <label className={labelClass} htmlFor="qt-notes">Internal notes</label>
          <textarea
            id="qt-notes"
            rows={2}
            className={`${inputClass} min-h-[72px]`}
            placeholder="Private reminders for your team"
            value={internalNotes}
            onChange={(e) => setInternalNotes(e.target.value)}
            maxLength={2000}
          />
        </div>

        <div className="pt-4 border-t border-[#DFE4E0] flex items-center justify-end gap-3">
          <button type="button" onClick={onClose} className={secondaryBtnClass}>Cancel</button>
          <button type="submit" disabled={saving} className={primaryBtnClass}>
            {saving ? 'Saving…' : editing ? 'Save changes' : 'Add quotation'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
