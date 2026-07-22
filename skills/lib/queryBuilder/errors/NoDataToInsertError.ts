export class NoDataToInsertError extends Error {
  constructor(tableName: string) {
    super();
    this.name = "NoDataToInsertError";
    this.message = `No data provided to insert in table ${tableName}`;
  }
}
