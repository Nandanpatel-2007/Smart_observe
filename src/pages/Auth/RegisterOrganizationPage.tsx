import React, { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  Building2,
  Check,
  Eye,
  EyeOff,
  Loader2,
  UserCheck,
} from 'lucide-react';
import { AuthLayout } from '@/src/components/auth/AuthLayout';
import { useAuth } from '@/src/context/AuthContext';
import { ApiClientError } from '@/src/services/api/authApi';

const INDUSTRIES = [
  'Technology & Cloud',
  'Financial Services',
  'Healthcare & Life Sciences',
  'Manufacturing & Industrial',
  'Retail & E-Commerce',
  'Energy & Utilities',
  'Telecommunications',
  'Government & Public Sector',
  'Education',
  'Other',
];

const COMPANY_SIZES = ['1-50', '51-250', '251-1000', '1001-5000', '5000+'];

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function RegisterOrganizationPage() {
  const { registerOrganizationAccount, firebaseUser, firebaseConfigured } = useAuth();
  const navigate = useNavigate();

  const [companyLegalName, setCompanyLegalName] = useState('');
  const [companyEmail, setCompanyEmail] = useState('');
  const [website, setWebsite] = useState('');
  const [industry, setIndustry] = useState(INDUSTRIES[0]);
  const [companySize, setCompanySize] = useState('51-250');
  const [country, setCountry] = useState('');

  const [adminFullName, setAdminFullName] = useState('');
  const [adminEmail, setAdminEmail] = useState(firebaseUser?.email || '');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [termsAccepted, setTermsAccepted] = useState(false);

  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const passwordRules = useMemo(
    () => [
      { label: 'At least 10 characters', met: password.length >= 10 },
      { label: 'Uppercase letter (A-Z)', met: /[A-Z]/.test(password) },
      { label: 'Lowercase letter (a-z)', met: /[a-z]/.test(password) },
      { label: 'Number (0-9)', met: /[0-9]/.test(password) },
      { label: 'Special character (!@#$...)', met: /[^A-Za-z0-9]/.test(password) },
    ],
    [password]
  );

  const isPasswordStrong = passwordRules.every((r) => r.met);
  const isRetryingExistingUser = Boolean(
    firebaseUser &&
      firebaseUser.email &&
      firebaseUser.email.toLowerCase() === adminEmail.trim().toLowerCase()
  );

  const validateForm = (): boolean => {
    const errors: Record<string, string> = {};

    if (companyLegalName.trim().length < 2) {
      errors.companyLegalName = 'Enter your company legal name (at least 2 characters).';
    }
    if (!EMAIL_REGEX.test(companyEmail.trim())) {
      errors.companyEmail = 'Enter a valid company email address.';
    }
    if (website.trim()) {
      const candidate =
        website.trim().startsWith('http://') || website.trim().startsWith('https://')
          ? website.trim()
          : `https://${website.trim()}`;
      try {
        const parsed = new URL(candidate);
        if (!parsed.hostname.includes('.')) {
          errors.website = 'Enter a valid website domain (e.g., https://company.com).';
        }
      } catch {
        errors.website = 'Enter a valid website URL.';
      }
    }
    if (!industry) {
      errors.industry = 'Select an industry.';
    }
    if (!companySize) {
      errors.companySize = 'Select a company size.';
    }
    if (country.trim().length < 2) {
      errors.country = 'Enter your country.';
    }
    if (adminFullName.trim().length < 2) {
      errors.adminFullName = 'Enter the administrator full name.';
    }
    if (!EMAIL_REGEX.test(adminEmail.trim())) {
      errors.adminEmail = 'Enter a valid administrator email address.';
    }
    if (!isRetryingExistingUser) {
      if (!isPasswordStrong) {
        errors.password = 'Password must meet all security requirements below.';
      }
      if (password !== confirmPassword) {
        errors.confirmPassword = 'Passwords do not match.';
      }
    }
    if (!termsAccepted) {
      errors.termsAccepted = 'You must accept the Terms of Service and Privacy Policy.';
    }

    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;

    setErrorMessage(null);
    if (!validateForm()) {
      setErrorMessage('Please review the highlighted fields before submitting.');
      return;
    }

    setSubmitting(true);
    try {
      await registerOrganizationAccount({
        companyLegalName: companyLegalName.trim(),
        companyEmail: companyEmail.trim().toLowerCase(),
        website: website.trim() || undefined,
        industry,
        companySize,
        country: country.trim(),
        adminFullName: adminFullName.trim(),
        adminEmail: adminEmail.trim().toLowerCase(),
        password,
        termsAccepted,
      });

      navigate('/pending-approval', { replace: true });
    } catch (error) {
      if (error instanceof ApiClientError) {
        if (error.issues && error.issues.length > 0) {
          const nextFieldErrors: Record<string, string> = {};
          for (const issue of error.issues) {
            nextFieldErrors[issue.field] = issue.message;
          }
          setFieldErrors(nextFieldErrors);
        }
        setErrorMessage(error.message);
      } else {
        setErrorMessage(
          error instanceof Error
            ? error.message
            : 'Unable to submit organization registration.'
        );
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthLayout maxWidthClass="max-w-2xl">
      <div className="bg-white dark:bg-[#121D30] border border-[#E5EAF1] dark:border-[#1F2E47] rounded-xl p-6 sm:p-8 space-y-6">
        <div className="space-y-1.5">
          <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-[#172033] dark:text-[#F3F6FC]">
            Register Your Organization
          </h1>
          <p className="text-sm text-[#69758A] dark:text-[#A5B1C5]">
            Submit your company details for VEILOPS onboarding. All new organizations require
            Super Admin approval before accessing live monitoring workspaces.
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

        <form onSubmit={handleSubmit} noValidate className="space-y-6">
          {/* Company Information */}
          <div className="space-y-4">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#69758A] dark:text-[#A5B1C5]">
              <Building2 className="w-3.5 h-3.5 text-[#0EA5C6] dark:text-[#35C6D8]" />
              <span>Company Details</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1">
                <label htmlFor="companyLegalName" className="block text-xs font-medium">
                  Company Legal Name <span className="text-[#DC2626]">*</span>
                </label>
                <input
                  id="companyLegalName"
                  type="text"
                  value={companyLegalName}
                  onChange={(e) => setCompanyLegalName(e.target.value)}
                  placeholder="Your Company Legal Name Inc."
                  disabled={submitting}
                  className="w-full h-10 px-3 text-sm rounded-lg border border-[#E5EAF1] dark:border-[#1F2E47] bg-[#F6F8FC] dark:bg-[#0E1628]"
                />
                {fieldErrors.companyLegalName && (
                  <p className="text-[11px] text-[#DC2626] dark:text-[#F06472]">
                    {fieldErrors.companyLegalName}
                  </p>
                )}
              </div>

              <div className="space-y-1">
                <label htmlFor="companyEmail" className="block text-xs font-medium">
                  Company Email <span className="text-[#DC2626]">*</span>
                </label>
                <input
                  id="companyEmail"
                  type="email"
                  value={companyEmail}
                  onChange={(e) => setCompanyEmail(e.target.value)}
                  placeholder="security@company.com"
                  disabled={submitting}
                  className="w-full h-10 px-3 text-sm rounded-lg border border-[#E5EAF1] dark:border-[#1F2E47] bg-[#F6F8FC] dark:bg-[#0E1628]"
                />
                {fieldErrors.companyEmail && (
                  <p className="text-[11px] text-[#DC2626] dark:text-[#F06472]">
                    {fieldErrors.companyEmail}
                  </p>
                )}
              </div>

              <div className="space-y-1">
                <label htmlFor="website" className="block text-xs font-medium">
                  Company Website <span className="text-[#69758A]">(Optional)</span>
                </label>
                <input
                  id="website"
                  type="url"
                  value={website}
                  onChange={(e) => setWebsite(e.target.value)}
                  placeholder="https://company.com"
                  disabled={submitting}
                  className="w-full h-10 px-3 text-sm rounded-lg border border-[#E5EAF1] dark:border-[#1F2E47] bg-[#F6F8FC] dark:bg-[#0E1628]"
                />
                {fieldErrors.website && (
                  <p className="text-[11px] text-[#DC2626] dark:text-[#F06472]">
                    {fieldErrors.website}
                  </p>
                )}
              </div>

              <div className="space-y-1">
                <label htmlFor="industry" className="block text-xs font-medium">
                  Industry <span className="text-[#DC2626]">*</span>
                </label>
                <select
                  id="industry"
                  value={industry}
                  onChange={(e) => setIndustry(e.target.value)}
                  disabled={submitting}
                  className="w-full h-10 px-3 text-sm rounded-lg border border-[#E5EAF1] dark:border-[#1F2E47] bg-[#F6F8FC] dark:bg-[#0E1628]"
                >
                  {INDUSTRIES.map((item) => (
                    <option key={item} value={item}>
                      {item}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label htmlFor="companySize" className="block text-xs font-medium">
                  Company Size <span className="text-[#DC2626]">*</span>
                </label>
                <select
                  id="companySize"
                  value={companySize}
                  onChange={(e) => setCompanySize(e.target.value)}
                  disabled={submitting}
                  className="w-full h-10 px-3 text-sm rounded-lg border border-[#E5EAF1] dark:border-[#1F2E47] bg-[#F6F8FC] dark:bg-[#0E1628]"
                >
                  {COMPANY_SIZES.map((size) => (
                    <option key={size} value={size}>
                      {size} employees
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label htmlFor="country" className="block text-xs font-medium">
                  Country <span className="text-[#DC2626]">*</span>
                </label>
                <input
                  id="country"
                  type="text"
                  value={country}
                  onChange={(e) => setCountry(e.target.value)}
                  placeholder="India / United States / Germany"
                  disabled={submitting}
                  className="w-full h-10 px-3 text-sm rounded-lg border border-[#E5EAF1] dark:border-[#1F2E47] bg-[#F6F8FC] dark:bg-[#0E1628]"
                />
                {fieldErrors.country && (
                  <p className="text-[11px] text-[#DC2626] dark:text-[#F06472]">
                    {fieldErrors.country}
                  </p>
                )}
              </div>
            </div>
          </div>

          {/* Primary Administrator Account */}
          <div className="pt-4 border-t border-[#E5EAF1] dark:border-[#1F2E47] space-y-4">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#69758A] dark:text-[#A5B1C5]">
              <UserCheck className="w-3.5 h-3.5 text-[#0EA5C6] dark:text-[#35C6D8]" />
              <span>Primary Administrator Account</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1">
                <label htmlFor="adminFullName" className="block text-xs font-medium">
                  Administrator Full Name <span className="text-[#DC2626]">*</span>
                </label>
                <input
                  id="adminFullName"
                  type="text"
                  value={adminFullName}
                  onChange={(e) => setAdminFullName(e.target.value)}
                  placeholder="Jordan Patel"
                  disabled={submitting}
                  className="w-full h-10 px-3 text-sm rounded-lg border border-[#E5EAF1] dark:border-[#1F2E47] bg-[#F6F8FC] dark:bg-[#0E1628]"
                />
                {fieldErrors.adminFullName && (
                  <p className="text-[11px] text-[#DC2626] dark:text-[#F06472]">
                    {fieldErrors.adminFullName}
                  </p>
                )}
              </div>

              <div className="space-y-1">
                <label htmlFor="adminEmail" className="block text-xs font-medium">
                  Administrator Email <span className="text-[#DC2626]">*</span>
                </label>
                <input
                  id="adminEmail"
                  type="email"
                  autoComplete="email"
                  value={adminEmail}
                  onChange={(e) => setAdminEmail(e.target.value)}
                  placeholder="admin@company.com"
                  disabled={submitting}
                  className="w-full h-10 px-3 text-sm rounded-lg border border-[#E5EAF1] dark:border-[#1F2E47] bg-[#F6F8FC] dark:bg-[#0E1628]"
                />
                {fieldErrors.adminEmail && (
                  <p className="text-[11px] text-[#DC2626] dark:text-[#F06472]">
                    {fieldErrors.adminEmail}
                  </p>
                )}
              </div>

              {!isRetryingExistingUser && (
                <>
                  <div className="space-y-1">
                    <label htmlFor="reg-password" className="block text-xs font-medium">
                      Password <span className="text-[#DC2626]">*</span>
                    </label>
                    <div className="relative">
                      <input
                        id="reg-password"
                        type={showPassword ? 'text' : 'password'}
                        autoComplete="new-password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Create a strong password"
                        disabled={submitting}
                        className="w-full h-10 pl-3 pr-10 text-sm rounded-lg border border-[#E5EAF1] dark:border-[#1F2E47] bg-[#F6F8FC] dark:bg-[#0E1628]"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#69758A] dark:text-[#A5B1C5]"
                      >
                        {showPassword ? (
                          <EyeOff className="w-4 h-4" />
                        ) : (
                          <Eye className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                    {fieldErrors.password && (
                      <p className="text-[11px] text-[#DC2626] dark:text-[#F06472]">
                        {fieldErrors.password}
                      </p>
                    )}
                  </div>

                  <div className="space-y-1">
                    <label htmlFor="reg-confirm-password" className="block text-xs font-medium">
                      Confirm Password <span className="text-[#DC2626]">*</span>
                    </label>
                    <div className="relative">
                      <input
                        id="reg-confirm-password"
                        type={showConfirmPassword ? 'text' : 'password'}
                        autoComplete="new-password"
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        placeholder="Re-enter your password"
                        disabled={submitting}
                        className="w-full h-10 pl-3 pr-10 text-sm rounded-lg border border-[#E5EAF1] dark:border-[#1F2E47] bg-[#F6F8FC] dark:bg-[#0E1628]"
                      />
                      <button
                        type="button"
                        onClick={() => setShowConfirmPassword((v) => !v)}
                        aria-label={
                          showConfirmPassword ? 'Hide confirmation' : 'Show confirmation'
                        }
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#69758A] dark:text-[#A5B1C5]"
                      >
                        {showConfirmPassword ? (
                          <EyeOff className="w-4 h-4" />
                        ) : (
                          <Eye className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                    {fieldErrors.confirmPassword && (
                      <p className="text-[11px] text-[#DC2626] dark:text-[#F06472]">
                        {fieldErrors.confirmPassword}
                      </p>
                    )}
                  </div>
                </>
              )}
            </div>

            {!isRetryingExistingUser && (
              <div className="p-3.5 rounded-lg bg-[#F6F8FC] dark:bg-[#0E1628] border border-[#E5EAF1] dark:border-[#1F2E47]">
                <p className="text-xs font-medium mb-2 text-[#172033] dark:text-[#F3F6FC]">
                  Password Strength Requirements
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-xs">
                  {passwordRules.map((rule) => (
                    <div
                      key={rule.label}
                      className={`flex items-center gap-1.5 ${
                        rule.met
                          ? 'text-[#16A34A] dark:text-[#25C78A]'
                          : 'text-[#69758A] dark:text-[#A5B1C5]'
                      }`}
                    >
                      <Check className="w-3.5 h-3.5 shrink-0" />
                      <span>{rule.label}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Terms and Submission */}
          <div className="space-y-4">
            <label className="flex items-start gap-2.5 text-xs text-[#69758A] dark:text-[#A5B1C5] cursor-pointer">
              <input
                type="checkbox"
                checked={termsAccepted}
                onChange={(e) => setTermsAccepted(e.target.checked)}
                disabled={submitting}
                className="w-4 h-4 mt-0.5 rounded accent-[#0EA5C6] dark:accent-[#35C6D8]"
              />
              <span>
                I confirm that I am authorized to register this organization and I accept the
                VEILOPS Terms of Service and Privacy-First Data Processing Policy.
              </span>
            </label>
            {fieldErrors.termsAccepted && (
              <p className="text-[11px] text-[#DC2626] dark:text-[#F06472]">
                {fieldErrors.termsAccepted}
              </p>
            )}

            <button
              type="submit"
              disabled={submitting || !firebaseConfigured}
              className="w-full h-10 rounded-lg bg-[#0EA5C6] dark:bg-[#35C6D8] text-white dark:text-[#0B1020] text-sm font-semibold flex items-center justify-center gap-2 hover:opacity-95 disabled:opacity-50 transition-opacity"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Submitting Registration...</span>
                </>
              ) : (
                <>
                  <span>Submit Company Registration</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </div>
        </form>

        <div className="pt-4 border-t border-[#E5EAF1] dark:border-[#1F2E47] flex items-center justify-between text-xs">
          <span className="text-[#69758A] dark:text-[#A5B1C5]">Already have an account?</span>
          <Link
            to="/login"
            className="font-semibold text-[#0EA5C6] dark:text-[#35C6D8] hover:underline"
          >
            Back to Sign In
          </Link>
        </div>
      </div>
    </AuthLayout>
  );
}
