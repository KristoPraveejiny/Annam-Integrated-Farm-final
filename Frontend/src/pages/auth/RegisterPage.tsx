import { Link, useNavigate } from 'react-router-dom';
import type { InputHTMLAttributes } from 'react';
import { AuthLayout } from './AuthLayout';
import { Button } from '../../components/ui/Button';
import { PasswordInput } from '../../components/ui/PasswordInput';
import { TermsModal } from '../../components/ui/TermsModal';
import { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { notifyError, notifySuccess } from '../../utils/notifications';

import { sendSignupOtp, verifySignupOtp } from '../../api/auth';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Self-registration is limited to these roles; Super Admin and Farm Manager
// accounts are created by an administrator.
const SELECTABLE_ROLES = ['Farmer', 'Customer'] as const;

// The single source of truth for password strength: the checklist below the field and
// the submit-time validation both read this list, so what the user is told to do and
// what is actually enforced cannot drift apart.
const PASSWORD_RULES = [
  { id: 'length', label: 'Between 8 and 12 characters', test: (v: string) => v.length >= 8 && v.length <= 12 },
  { id: 'upper', label: 'One uppercase letter (A-Z)', test: (v: string) => /[A-Z]/.test(v) },
  { id: 'lower', label: 'One lowercase letter (a-z)', test: (v: string) => /[a-z]/.test(v) },
  { id: 'number', label: 'One number (0-9)', test: (v: string) => /\d/.test(v) },
  { id: 'special', label: 'One special character (!@#$...)', test: (v: string) => /[^A-Za-z0-9]/.test(v) },
] as const;

export default function RegisterPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [role, setRole] = useState('Farmer');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [otp, setOtp] = useState('');
  const [isOtpSent, setIsOtpSent] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [otpTimer, setOtpTimer] = useState<number>(0);
  const [otpExpired, setOtpExpired] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState('');
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [showTerms, setShowTerms] = useState(false);

  // Start timer after OTP is sent
  const startOtpTimer = () => {
    setOtpTimer(300); // 5 minutes = 300 seconds
    setOtpExpired(false);
  };

  // Countdown effect
  useEffect(() => {
    if (otpTimer > 0) {
      const id = setTimeout(() => setOtpTimer(otpTimer - 1), 1000);
      return () => clearTimeout(id);
    }
  }, [otpTimer]);

  // Mark OTP as expired when timer reaches zero
  useEffect(() => {
    if (otpTimer === 0 && isOtpSent) {
      setOtpExpired(true);
    }
  }, [otpTimer, isOtpSent]);

  // Format timer display
  const formatTimer = (seconds: number) => {
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    return `${m}:${s.toString().padStart(2, '0')}`;
  };

  const clearError = (field: string) => {
    setErrors(current => {
      if (!current[field]) return current;
      const next = { ...current };
      delete next[field];
      return next;
    });
  };

  const validateDetails = () => {
    const nextErrors: Record<string, string> = {};

    if (!name.trim()) {
      nextErrors.name = t('Full name is required');
    }

    if (!email.trim()) {
      nextErrors.email = t('Email is required');
    } else if (!EMAIL_REGEX.test(email.trim())) {
      nextErrors.email = t('Please enter a valid email address');
    }

    const phoneDigits = phone.replace(/\D/g, '');
    if (!phoneDigits) {
      nextErrors.phone = t('Phone number is required');
    } else if (phoneDigits.length !== 10) {
      nextErrors.phone = t('Phone number must contain exactly 10 digits');
    }

    if (!role) {
      nextErrors.role = t('Please select a user role');
    } else if (!SELECTABLE_ROLES.includes(role as (typeof SELECTABLE_ROLES)[number])) {
      nextErrors.role = t('Please select a valid user role');
    }

    if (!password) {
      nextErrors.password = t('Password is required');
    } else if (PASSWORD_RULES.some(rule => !rule.test(password))) {
      nextErrors.password = t('Password does not meet all the requirements listed below');
    }

    if (!confirmPassword) {
      nextErrors.confirmPassword = t('Please confirm your password');
    } else if (password !== confirmPassword) {
      nextErrors.confirmPassword = t('Passwords do not match');
    }

    if (!acceptedTerms) {
      nextErrors.terms = t('You must accept the Terms & Conditions to register');
    }

    setErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };

  const requestOtp = async () => {
    setIsLoading(true);
    try {
      const response = await sendSignupOtp(email.trim());
      if (response.error) {
        setFormError(response.error);
        notifyError(response.error);
        return false;
      }
      startOtpTimer();
      return true;
    } catch (err) {
      console.error(err);
      const message = t('Failed to send OTP. Please try again.');
      setFormError(message);
      notifyError(message);
      return false;
    } finally {
      setIsLoading(false);
    }
  };

  const handleSendOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    if (!validateDetails()) return;

    const sent = await requestOtp();
    if (sent) setIsOtpSent(true);
  };

  const handleResendOtp = async () => {
    setFormError('');
    await requestOtp();
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');

    const nextErrors: Record<string, string> = {};
    if (!otp.trim()) {
      nextErrors.otp = t('OTP is required');
    } else if (!/^\d{6}$/.test(otp.trim())) {
      nextErrors.otp = t('OTP must be exactly 6 digits');
    }
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    setIsLoading(true);
    try {
      // Self-registration is limited to Farmer and Customer; privileged roles are
      // assigned by an administrator, not chosen at sign-up.
      const roleMap: Record<string, string> = {
        "Farmer": "worker",
        "Customer": "customer",
      } as const;
      const dbRole = roleMap[role as keyof typeof roleMap] || role.toLowerCase();

      const response = await verifySignupOtp({
        name: name.trim(),
        email: email.trim(),
        password,
        phone: phone.replace(/\D/g, ''),
        role: dbRole,
        otp: otp.trim(),
      });

      if (response.error) {
        setFormError(response.error);
        notifyError(response.error);
      } else {
        notifySuccess(
          response.notice ||
            t('Your account has been created and sent to the administrator for approval. You will be able to sign in once it has been activated.'),
        );
        // replace: true so Back does not return to the completed sign-up form.
        navigate('/login', { replace: true });
      }
    } catch (err) {
      console.error(err);
      const message = t('Failed to verify OTP. Please try again.');
      setFormError(message);
      notifyError(message);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <AuthLayout title={t("Create your farm account")} subtitle={t("Join the platform to manage role-specific dashboards, AI insights, and marketplace operations.")}>
      {!isOtpSent ? (
        <form noValidate className="grid gap-4 rounded-[1.5rem] border border-white/15 bg-white/8 p-6 backdrop-blur-2xl sm:grid-cols-2" onSubmit={handleSendOtp}>
          {/* Fields marked with * carry the "required" signal now, so the banner only
              needs to explain the part the form itself cannot show. */}
          <div className="sm:col-span-2 rounded-2xl border border-emerald-400/25 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-100">
            {t('New accounts must be approved by an administrator before you can sign in.')}
          </div>
          {formError ? <div className="sm:col-span-2"><FormAlert message={formError} /></div> : null}

          <AuthField
            required
            label={t("Name")}
            placeholder={t("Full name")}
            value={name}
            onChange={e => { setName(e.target.value); clearError('name'); setFormError(''); }}
            error={errors.name}
          />
          <AuthField
            required
            label={t("Email")}
            type="email"
            placeholder={t("you@example.com")}
            value={email}
            onChange={e => { setEmail(e.target.value); clearError('email'); setFormError(''); }}
            error={errors.email}
          />
          <AuthField
            required
            label={t("Phone")}
            type="tel"
            inputMode="numeric"
            placeholder={t("+94 98765 43210")}
            value={phone}
            onChange={e => { setPhone(e.target.value.replace(/\D/g, '').slice(0, 10)); clearError('phone'); setFormError(''); }}
            maxLength={10}
            error={errors.phone}
          />
          <label className="block">
            <span className="mb-2 block text-sm font-semibold text-white/80">
              {t("User Role")}
              <RequiredMark />
            </span>
            <select
              required
              aria-required="true"
              name="role"
              value={role}
              onChange={e => {
                setRole(e.target.value);
                // Farmer and Customer terms differ, so an acceptance made against the
                // previous role cannot carry over.
                setAcceptedTerms(false);
                clearError('role');
                setFormError('');
              }}
              className={`farm-input bg-white/6 ${errors.role ? '!border-rose-400/70' : ''}`}
            >
              {SELECTABLE_ROLES.map(option => (
                <option key={option} value={option}>{t(option)}</option>
              ))}
            </select>
            {errors.role ? <span className="mt-1.5 block text-xs font-semibold text-rose-300">{errors.role}</span> : null}
          </label>
          <AuthField
            required
            label={t("Password")}
            type="password"
            placeholder={t("••••••••")}
            value={password}
            onChange={e => { setPassword(e.target.value); clearError('password'); setFormError(''); }}
            aria-describedby="password-requirements"
            maxLength={12}
            error={errors.password}
          />
          <AuthField
            required
            label={t("Confirm Password")}
            type="password"
            placeholder={t("••••••••")}
            value={confirmPassword}
            onChange={e => { setConfirmPassword(e.target.value); clearError('confirmPassword'); setFormError(''); }}
            maxLength={12}
            error={errors.confirmPassword}
          />
          <PasswordChecklist value={password} />
          <div className="sm:col-span-2">
            <label className="flex items-start gap-3 text-sm text-white/80">
              <input
                type="checkbox"
                checked={acceptedTerms}
                onChange={e => { setAcceptedTerms(e.target.checked); clearError('terms'); setFormError(''); }}
                className="mt-0.5 h-4 w-4 shrink-0 rounded border-white/30 bg-white/10 accent-emerald-500"
              />
              <span>
                {t('I have read and agree to the')}{' '}
                <button
                  type="button"
                  onClick={() => setShowTerms(true)}
                  className="font-semibold text-emerald-200 underline underline-offset-2 hover:text-emerald-100"
                >
                  {t(role)} {t('Terms & Conditions')}
                </button>
                <RequiredMark />
              </span>
            </label>
            {errors.terms ? <span className="mt-1.5 block text-xs font-semibold text-rose-300">{errors.terms}</span> : null}
          </div>
          <div className="sm:col-span-2">
            <Button className="w-full" type="submit" disabled={isLoading}>
              {isLoading ? t('Sending OTP...') : t('Sign Up')}
            </Button>
          </div>
          <p className="text-center text-sm text-white/70 sm:col-span-2">
            {t("Already have an account?")} <Link to="/login" className="font-semibold text-emerald-200">{t("Login")}</Link>
          </p>
        </form>
      ) : (
        <form noValidate className="space-y-4 rounded-[1.5rem] border border-white/15 bg-white/8 p-6 backdrop-blur-2xl" onSubmit={handleVerifyOtp}>
          <h3 className="text-xl font-semibold text-white text-center">{t("Verify Your Email")}</h3>
          <p className="text-white/70 text-center text-sm">{t("We've sent a 6-digit OTP to")} {email}</p>
          {formError ? <FormAlert message={formError} /> : null}
          <AuthField
            required
            label={t("Enter OTP")}
            type="text"
            inputMode="numeric"
            placeholder={t("XXXXXX")}
            value={otp}
            onChange={e => { setOtp(e.target.value.replace(/\D/g, '').slice(0, 6)); clearError('otp'); setFormError(''); }}
            maxLength={6}
            error={errors.otp}
          />
          {otpTimer > 0 && (
            <p className="text-center text-sm text-white/70">
              {t("Time remaining:")} {formatTimer(otpTimer)}
            </p>
          )}
          {otpExpired && (
            <p className="text-center text-sm text-red-500">
              {t("OTP has expired. Please request a new OTP.")}
            </p>
          )}
          <Button className="w-full" type="submit" disabled={isLoading || otpExpired}>
            {isLoading ? t('Verifying...') : t('Verify OTP & Create Account')}
          </Button>
          <div className="text-center">
            <button
              type="button"
              onClick={handleResendOtp}
              disabled={isLoading || otpTimer > 0}
              className="text-sm font-semibold text-emerald-200 hover:underline disabled:opacity-50"
            >
              {t("Resend OTP")}
            </button>
          </div>
        </form>
      )}

      <TermsModal
        open={showTerms}
        role={role}
        onClose={() => setShowTerms(false)}
        onAccept={() => {
          setAcceptedTerms(true);
          clearError('terms');
          setShowTerms(false);
        }}
      />
    </AuthLayout>
  );
}

