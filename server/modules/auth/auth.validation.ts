export interface RegisterOrganizationInput {
  companyLegalName: string;
  companyEmail: string;
  website: string | null;
  industry: string;
  companySize: string;
  country: string;
  adminFullName: string;
  termsAccepted: boolean;
}

export interface ValidationIssue {
  field: string;
  message: string;
}

export interface ValidationResult<T> {
  success: boolean;
  data?: T;
  issues?: ValidationIssue[];
}

const ALLOWED_COMPANY_SIZES = new Set([
  '1-50',
  '51-250',
  '251-1000',
  '1001-5000',
  '5000+',
]);

const ALLOWED_INDUSTRIES = new Set([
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
]);

const FORBIDDEN_PRIVILEGE_FIELDS = [
  'role',
  'platformAdmin',
  'organizationRole',
  'organizationId',
  'status',
  'approved',
  'isActive',
  'applicantUid',
  'uid',
  'userId',
];

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function sanitizeText(value: unknown): string {
  return typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : '';
}

function validateOptionalWebsite(raw: unknown): { valid: boolean; value: string | null } {
  const trimmed = typeof raw === 'string' ? raw.trim() : '';
  if (!trimmed) {
    return { valid: true, value: null };
  }

  const candidate =
    trimmed.startsWith('http://') || trimmed.startsWith('https://')
      ? trimmed
      : `https://${trimmed}`;

  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return { valid: false, value: null };
    }
    if (!parsed.hostname.includes('.')) {
      return { valid: false, value: null };
    }
    return { valid: true, value: parsed.toString() };
  } catch {
    return { valid: false, value: null };
  }
}

export function validateRegisterOrganizationPayload(
  body: unknown
): ValidationResult<RegisterOrganizationInput> {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return {
      success: false,
      issues: [{ field: 'body', message: 'Request body must be a JSON object.' }],
    };
  }

  const raw = body as Record<string, unknown>;
  const issues: ValidationIssue[] = [];

  for (const forbidden of FORBIDDEN_PRIVILEGE_FIELDS) {
    if (forbidden in raw) {
      issues.push({
        field: forbidden,
        message: `Field "${forbidden}" cannot be supplied by client requests.`,
      });
    }
  }

  const companyLegalName = sanitizeText(raw.companyLegalName);
  if (companyLegalName.length < 2 || companyLegalName.length > 120) {
    issues.push({
      field: 'companyLegalName',
      message: 'Company legal name must be between 2 and 120 characters.',
    });
  }

  const companyEmail = sanitizeText(raw.companyEmail).toLowerCase();
  if (!EMAIL_REGEX.test(companyEmail) || companyEmail.length > 160) {
    issues.push({
      field: 'companyEmail',
      message: 'Please provide a valid company email address.',
    });
  }

  const websiteCheck = validateOptionalWebsite(raw.website);
  if (!websiteCheck.valid) {
    issues.push({
      field: 'website',
      message: 'Website must be a valid http(s) domain URL.',
    });
  }

  const industry = sanitizeText(raw.industry);
  if (!ALLOWED_INDUSTRIES.has(industry)) {
    issues.push({
      field: 'industry',
      message: 'Please select a valid industry.',
    });
  }

  const companySize = sanitizeText(raw.companySize);
  if (!ALLOWED_COMPANY_SIZES.has(companySize)) {
    issues.push({
      field: 'companySize',
      message: 'Please select a valid company size.',
    });
  }

  const country = sanitizeText(raw.country);
  if (country.length < 2 || country.length > 80) {
    issues.push({
      field: 'country',
      message: 'Country must be between 2 and 80 characters.',
    });
  }

  const adminFullName = sanitizeText(raw.adminFullName);
  if (adminFullName.length < 2 || adminFullName.length > 100) {
    issues.push({
      field: 'adminFullName',
      message: 'Administrator full name must be between 2 and 100 characters.',
    });
  }

  if (raw.termsAccepted !== true) {
    issues.push({
      field: 'termsAccepted',
      message: 'You must accept the VEILOPS Terms of Service and Privacy Policy.',
    });
  }

  if (issues.length > 0) {
    return { success: false, issues };
  }

  return {
    success: true,
    data: {
      companyLegalName,
      companyEmail,
      website: websiteCheck.value,
      industry,
      companySize,
      country,
      adminFullName,
      termsAccepted: true,
    },
  };
}

export function validateRejectionReason(body: unknown): ValidationResult<{ reason: string }> {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return {
      success: false,
      issues: [{ field: 'reason', message: 'A rejection reason is required.' }],
    };
  }
  const reason = sanitizeText((body as Record<string, unknown>).reason);
  if (reason.length < 5 || reason.length > 500) {
    return {
      success: false,
      issues: [
        {
          field: 'reason',
          message: 'Reason must be between 5 and 500 characters.',
        },
      ],
    };
  }
  return { success: true, data: { reason } };
}

const RESOURCE_ID_REGEX = /^[A-Za-z0-9][A-Za-z0-9_-]{7,63}$/;

export function validateResourceId(
  value: unknown,
  fieldName: string
): ValidationResult<string> {
  const trimmed = typeof value === 'string' ? value.trim() : '';
  if (!trimmed || !RESOURCE_ID_REGEX.test(trimmed)) {
    return {
      success: false,
      issues: [
        {
          field: fieldName,
          message: `Invalid ${fieldName} format. Expected 8-64 alphanumeric, underscore, or hyphen characters.`,
        },
      ],
    };
  }
  return { success: true, data: trimmed };
}

