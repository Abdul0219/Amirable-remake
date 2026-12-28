import React, { useId, useRef } from 'react';
import { X } from 'lucide-react';
import { useModalA11y } from '../../lib/useModalA11y';

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'success';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: 'sm' | 'md';
}

const BUTTON_CLASSES: Record<ButtonVariant, string> = {
  primary: 'ui-btn-primary',
  secondary: 'ui-btn-secondary',
  ghost: 'ui-btn-ghost',
  danger: 'ui-btn-danger',
  success: 'bg-[color:var(--green)] hover:bg-[color:var(--green-dark)] text-white border border-transparent rounded-[var(--radius-sm)] text-xs font-semibold px-4 py-2 shadow-xs',
};

export const Button: React.FC<ButtonProps> = ({
  variant = 'primary',
  size = 'md',
  className = '',
  type = 'button',
  ...rest
}) => (
  <button
    type={type}
    className={`inline-flex items-center justify-center gap-1.5 disabled:opacity-50 disabled:cursor-not-allowed ${
      size === 'sm' ? '!py-1 !px-2.5 !text-[11px]' : ''
    } ${BUTTON_CLASSES[variant]} ${className}`}
    {...rest}
  />
);

export const Card: React.FC<React.HTMLAttributes<HTMLDivElement> & { padded?: boolean }> = ({
  padded = true,
  className = '',
  ...rest
}) => (
  <div className={`ui-card ${padded ? 'p-5' : ''} ${className}`} {...rest} />
);

type BadgeTone = 'neutral' | 'success' | 'danger' | 'info' | 'warning';

const BADGE_CLASSES: Record<BadgeTone, string> = {
  neutral: 'bg-slate-100 text-slate-700 border-slate-200',
  success: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  danger: 'bg-rose-50 text-rose-800 border-rose-200',
  info: 'bg-blue-50 text-blue-800 border-blue-200',
  warning: 'bg-amber-50 text-amber-800 border-amber-200',
};

export const Badge: React.FC<{ tone?: BadgeTone; className?: string; children: React.ReactNode }> = ({
  tone = 'neutral',
  className = '',
  children
}) => (
  <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${BADGE_CLASSES[tone]} ${className}`}>
    {children}
  </span>
);

export const StatTile: React.FC<{
  label: string;
  value: React.ReactNode;
  hint?: string;
  tone?: BadgeTone;
  icon?: React.ReactNode;
}> = ({ label, value, hint, tone = 'neutral', icon }) => (
  <Card className="flex items-start justify-between gap-3 p-4">
    <div className="min-w-0">
      <div className="text-[11px] font-medium text-[color:var(--text-tertiary)]">{label}</div>
      <div className="mt-1 text-xl font-bold tracking-tight text-[color:var(--text-primary)] tabular-nums">{value}</div>
      {hint && <div className="mt-0.5 text-[11px] text-[color:var(--text-tertiary)]">{hint}</div>}
    </div>
    {icon && (
      <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--radius-md)] border ${BADGE_CLASSES[tone]}`}>
        {icon}
      </span>
    )}
  </Card>
);

export const Field: React.FC<{ label: string; htmlFor: string; required?: boolean; hint?: string; children: React.ReactNode }> = ({
  label, htmlFor, required, hint, children
}) => (
  <div>
    <label htmlFor={htmlFor} className="ui-label">
      {label}{required && <span className="text-rose-600"> *</span>}
    </label>
    {children}
    {hint && <p className="mt-1 text-[11px] text-[color:var(--text-tertiary)]">{hint}</p>}
  </div>
);

export interface ModalShellProps {
  title: string;
  subtitle?: string;
  icon?: React.ReactNode;
  onClose: () => void;
  children: React.ReactNode;
  footer?: React.ReactNode;
  maxWidthClass?: string;
  a11yActive?: boolean;
}

/** Modern modal frame: soft blurred backdrop, rounded elevation, consistent header/footer. */
export const ModalShell: React.FC<ModalShellProps> = ({
  title,
  subtitle,
  icon,
  onClose,
  children,
  footer,
  maxWidthClass = 'max-w-lg',
  a11yActive = true,
}) => {
  const overlayRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  useModalA11y(onClose, a11yActive, overlayRef);

  return (
    <div
      ref={overlayRef}
      className="mobile-sheet overlay-scroll desktop-scrollbar fixed inset-0 z-[1200] flex items-center justify-center bg-slate-950/45 backdrop-blur-[2px] p-4"
      role="presentation"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className={`w-full ${maxWidthClass} overflow-hidden rounded-[var(--radius-xl)] border border-[color:var(--border-subtle)] bg-[color:var(--surface)] shadow-[var(--shadow-modal)]`}
      >
        <div className="flex items-start justify-between gap-3 border-b border-[color:var(--border-subtle)] px-6 py-4">
          <div className="flex items-start gap-3 min-w-0">
            {icon && (
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--radius-md)] bg-[color:var(--accent-soft-bg)] text-[color:var(--accent-soft-fg)]">
                {icon}
              </span>
            )}
            <div className="min-w-0">
              <h2 id={titleId} className="text-base font-bold text-[color:var(--text-primary)] leading-tight">{title}</h2>
              {subtitle && <p className="mt-0.5 text-xs text-[color:var(--text-tertiary)]">{subtitle}</p>}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="rounded-[var(--radius-sm)] p-1.5 text-[color:var(--text-tertiary)] hover:bg-[color:var(--surface-hover)] hover:text-[color:var(--text-primary)]"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
        <div className="px-6 py-5">{children}</div>
        {footer && (
          <div className="flex justify-end gap-2 border-t border-[color:var(--border-subtle)] bg-[color:var(--surface-subtle)] px-6 py-3.5">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
};
