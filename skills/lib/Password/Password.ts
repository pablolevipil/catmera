import * as bcrypt from "bcryptjs";
import { randomInt } from "crypto";
import type {
  PasswordGenerationConfig,
  PasswordGenerationResult,
  PasswordComplexityConfig,
  PasswordComplexityResult,
  PasswordCheckItem,
} from "./IPassword";
import { PasswordCheckCode } from "./IPassword";
import { EmptyCharacterPoolError } from "./errors/EmptyCharacterPoolError";
import { NoCharacterTypeEnabledError } from "./errors/NoCharacterTypeEnabledError";
import { PasswordTooShortError } from "./errors/PasswordTooShortError";

export class Password {
  private static readonly UPPERCASE = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
  private static readonly LOWERCASE = "abcdefghijklmnopqrstuvwxyz";
  private static readonly NUMBERS = "0123456789";
  private static readonly DEFAULT_SYMBOLS = "!@#$%^&*()_+-=[]{}|;':\",./<>?";
  private static readonly AMBIGUOUS = new Set(["0", "O", "l", "1", "I"]);

  /** Remove ambiguous characters from a charset string. */
  private static filterAmbiguous(chars: string): string {
    let result = "";
    for (let i = 0; i < chars.length; i++) {
      if (!Password.AMBIGUOUS.has(chars[i])) result += chars[i];
    }
    return result;
  }
  /**
   * Hashes a plain-text password using bcrypt.
   *
   * @param params.password   - Plain-text password to hash.
   * @param params.saltRounds - Number of bcrypt salt rounds (default: 10).
   * @returns The bcrypt hash string.
   */
  static async hashPassword(params: {
    password: string;
    saltRounds?: number;
  }): Promise<string> {
    const { password, saltRounds = 10 } = params;
    const salt = await bcrypt.genSalt(saltRounds);
    return bcrypt.hash(password, salt);
  }

  /**
   * Verifies a plain-text password against a bcrypt hash.
   *
   * @param params.password       - Plain-text password to verify.
   * @param params.hashedPassword - The stored bcrypt hash.
   * @returns `true` if the password matches, `false` otherwise.
   */
  static async verifyPassword(params: {
    password: string;
    hashedPassword: string;
  }): Promise<boolean> {
    const { password, hashedPassword } = params;
    return bcrypt.compare(password, hashedPassword);
  }

  /**
   * Generates a cryptographically random password.
   *
   * Uses `crypto.randomInt` (CSPRNG) for every selection and a
   * Fisher-Yates shuffle to distribute mandatory characters uniformly.
   * Guarantees at least one character from each enabled type.
   *
   * @param config - Generation parameters.
   * @returns Object with `plain` password and, when `returnHashed` is true, its bcrypt `hashed` form.
   * @throws {NoCharacterTypeEnabledError} When all character-type flags are false.
   * @throws {EmptyCharacterPoolError}     When excludeAmbiguous empties every pool.
   * @throws {PasswordTooShortError}       When length < number of active pools.
   */
  static async generate(
    config: PasswordGenerationConfig
  ): Promise<PasswordGenerationResult> {
    const {
      length,
      includeUppercase,
      includeLowercase,
      includeNumbers,
      includeSymbols,
      customSymbols,
      excludeAmbiguous = false,
      returnHashed = false,
      saltRounds = 10,
    } = config;

    if (!includeUppercase && !includeLowercase && !includeNumbers && !includeSymbols) {
      throw new NoCharacterTypeEnabledError();
    }

    const symbolSet = customSymbols ?? Password.DEFAULT_SYMBOLS;

    // Build each pool once, applying the ambiguous filter in a single string
    // scan (no intermediate array allocation) only when the flag is set.
    const applyFilter = excludeAmbiguous ? Password.filterAmbiguous : (s: string) => s;

    const rawPools: string[] = [];
    if (includeUppercase) rawPools.push(applyFilter(Password.UPPERCASE));
    if (includeLowercase) rawPools.push(applyFilter(Password.LOWERCASE));
    if (includeNumbers) rawPools.push(applyFilter(Password.NUMBERS));
    if (includeSymbols) rawPools.push(applyFilter(symbolSet));

    const pools = rawPools.filter((p) => p.length > 0);

    if (pools.length === 0) {
      throw new EmptyCharacterPoolError();
    }

    if (length < pools.length) {
      throw new PasswordTooShortError(length, pools.length);
    }

    // Pre-compute the combined pool string once to avoid repeated concatenation
    // inside the fill loop.
    const fullPool = pools.join("");

    // Guarantee ≥1 char from each active pool (at most pools.length picks).
    const chars: string[] = pools.map((pool) => pool[randomInt(pool.length)]);

    // Fill remainder from the combined pool in a single O(n) pass.
    for (let i = chars.length; i < length; i++) {
      chars.push(fullPool[randomInt(fullPool.length)]);
    }

    // Fisher-Yates shuffle using CSPRNG — O(n), in-place.
    for (let i = chars.length - 1; i > 0; i--) {
      const j = randomInt(i + 1);
      const tmp = chars[i];
      chars[i] = chars[j];
      chars[j] = tmp;
    }

    const plain = chars.join("");
    const result: PasswordGenerationResult = { plain };

    if (returnHashed) {
      result.hashed = await Password.hashPassword({ password: plain, saltRounds });
    }

    return result;
  }

