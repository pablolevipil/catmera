export class NoColumnsToUpdateError extends Error {
  constructor(tableName: string) {
    super();
    this.name = "NoColumnsToUpdateError";
    this.message = `There no columns to update in table ${tableName}`;
  }
}
