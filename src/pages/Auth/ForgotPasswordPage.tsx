import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, ArrowLeft, CheckCircle2, Loader2, Mail } from 'lucide-react';
import { AuthLayout } from '@/src/components/auth/AuthLayout';
import {
  isFirebaseClientConfigured,
  mapFirebaseAuthError,
  sendPasswordReset,
} from '@/src/services/firebase/authService';

export function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [sentEmail, setSentEmail] = useState<string | null>(null);

  const firebaseConfigured = isFirebaseClientConfigured();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setSentEmail(null);

    const trimmed = email.trim();
    if (!trimmed || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(trimmed)) {
      setErrorMessage('Please enter a valid email address.');
      return;
    }

    setSubmitting(true);
    try {
      await sendPasswordReset(trimmed);
      setSentEmail(trimmed);
    } catch (error) {
      setErrorMessage(mapFirebaseAuthError(error));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthLayout maxWidthClass="max-w-md">
      <div className="bg-white dark:bg-[#121D30] border border-[#E5EAF1] dark:border-[#1F2E47] rounded-xl p-6 sm:p-8 space-y-6">
        <div className="space-y-1.5">
          <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-[#172033] dark:text-[#F3F6FC]">
            Reset your password
          </h1>
          <p className="text-sm text-[#69758A] dark:text-[#A5B1C5]">
            Enter the email address associated with your VEILOPS account and we will send a
            password reset link.
          </p>
        </div>

        {errorMessage && (
          <div
            role="alert"
            className="p-3.5 rounded-lg bg-[#DC2626]/10 dark:bg-[#F06472]/10 border border-[#DC2626]/30 dark:border-[#F06472]/30 text-xs text-[#B91C1C] dark:text-[#F06472] flex items-start gap-2.5"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{errorMessage}</span>
          </div>
        )}

        {sentEmail && (
          <div
            role="status"
            className="p-3.5 rounded-lg bg-[#16A34A]/10 dark:bg-[#25C78A]/10 border border-[#16A34A]/30 dark:border-[#25C78A]/30 text-xs text-[#15803D] dark:text-[#25C78A] flex items-start gap-2.5"
          >
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            <span>
              If an account exists for <strong>{sentEmail}</strong>, a password reset email has
              been sent. Check your inbox and spam folder.
            </span>
          </div>
        )}

        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="reset-email" className="block text-xs font-medium">
              Account Email
            </label>
            <input
              id="reset-email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@company.com"
              disabled={submitting}
              className="w-full h-10 px-3 text-sm rounded-lg border border-[#E5EAF1] dark:border-[#1F2E47] bg-[#F6F8FC] dark:bg-[#0E1628]"
            />
          </div>

          <button
            type="submit"
            disabled={submitting || !firebaseConfigured}
            className="w-full h-10 rounded-lg bg-[#0EA5C6] dark:bg-[#35C6D8] text-white dark:text-[#0B1020] text-sm font-semibold flex items-center justify-center gap-2 hover:opacity-95 disabled:opacity-50 transition-opacity"
          >
            {submitting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Sending Reset Email...</span>
              </>
            ) : (
              <>
                <Mail className="w-4 h-4" />
                <span>Send Reset Link</span>
              </>
            )}
          </button>
        </form>

        <div className="pt-4 border-t border-[#E5EAF1] dark:border-[#1F2E47]">
          <Link
            to="/login"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0EA5C6] dark:text-[#35C6D8] hover:underline"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Sign In</span>
          </Link>
        </div>
      </div>
    </AuthLayout>
  );
}
