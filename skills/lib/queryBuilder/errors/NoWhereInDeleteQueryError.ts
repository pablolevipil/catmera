export class NoWhereInDeleteQueryError extends Error {
  constructor(tableName: string) {
    super();
    this.name = "NoWhereInDeleteQueryError";
    this.message = `Cannot delete all records from a table ${tableName}`;
  }
}
