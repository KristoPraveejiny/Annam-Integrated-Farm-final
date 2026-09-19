import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { FiFileText, FiX } from 'react-icons/fi';
import { Button } from './Button';
import { getTerms } from '../../content/terms';

type TermsModalProps = {
  open: boolean;
  /** The role selected on the register form - the terms differ per role. */
  role: string;
  onClose: () => void;
  onAccept: () => void;
};

// A scrollable reader for the registration terms. ConfirmDialog cannot be reused here:
// its body is a single string in a narrow panel, with no scroll container.
export function TermsModal({ open, role, onClose, onAccept }: TermsModalProps) {
  const { t, i18n } = useTranslation();

  // Escape closes, and the page behind must not scroll while the reader is open.
  useEffect(() => {
    if (!open) return;

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, onClose]);

  if (!open) return null;

  const terms = getTerms(i18n.language, role);

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={terms.title}
    >
      <div
        className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl border border-white/10 bg-slate-900 shadow-2xl"
        onClick={event => event.stopPropagation()}
      >
        <div className="flex items-start gap-4 border-b border-white/10 p-6">
          <div className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-emerald-500/15 text-emerald-300">
            <FiFileText className="text-xl" />
          </div>
          <div className="min-w-0 flex-1">
            <h3 className="text-xl font-bold text-white">{terms.title}</h3>
            <p className="mt-1 text-xs font-semibold uppercase tracking-[0.18em] text-slate-400">
              {t('Last updated')}: {terms.updated}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('Close')}
            className="grid h-9 w-9 shrink-0 place-items-center rounded-xl text-slate-400 transition-colors hover:bg-white/10 hover:text-white"
          >
            <FiX />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-5">
          <p className="text-sm leading-6 text-slate-300">{terms.intro}</p>

          {terms.sections.map(section => (
            <section key={section.heading} className="mt-6">
              <h4 className="text-base font-bold text-emerald-300">{section.heading}</h4>
              <ol className="mt-3 list-decimal space-y-3 pl-5 text-sm leading-6 text-slate-300 marker:font-semibold marker:text-slate-500">
                {section.clauses.map((clause, index) => (
                  <li key={index}>{clause}</li>
                ))}
              </ol>
            </section>
          ))}
        </div>

        <div className="flex flex-col-reverse gap-3 border-t border-white/10 p-6 sm:flex-row sm:justify-end">
          <Button variant="ghost" type="button" onClick={onClose}>
            {t('Close')}
          </Button>
          <Button type="button" onClick={onAccept}>
            {t('I Agree')}
          </Button>
        </div>
      </div>
    </div>
  );
}