// Shows the password rules up front and ticks each one off as it is satisfied, so the
// user is not left guessing until a failed submit tells them what was wrong.
function PasswordChecklist({ value }: { value: string }) {
  const { t } = useTranslation();
  return (
    <div
      id="password-requirements"
      className="sm:col-span-2 rounded-2xl border border-white/15 bg-white/5 px-4 py-3"
    >
      <p className="text-xs font-semibold uppercase tracking-wide text-white/60">
        {t('Password must contain')}
      </p>
      <ul className="mt-2 grid gap-1.5 sm:grid-cols-2">
        {PASSWORD_RULES.map(rule => {
          const met = rule.test(value);
          return (
            <li
              key={rule.id}
              className={`flex items-center gap-2 text-xs font-medium ${met ? 'text-emerald-200' : 'text-white/60'}`}
            >
              <span aria-hidden="true" className="w-3 text-center">{met ? '✓' : '•'}</span>
              <span>{t(rule.label)}</span>
              {/* Colour alone must not carry the pass/fail signal. */}
              <span className="sr-only">{met ? t('(met)') : t('(not met yet)')}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function FormAlert({ message }: { message: string }) {
  return (
    <div className="rounded-2xl border border-rose-400/30 bg-rose-500/15 px-4 py-3 text-sm font-medium leading-relaxed text-rose-100">
      {message}
    </div>
  );
}

// Marks a mandatory field. aria-hidden on the glyph plus visually-hidden text keeps
// screen readers from announcing a bare "asterisk".
function RequiredMark() {
  return (
    <>
      <span aria-hidden="true" className="ml-0.5 text-rose-300">*</span>
      <span className="sr-only"> (required)</span>
    </>
  );
}

function AuthField({ label, error, required, ...props }: InputHTMLAttributes<HTMLInputElement> & { label: string; error?: string }) {
  const inputProps = {
    ...props,
    required,
    'aria-required': required,
    'aria-invalid': Boolean(error),
    className: `farm-input ${error ? '!border-rose-400/70' : ''}`,
  };

  return (
    <label className="block">
      <span className="mb-2 block text-sm font-semibold text-white/80">
        {label}
        {required ? <RequiredMark /> : null}
      </span>
      {props.type === 'password' ? <PasswordInput {...inputProps} /> : <input {...inputProps} />}
      {error ? <span className="mt-1.5 block text-xs font-semibold text-rose-300">{error}</span> : null}
    </label>
  );
}
