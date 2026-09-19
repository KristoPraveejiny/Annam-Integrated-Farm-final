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
          clobber the toggled value. pr-11 keeps the text clear of the button. */}
      <input {...props} type={visible ? 'text' : 'password'} className={`${className} pr-11`} />
      <button
        type="button"
        onClick={() => setVisible(current => !current)}
        aria-label={visible ? t('Hide password') : t('Show password')}
        aria-pressed={visible}
        className="absolute inset-y-0 right-0 flex items-center rounded-r-2xl px-3.5 text-white/45 outline-none transition hover:text-white/85 focus-visible:text-white/85 focus-visible:ring-2 focus-visible:ring-emerald-400/40"
      >
        {visible ? <FiEyeOff aria-hidden="true" /> : <FiEye aria-hidden="true" />}
      </button>
    </div>
  );
}
