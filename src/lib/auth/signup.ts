import type { LanguageCode } from "@/lib/i18n";
import {
  dateOfBirthValidationError,
  emailValidationError,
  fullNameValidationError,
  isLanguagePreference,
  mobileNumberValidationError,
  normalizeDateOfBirth,
  normalizeEmail,
  normalizeFullName,
  normalizeMobileNumber,
  parseDateOfBirth,
  passwordValidationError,
} from "@/lib/auth/validation";

export interface SignupFields {
  name: string;
  email: string;
  mobileNumber: string;
  dateOfBirth: string;
  dateOfBirthDate: Date;
  password: string;
  preferredLanguage: LanguageCode;
}

export interface MobileSignupFields {
  name: string;
  mobileNumber: string;
  password: string;
  preferredLanguage: LanguageCode;
}

/** The new password and its confirmation, as signup and password reset ask for them. */
export function newPasswordValidationError(password: unknown, confirmPassword: unknown): string {
  const passwordError = passwordValidationError(password);
  if (passwordError) return passwordError;
  if (typeof confirmPassword !== "string" || !confirmPassword) return "Confirm password is required";
  if (password !== confirmPassword) return "Passwords do not match.";
  return "";
}

export function parseMobileSignupFields(body: {
  name?: unknown;
  mobileNumber?: unknown;
  password?: unknown;
  confirmPassword?: unknown;
  preferredLanguage?: unknown;
}): { fields: MobileSignupFields | null; error: string } {
  const name = normalizeFullName(body.name);
  const mobileNumber = normalizeMobileNumber(body.mobileNumber);
  const preferredLanguage = isLanguagePreference(body.preferredLanguage) ? body.preferredLanguage : "ta";

  const nameError = fullNameValidationError(name);
  if (nameError) return { fields: null, error: nameError };

  const mobileError = mobileNumberValidationError(mobileNumber);
  if (mobileError) return { fields: null, error: mobileError };

  const passwordError = newPasswordValidationError(body.password, body.confirmPassword);
  if (passwordError) return { fields: null, error: passwordError };

  return {
    fields: {
      name,
      mobileNumber,
      password: body.password as string,
      preferredLanguage,
    },
    error: "",
  };
}

export function parseSignupFields(body: {
  name?: unknown;
  email?: unknown;
  mobileNumber?: unknown;
  dateOfBirth?: unknown;
  password?: unknown;
  confirmPassword?: unknown;
  preferredLanguage?: unknown;
}): { fields: SignupFields | null; error: string } {
  const name = normalizeFullName(body.name);
  const email = normalizeEmail(body.email);
  const mobileNumber = normalizeMobileNumber(body.mobileNumber);
  const dateOfBirth = normalizeDateOfBirth(body.dateOfBirth);
  const password = typeof body.password === "string" ? body.password : "";
  const confirmPassword = typeof body.confirmPassword === "string" ? body.confirmPassword : "";
  const preferredLanguage = isLanguagePreference(body.preferredLanguage) ? body.preferredLanguage : "ta";

  const nameError = fullNameValidationError(name);
  if (nameError) return { fields: null, error: nameError };

  const emailError = emailValidationError(email);
  if (emailError) return { fields: null, error: emailError };

  const mobileError = mobileNumberValidationError(mobileNumber);
  if (mobileError) return { fields: null, error: mobileError };

  const dobError = dateOfBirthValidationError(dateOfBirth);
  if (dobError) return { fields: null, error: dobError };

  const passwordError = passwordValidationError(password);
  if (passwordError) return { fields: null, error: passwordError };

  if (!confirmPassword) return { fields: null, error: "Confirm password is required" };
  if (password !== confirmPassword) return { fields: null, error: "Passwords do not match." };

  const dateOfBirthDate = parseDateOfBirth(dateOfBirth);
  if (!dateOfBirthDate) return { fields: null, error: "Please enter a valid date of birth" };

  return {
    fields: {
      name,
      email,
      mobileNumber,
      dateOfBirth,
      dateOfBirthDate,
      password,
      preferredLanguage,
    },
    error: "",
  };
}
