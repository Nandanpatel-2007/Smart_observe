import React, { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { AlertCircle, ArrowRight, Eye, EyeOff, Loader2, PlayCircle } from 'lucide-react';
import { AuthLayout } from '@/src/components/auth/AuthLayout';
import { useAuth } from '@/src/context/AuthContext';

export function LoginPage() {
  const { login, enterDemoMode, firebaseConfigured, authSyncError } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const fromPath =
    (location.state as { from?: { pathname?: string } } | null)?.from?.pathname || '/';

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(trimmedEmail)) {
      setErrorMessage('Please enter a valid work email address.');
      return;
    }

    if (!password) {
      setErrorMessage('Please enter your password.');
      return;
    }

    setSubmitting(true);
    try {
      const resolvedProfile = await login(trimmedEmail, password, rememberMe);
      if (resolvedProfile.authorizationStatus === 'active') {
        navigate(fromPath === '/login' ? '/' : fromPath, { replace: true });
      } else {
        navigate('/pending-approval', { replace: true });
      }
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : 'Unable to sign in. Please verify your credentials.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleStartDemo = () => {
    enterDemoMode();
    navigate('/', { replace: true });
  };

  return (
    <AuthLayout maxWidthClass="max-w-md">
      <div className="bg-white dark:bg-[#121D30] border border-[#E5EAF1] dark:border-[#1F2E47] rounded-xl p-6 sm:p-8 space-y-6">
        <div className="space-y-1.5">
          <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-[#172033] dark:text-[#F3F6FC]">
            Sign in to VEILOPS
          </h1>
          <p className="text-sm text-[#69758A] dark:text-[#A5B1C5]">
            Access your privacy-first observability and operations workspace.
          </p>
        </div>

        {!firebaseConfigured && (
          <div
            role="alert"
            className="p-3.5 rounded-lg bg-[#D97706]/10 dark:bg-[#F4B740]/10 border border-[#D97706]/30 dark:border-[#F4B740]/30 text-xs text-[#92400E] dark:text-[#F4B740] flex items-start gap-2.5"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>
              Firebase client settings are not configured in this environment. You can still explore
              the interactive Demo Mode below.
            </span>
          </div>
        )}

        {(errorMessage || authSyncError) && (
          <div
            role="alert"
            className="p-3.5 rounded-lg bg-[#DC2626]/10 dark:bg-[#F06472]/10 border border-[#DC2626]/30 dark:border-[#F06472]/30 text-xs text-[#B91C1C] dark:text-[#F06472] flex items-start gap-2.5"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{errorMessage || authSyncError}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          <div className="space-y-1.5">
            <label
              htmlFor="login-email"
              className="block text-xs font-medium text-[#172033] dark:text-[#F3F6FC]"
            >
              Work Email
            </label>
            <input
              id="login-email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@company.com"
              disabled={submitting}
              className="w-full h-10 px-3 text-sm rounded-lg border border-[#E5EAF1] dark:border-[#1F2E47] bg-[#F6F8FC] dark:bg-[#0E1628] text-[#172033] dark:text-[#F3F6FC] placeholder:text-[#69758A] focus:outline-none focus:border-[#0EA5C6] dark:focus:border-[#35C6D8]"
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="login-password"
                className="block text-xs font-medium text-[#172033] dark:text-[#F3F6FC]"
              >
                Password
              </label>
              <Link
                to="/forgot-password"
                className="text-xs font-medium text-[#0EA5C6] dark:text-[#35C6D8] hover:underline"
              >
                Forgot password?
              </Link>
            </div>
            <div className="relative">
              <input
                id="login-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your password"
                disabled={submitting}
                className="w-full h-10 pl-3 pr-10 text-sm rounded-lg border border-[#E5EAF1] dark:border-[#1F2E47] bg-[#F6F8FC] dark:bg-[#0E1628] text-[#172033] dark:text-[#F3F6FC] placeholder:text-[#69758A] focus:outline-none focus:border-[#0EA5C6] dark:focus:border-[#35C6D8]"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#69758A] dark:text-[#A5B1C5] hover:text-[#172033] dark:hover:text-[#F3F6FC]"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <label className="flex items-center gap-2.5 text-xs text-[#69758A] dark:text-[#A5B1C5] cursor-pointer select-none">
            <input
              type="checkbox"
              checked={rememberMe}
              onChange={(e) => setRememberMe(e.target.checked)}
              disabled={submitting}
              className="w-4 h-4 rounded accent-[#0EA5C6] dark:accent-[#35C6D8]"
            />
            <span>Keep me signed in on this trusted device</span>
          </label>

          <button
            type="submit"
            disabled={submitting || !firebaseConfigured}
            className="w-full h-10 rounded-lg bg-[#0EA5C6] dark:bg-[#35C6D8] text-white dark:text-[#0B1020] text-sm font-semibold flex items-center justify-center gap-2 hover:opacity-95 disabled:opacity-50 transition-opacity"
          >
            {submitting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Signing in...</span>
              </>
            ) : (
              <>
                <span>Sign In</span>
                <ArrowRight className="w-4 h-4" />
              </>
            )}
          </button>
        </form>

        <div className="pt-4 border-t border-[#E5EAF1] dark:border-[#1F2E47] space-y-3">
          <div className="flex items-center justify-between text-xs">
            <span className="text-[#69758A] dark:text-[#A5B1C5]">New organization?</span>
            <Link
              to="/register"
              className="font-semibold text-[#0EA5C6] dark:text-[#35C6D8] hover:underline"
            >
              Register your company
            </Link>
          </div>

          <button
            type="button"
            onClick={handleStartDemo}
            className="w-full h-10 rounded-lg border border-[#E5EAF1] dark:border-[#1F2E47] bg-[#F6F8FC] dark:bg-[#0E1628] text-xs font-semibold text-[#172033] dark:text-[#F3F6FC] hover:bg-[#F0F4FA] dark:hover:bg-[#19263B] flex items-center justify-center gap-2 transition-colors"
          >
            <PlayCircle className="w-4 h-4 text-[#0EA5C6] dark:text-[#35C6D8]" />
            <span>Explore Demo Mode (Simulated Data)</span>
          </button>
        </div>
      </div>
    </AuthLayout>
  );
}
