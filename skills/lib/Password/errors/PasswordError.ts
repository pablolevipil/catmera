export class PasswordError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PasswordError";
    Object.setPrototypeOf(this, new.target.prototype);
  }
}
