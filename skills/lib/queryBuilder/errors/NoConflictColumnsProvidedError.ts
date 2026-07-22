export class NoConflictColumnsProvidedError extends Error {
  constructor(tableName: string) {
    super(`No conflict columns provided for upsert on table ${tableName}`);
    this.name = "NoConflictColumnsProvidedError";
  }
}
