import { PasswordError } from "./PasswordError";

export class NoCharacterTypeEnabledError extends PasswordError {
  constructor() {
    super(
      "Invalid configuration: at least one character type must be enabled " +
        "(includeUppercase, includeLowercase, includeNumbers, or includeSymbols)."
    );
    this.name = "NoCharacterTypeEnabledError";
  }
}
