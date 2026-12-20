const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function validateEmail(email: string): string | null {
  const trimmed = email.trim();
  if (!trimmed) {
    return "Email address is required.";
  }
  if (!EMAIL_PATTERN.test(trimmed)) {
    return "Enter a valid email address.";
  }
  return null;
}

export function validatePassword(password: string): string | null {
  if (!password) {
    return "Password is required.";
  }
  if (password.length < 8) {
    return "Password must be at least 8 characters long.";
  }
  return null;
}

export function validateVerificationCode(code: string): string | null {
  const trimmed = code.trim();
  if (!trimmed) {
    return "Verification code is required.";
  }
  if (!/^\d{6}$/.test(trimmed)) {
    return "Enter the 6-digit verification code.";
  }
  return null;
}

export function extractAuthErrorMessage(
  error: unknown,
  fallback = "Authentication request failed. Please try again.",
): string {
  if (!error || typeof error !== "object") {
    return fallback;
  }

  const candidate = error as {
    longMessage?: string;
    message?: string;
    errors?: Array<{ longMessage?: string; message?: string }>;
  };

  if (Array.isArray(candidate.errors) && candidate.errors.length > 0) {
    const first = candidate.errors[0];
    return first.longMessage || first.message || fallback;
  }

  return candidate.longMessage || candidate.message || fallback;
}
