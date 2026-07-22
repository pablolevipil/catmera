export class InvalidSqlIdentifierError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InvalidSqlIdentifierError";
  }
}
