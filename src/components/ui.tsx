import React from 'react';
import { X } from 'lucide-react';
import type { QuotationStatus } from '../types';

/**
 * Clean unboxed typographic status indicator (no pill capsules, never hue-only).
 */
export function statusTextTone(status: QuotationStatus): string {
  switch (status) {
    case 'Won':
      return 'text-[#1C4430] font-medium';
    case 'Customer replied':
    case 'Negotiating':
      return 'text-[#1C4430] font-medium';
    case 'Follow-up due':
      return 'text-[#9A5B06] font-medium';
    case 'Lost':
    case 'Expired':
      return 'text-[#992F2F] font-medium';
    case 'Sent':
      return 'text-[#2D4739]';
    default:
      return 'text-[#526058]';
  }
}

export function Modal({
  open,
  title,
  subtitle,
  onClose,
  maxWidth = 'max-w-xl',
  children,
}: {
  open: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  maxWidth?: string;
  children: React.ReactNode;
}) {
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0F2419]/45"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className={`w-full ${maxWidth} max-h-[90vh] flex flex-col bg-[#FBFCFA] border border-[#DFE4E0] rounded-lg overflow-hidden`}>
        <div className="flex items-start justify-between gap-4 px-6 py-4 border-b border-[#DFE4E0]">
          <div>
            <h2 className="text-lg font-semibold text-[#1C2420]">{title}</h2>
            {subtitle && <p className="text-xs text-[#526058] mt-0.5">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-md text-[#526058] hover:text-[#1C2420] hover:bg-[#E5ECE8]/70 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="overflow-y-auto p-6">{children}</div>
      </div>
    </div>
  );
}

export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel,
  danger = false,
  onConfirm,
  onCancel,
  busy = false,
}: {
  open: boolean;
  title: string;
  message: string;
  confirmLabel: string;
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
  busy?: boolean;
}) {
  return (
    <Modal open={open} title={title} onClose={onCancel} maxWidth="max-w-md">
      <p className="text-sm text-[#526058] leading-relaxed mb-6">{message}</p>
      <div className="flex items-center justify-end gap-3">
        <button
          type="button"
          onClick={onCancel}
          disabled={busy}
          className="min-h-[44px] px-4 py-2 text-sm font-medium text-[#1C2420] border border-[#DFE4E0] rounded-md hover:bg-[#E5ECE8]/60 transition-colors cursor-pointer"
        >
          Cancel
        </button>
        <button
          type="button"
          onClick={onConfirm}
          disabled={busy}
          className={`min-h-[44px] px-4 py-2 text-sm font-medium rounded-md transition-colors cursor-pointer disabled:opacity-60 ${
            danger
              ? 'bg-[#992F2F] text-[#FBFCFA] hover:bg-[#7F2424]'
              : 'bg-[#1C4430] text-[#F6F7F5] hover:bg-[#163324]'
          }`}
        >
          {busy ? 'Working…' : confirmLabel}
        </button>
      </div>
    </Modal>
  );
}

export function NoticeBanner({
  tone = 'info',
  message,
  onDismiss,
}: {
  tone?: 'info' | 'success' | 'warning' | 'error';
  message: string;
  onDismiss?: () => void;
}) {
  const styles = {
    info: 'bg-[#F1F5F2] border-[#DFE4E0] text-[#1C2420]',
    success: 'bg-[#E5ECE8] border-[#B8CBBE] text-[#163324]',
    warning: 'bg-[#FBF5E8] border-[#E7D3A6] text-[#6E4206]',
    error: 'bg-[#FBF0F0] border-[#E3BABA] text-[#7F2424]',
  }[tone];

  return (
    <div className={`flex items-start justify-between gap-3 px-4 py-3 border rounded-md text-sm ${styles}`} role="status">
      <span>{message}</span>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss message"
          className="text-current opacity-70 hover:opacity-100 cursor-pointer shrink-0"
        >
          <X className="w-4 h-4" />
        </button>
      )}
    </div>
  );
}

export function SafeImage({
  src,
  alt,
  className = '',
  fallbackTitle,
}: {
  src: string;
  alt: string;
  className?: string;
  fallbackTitle: string;
}) {
  const [failed, setFailed] = React.useState(false);

  if (failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-[#E5ECE8] border border-[#DFE4E0] text-[#1C4430] p-6 text-center ${className}`}
      >
        <span className="text-sm font-medium">{fallbackTitle}</span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}

export const inputClass =
  'w-full min-h-[44px] px-3 py-2 text-sm bg-[#FBFCFA] text-[#1C2420] border border-[#DFE4E0] rounded-md placeholder:text-[#7A8880] focus:border-[#1C4430] focus:outline-none transition-colors';

export const labelClass = 'block text-xs font-medium text-[#526058] mb-1.5';

export const primaryBtnClass =
  'min-h-[44px] inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-medium bg-[#1C4430] text-[#F6F7F5] rounded-md hover:bg-[#163324] transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed';

export const secondaryBtnClass =
  'min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium bg-[#FBFCFA] text-[#1C2420] border border-[#DFE4E0] rounded-md hover:bg-[#E5ECE8]/60 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50';
