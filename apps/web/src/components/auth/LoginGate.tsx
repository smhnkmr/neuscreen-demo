'use client';

import { useState, useRef, useEffect, useCallback, type ReactNode, type KeyboardEvent } from 'react';
import { usePostHog } from 'posthog-js/react';
import { Button } from '@/components/ui/Button';

interface LoginGateProps {
  onLogin: (email: string, code: string) => Promise<void>;
  onRequestOtp: (email: string) => Promise<void>;
  children: ReactNode;
  isLoggedIn: boolean;
}

export function LoginGate({ onLogin, onRequestOtp, children, isLoggedIn }: LoginGateProps) {
  const posthog = usePostHog();
  const [step, setStep] = useState<'email' | 'otp'>('email');
  const [email, setEmail] = useState('');
  const [otp, setOtp] = useState(['', '', '', '', '', '']);
  const [error, setError] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [isVerifying, setIsVerifying] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(0);

  const inputRefs = useRef<(HTMLInputElement | null)[]>([]);

  // Resend cooldown timer
  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = setTimeout(() => setResendCooldown((c) => c - 1), 1000);
    return () => clearTimeout(timer);
  }, [resendCooldown]);

  const handleSendCode = useCallback(async () => {
    if (!email.trim()) return;
    setError('');
    setIsSending(true);
    try {
      await onRequestOtp(email.trim());
      setStep('otp');
      setResendCooldown(60);
      // Focus first OTP input after transition
      setTimeout(() => inputRefs.current[0]?.focus(), 100);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to send code');
    } finally {
      setIsSending(false);
    }
  }, [email, onRequestOtp]);

  const submitOtp = useCallback(
    async (code: string) => {
      setError('');
      setIsVerifying(true);
      try {
        await onLogin(email.trim(), code);
        posthog?.capture('login_completed');
      } catch (err: unknown) {
        setError(err instanceof Error ? err.message : 'Invalid code');
        setOtp(['', '', '', '', '', '']);
        setTimeout(() => inputRefs.current[0]?.focus(), 100);
      } finally {
        setIsVerifying(false);
      }
    },
    [email, onLogin, posthog]
  );

  const handleOtpChange = useCallback(
    (index: number, value: string) => {
      // Only allow digits
      const digit = value.replace(/\D/g, '').slice(-1);
      const newOtp = [...otp];
      newOtp[index] = digit;
      setOtp(newOtp);

      if (digit && index < 5) {
        inputRefs.current[index + 1]?.focus();
      }

      // Auto-submit when all 6 digits filled
      if (digit && index === 5) {
        const code = newOtp.join('');
        if (code.length === 6) {
          submitOtp(code);
        }
      }
    },
    [otp, submitOtp]
  );

  const handleOtpKeyDown = useCallback(
    (index: number, e: KeyboardEvent<HTMLInputElement>) => {
      if (e.key === 'Backspace' && !otp[index] && index > 0) {
        inputRefs.current[index - 1]?.focus();
      }
    },
    [otp]
  );

  const handleOtpPaste = useCallback(
    (e: React.ClipboardEvent) => {
      e.preventDefault();
      const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6);
      if (!pasted) return;
      const newOtp = [...otp];
      for (let i = 0; i < pasted.length; i++) {
        newOtp[i] = pasted[i];
      }
      setOtp(newOtp);
      if (pasted.length === 6) {
        submitOtp(pasted);
      } else {
        inputRefs.current[pasted.length]?.focus();
      }
    },
    [otp, submitOtp]
  );

  const handleResend = useCallback(async () => {
    if (resendCooldown > 0) return;
    setError('');
    setIsSending(true);
    try {
      await onRequestOtp(email.trim());
      setResendCooldown(60);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to resend code');
    } finally {
      setIsSending(false);
    }
  }, [email, resendCooldown, onRequestOtp]);

  const handleDifferentEmail = useCallback(() => {
    setStep('email');
    setOtp(['', '', '', '', '', '']);
    setError('');
  }, []);

  if (isLoggedIn) return <>{children}</>;

  return (
    <div className="w-full max-w-sm">
      <div className="bg-bg border border-border shadow-[var(--shadow-lg)] rounded-2xl p-8">
        <h2 className="text-xl font-semibold text-text-primary mb-1">
          {step === 'email' ? 'Sign in to record' : 'Enter your code'}
        </h2>
        <p className="text-text-muted text-sm mb-6">
          {step === 'email'
            ? "We'll send a 6-digit code to your email"
            : `Code sent to ${email}`}
        </p>

        {error && (
          <div className="bg-danger-subtle border border-danger text-danger text-sm px-4 py-2.5 rounded-xl mb-4">
            {error}
          </div>
        )}

        {step === 'email' ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSendCode();
            }}
          >
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              autoFocus
              required
              className="w-full bg-surface border border-border rounded-xl px-4 py-3 text-text-primary placeholder-text-faint text-sm focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary mb-4"
            />
            <Button
              type="submit"
              className="w-full"
              disabled={isSending || !email.trim()}
            >
              {isSending ? 'Sending...' : 'Send Code'}
            </Button>
          </form>
        ) : (
          <div>
            <div className="flex gap-2 justify-center mb-6" onPaste={handleOtpPaste}>
              {otp.map((digit, i) => (
                <input
                  key={i}
                  ref={(el) => { inputRefs.current[i] = el; }}
                  type="text"
                  inputMode="numeric"
                  maxLength={1}
                  value={digit}
                  onChange={(e) => handleOtpChange(i, e.target.value)}
                  onKeyDown={(e) => handleOtpKeyDown(i, e)}
                  disabled={isVerifying}
                  className="w-11 h-13 text-center text-lg font-mono bg-surface border border-border rounded-xl text-text-primary focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary disabled:opacity-50"
                />
              ))}
            </div>

            {isVerifying && (
              <p className="text-text-muted text-sm text-center mb-4">Verifying...</p>
            )}

            <div className="flex items-center justify-between text-sm">
              <button
                type="button"
                onClick={handleDifferentEmail}
                className="text-text-muted hover:text-text-secondary transition-colors cursor-pointer"
              >
                Use different email
              </button>
              <button
                type="button"
                onClick={handleResend}
                disabled={resendCooldown > 0 || isSending}
                className="text-primary hover:text-primary-hover transition-colors disabled:text-text-faint disabled:cursor-not-allowed cursor-pointer"
              >
                {resendCooldown > 0 ? `Resend in ${resendCooldown}s` : 'Resend code'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
