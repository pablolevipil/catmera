export interface PasswordGenerationConfig {
  /** Length of the generated password */
  length: number;
  /** Include uppercase letters */
  includeUppercase?: boolean;
  /** Include lowercase letters */
  includeLowercase?: boolean;
  /** Include numeric digits */
  includeNumbers?: boolean;
  /** Include special symbols */
  includeSymbols?: boolean;
  /** Custom symbol set (replaces default symbols when provided) */
  customSymbols?: string;
  /** Exclude ambiguous characters: 0, O, l, 1, I */
  excludeAmbiguous?: boolean;
  /** When true, also returns the bcrypt hash of the password */
  returnHashed?: boolean;
  /** Salt rounds for bcrypt (default: 10) */
  saltRounds?: number;
}

export interface PasswordGenerationResult {
  /** Plain-text password */
  plain: string;
  /** Bcrypt hash (only present when returnHashed === true) */
  hashed?: string;
}

export interface PasswordComplexityConfig {
  /** Minimum required length */
  minLength: number;
  /** Require at least one uppercase letter */
  requireUppercase: boolean;
  /** Require at least one lowercase letter */
  requireLowercase: boolean;
  /** Require at least one digit */
  requireNumbers: boolean;
  /** Require at least one symbol */
  requireSymbols: boolean;
  /** Custom valid symbol set */
  customSymbols?: string;
  /** Minimum number of uppercase letters required */
  minUppercase?: number;
  /** Minimum number of lowercase letters required */
  minLowercase?: number;
  /** Minimum number of digits required */
  minNumbers?: number;
  /** Minimum number of symbols required */
  minSymbols?: number;
}

export enum PasswordCheckCode {
  MIN_LENGTH = "MIN_LENGTH",
  MIN_UPPERCASE = "MIN_UPPERCASE",
  MIN_LOWERCASE = "MIN_LOWERCASE",
  MIN_NUMBERS = "MIN_NUMBERS",
  MIN_SYMBOLS = "MIN_SYMBOLS",
}

/** A single complexity check result with a stable code and a default message */
export interface PasswordCheckItem {
  /** Stable identifier — use this to provide custom messages in your UI */
  code: PasswordCheckCode;
  /** Default English description of the check */
  message: string;
}

/** Result of complexity evaluation */
export interface PasswordComplexityResult {
  /** Whether the password satisfies all active criteria */
  isValid: boolean;
  /** Score from 0 to 100 based on criteria met */
  score: number;
  /** Checks that were NOT met */
  violations: PasswordCheckItem[];
  /** Checks that ARE met */
  passed: PasswordCheckItem[];
}
