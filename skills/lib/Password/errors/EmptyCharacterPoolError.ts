import { PasswordError } from "./PasswordError";

export class EmptyCharacterPoolError extends PasswordError {
  constructor() {
    super(
      "No characters remain after applying the excludeAmbiguous filter. " +
        "Enable more character types or disable excludeAmbiguous."
    );
    this.name = "EmptyCharacterPoolError";
  }
}
