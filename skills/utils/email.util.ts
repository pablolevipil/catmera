import { regex } from "./regex";

interface EmailValidation {
  normalizedEmail: string;
  isValidEmail: boolean;
  isCorporateEmail: boolean;
}

export const normalizeEmail = (email: string): string => {
  return email.trim().toLowerCase();
};

export const isValidEmail = (email: string): boolean => {
  const { email: emailRegex } = regex;
  const normalized: string = normalizeEmail(email);
  return emailRegex.test(normalized);
};

export const isCorporateEmail = (email: string): boolean => {
  const normalized: string = normalizeEmail(email);
  return normalized.endsWith('@team-work.cl');
};

export const validateEmail = (params: { email: string }): EmailValidation => {
  const { email } = params;
  const normalizedEmail: string = normalizeEmail(email);

  return {
    normalizedEmail,
    isValidEmail: isValidEmail(normalizedEmail),
    isCorporateEmail: isCorporateEmail(normalizedEmail),
  };
};
