import { PasswordError } from "./PasswordError";

export class PasswordTooShortError extends PasswordError {
  constructor(length: number, required: number) {
    super(
      `Password length (${length}) is too short to include at least one character ` +
        `from each of the ${required} enabled character types (minimum: ${required}).`
    );
    this.name = "PasswordTooShortError";
  }
}
