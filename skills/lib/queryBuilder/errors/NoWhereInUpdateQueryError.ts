export class NoWhereInUpdateQueryError extends Error {
  constructor(tableName: string) {
    super(`Cannot update table ${tableName} without a WHERE clause`);
    this.name = "NoWhereInUpdateQueryError";
  }
}
