import React, { useEffect, useId, useRef, useState } from 'react';
import { AlertTriangle, HelpCircle, X } from 'lucide-react';
import { useDialogStore } from '../store/dialogStore';
import { useFocusTrap } from '../lib/useFocusTrap';

export const DialogHost: React.FC = () => {
  const request = useDialogStore(s => s.request);
  const close = useDialogStore(s => s.close);
  const [value, setValue] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  const overlayRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const messageId = useId();

  useFocusTrap(!!request, overlayRef);

  useEffect(() => {
    if (!request) return;
    setValue(request.kind === 'prompt' ? request.defaultValue : '');
    const timer = window.setTimeout(() => {
      if (request.kind === 'prompt') inputRef.current?.focus();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [request]);

  useEffect(() => {
    if (!request) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        close(request.kind === 'confirm' ? false : null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [close, request]);

  if (!request) return null;

  const isDanger = request.kind !== 'choice' && request.tone === 'danger';
  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    if (request.kind === 'choice') return;
    close(request.kind === 'confirm' ? true : value);
  };

  return (
    <div
      ref={overlayRef}
      className="mobile-sheet overlay-scroll desktop-scrollbar fixed inset-0 z-[3000] flex items-center justify-center bg-slate-950/45 backdrop-blur-[2px] p-4"
      role="presentation"
      onMouseDown={event => {
        if (event.target === event.currentTarget) close(request.kind === 'confirm' ? false : null);
      }}
    >
      <div
        className="w-full max-w-md overflow-hidden rounded-[var(--radius-xl)] border border-[color:var(--border-subtle)] bg-[color:var(--surface)] text-[color:var(--text-primary)] shadow-[var(--shadow-modal)]"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={messageId}
        onMouseDown={event => event.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 border-b border-(--border-neutral) bg-(--brand-deep) px-5 py-4 text-white">
          <div className="flex items-start gap-3">
            {isDanger ? <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-300" aria-hidden="true" /> : <HelpCircle className="mt-0.5 h-5 w-5 shrink-0 text-sky-300" aria-hidden="true" />}
            <div>
              <h2 id={titleId} className="text-base font-semibold leading-tight">{request.title}</h2>
              <p id={messageId} className="mt-1 text-sm leading-5 text-slate-200">{request.message}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => close(request.kind === 'confirm' ? false : null)}
            className="rounded p-1 text-slate-300 transition-colors hover:bg-white/10 hover:text-white"
            aria-label="Close dialog"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5 p-5">
          {request.kind === 'prompt' && (
            <div>
              <label htmlFor="dialog-prompt-input" className="mb-1.5 block text-sm font-semibold text-(--ink)">
                {request.label}
              </label>
              <input
                ref={inputRef}
                id="dialog-prompt-input"
                type={request.inputType}
                value={value}
                onChange={event => setValue(event.target.value)}
                placeholder={request.placeholder}
                className="w-full rounded border border-slate-300 bg-white px-3 py-2.5 text-sm text-(--ink) shadow-xs transition focus:border-(--brand-light) focus:outline-hidden focus:ring-3 focus:ring-blue-500/25"
              />
            </div>
          )}

          {request.kind === 'choice' && (
            <div className="flex flex-col gap-2">
              {request.options.map(option => (
                <button
                  key={option.value}
                  type="button"
                  onClick={() => close(option.value)}
                  className={`min-h-11 rounded px-4 py-2.5 text-left text-sm font-semibold text-white transition-colors ${
                    option.tone === 'danger'
                      ? 'bg-(--red) hover:bg-(--red-dark)'
                      : option.tone === 'primary'
                        ? 'bg-(--brand) hover:bg-(--brand-dark)'
                        : 'bg-slate-700 hover:bg-slate-800'
                  }`}
                >
                  <span>{option.label}</span>
                  {option.description && <span className="mt-0.5 block text-xs font-normal text-white/80">{option.description}</span>}
                </button>
              ))}
            </div>
          )}

          <div className="flex flex-wrap justify-end gap-2 border-t border-slate-200 pt-4">
            <button
              type="button"
              onClick={() => close(request.kind === 'confirm' ? false : null)}
              className="min-h-9 rounded border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50"
            >
              {request.cancelLabel}
            </button>
            {request.kind !== 'choice' && (
              <button
                type="submit"
                className={`min-h-9 rounded px-4 py-2 text-sm font-semibold text-white transition-colors ${
                  isDanger ? 'bg-(--red) hover:bg-(--red-dark)' : 'bg-(--brand) hover:bg-(--brand-dark)'
                }`}
              >
                {request.confirmLabel}
              </button>
            )}
          </div>
        </form>
      </div>
    </div>
  );
};