  /**
   * Evaluates a password against complexity requirements.
   *
   * Performs a **single O(n) pass** over the password to count uppercase,
   * lowercase, digit, and symbol characters simultaneously — no intermediate
   * arrays are allocated.
   *
   * @param password - The password string to evaluate.
   * @param config   - Complexity requirements.
   * @returns `isValid`, `score` (0–100), `violations`, and `passed` lists.
   */
  static evaluateComplexity(
    password: string,
    config: PasswordComplexityConfig
  ): PasswordComplexityResult {
    const {
      minLength,
      requireUppercase,
      requireLowercase,
      requireNumbers,
      requireSymbols,
      customSymbols,
      minUppercase = 1,
      minLowercase = 1,
      minNumbers = 1,
      minSymbols = 1,
    } = config;

    const symbolSet = customSymbols ?? Password.DEFAULT_SYMBOLS;
    const symbolChars = new Set(symbolSet);

    // Single O(n) pass — count all categories simultaneously.
    let countUpper = 0;
    let countLower = 0;
    let countNum = 0;
    let countSym = 0;

    for (let i = 0; i < password.length; i++) {
      const c = password[i];
      const code = password.charCodeAt(i);
      if (code >= 65 && code <= 90) countUpper++;
      else if (code >= 97 && code <= 122) countLower++;
      else if (code >= 48 && code <= 57) countNum++;
      else if (symbolChars.has(c)) countSym++;
    }

    const violations: PasswordCheckItem[] = [];
    const passed: PasswordCheckItem[] = [];

    const check = (
      condition: boolean,
      code: PasswordCheckCode,
      passMsg: string,
      failMsg: string
    ): void => {
      (condition ? passed : violations).push({ code, message: condition ? passMsg : failMsg });
    };

    check(
      password.length >= minLength,
      PasswordCheckCode.MIN_LENGTH,
      `Minimum length of ${minLength} characters met`,
      `Minimum length of ${minLength} characters required (current: ${password.length})`
    );

    if (requireUppercase) {
      check(
        countUpper >= minUppercase,
        PasswordCheckCode.MIN_UPPERCASE,
        `At least ${minUppercase} uppercase letter(s) met`,
        `At least ${minUppercase} uppercase letter(s) required (current: ${countUpper})`
      );
    }

    if (requireLowercase) {
      check(
        countLower >= minLowercase,
        PasswordCheckCode.MIN_LOWERCASE,
        `At least ${minLowercase} lowercase letter(s) met`,
        `At least ${minLowercase} lowercase letter(s) required (current: ${countLower})`
      );
    }

    if (requireNumbers) {
      check(
        countNum >= minNumbers,
        PasswordCheckCode.MIN_NUMBERS,
        `At least ${minNumbers} number(s) met`,
        `At least ${minNumbers} number(s) required (current: ${countNum})`
      );
    }

    if (requireSymbols) {
      check(
        countSym >= minSymbols,
        PasswordCheckCode.MIN_SYMBOLS,
        `At least ${minSymbols} symbol(s) met`,
        `At least ${minSymbols} symbol(s) required (current: ${countSym})`
      );
    }

    const total = passed.length + violations.length;
    const score = total === 0 ? 100 : Math.round((passed.length / total) * 100);

    return { isValid: violations.length === 0, score, violations, passed };
  }
}
