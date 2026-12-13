import { InputHTMLAttributes, useState } from 'react';
import { FiEye, FiEyeOff } from 'react-icons/fi';
import { useTranslation } from 'react-i18next';

type PasswordInputProps = InputHTMLAttributes<HTMLInputElement>;

/**
 * A password box with a reveal toggle.
 *
 * The visibility state lives here rather than in the caller, so every instance
 * toggles on its own - revealing Password must not also reveal Confirm Password.
 */
export function PasswordInput({ className = '', ...props }: PasswordInputProps) {
  const { t } = useTranslation();
  const [visible, setVisible] = useState(false);

  return (
    <div className="relative">
      {/* type is set after the spread so a caller's type="password" cannot
          clobber the toggled value. The right padding matches the toggle's full
          width (12px + 28px chip + 12px) so typed text never runs under it. */}
      <input {...props} type={visible ? 'text' : 'password'} className={`${className} pr-[3.25rem]`} />
      <button
        type="button"
        onClick={() => setVisible(current => !current)}
        aria-label={visible ? t('Hide password') : t('Show password')}
        aria-pressed={visible}
        className="absolute inset-y-0 right-0 flex items-center rounded-r-2xl px-3 outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/40"
      >
        {/* The icon sits in its own tinted chip rather than floating on the
            field: at white/45 it washed out against the light backgrounds the
            input can take (notably Chrome's autofill fill). */}
        <span className="grid h-7 w-7 place-items-center rounded-full bg-white/15 text-base text-white ring-1 ring-white/25 transition hover:bg-emerald-400/25 hover:ring-emerald-300/50">
          {visible ? <FiEyeOff aria-hidden="true" /> : <FiEye aria-hidden="true" />}
        </span>
      </button>
    </div>
  );
}
