export type DataRecord = Record<string, unknown>;

export interface IParameterizedQuery {
  text: string;
  values: unknown[];
}

interface ISchema {
  schema?: string;
}

interface ITableName {
  tableName: string;
}

interface IConflict {
  onConflictDoNothing?: boolean;
}

export interface IDBInsertQuery extends ISchema, ITableName, IConflict {
  data: DataRecord | DataRecord[] | object;
  insertColumns?: string[];
  excludeFromInsert?: string[];
  returning?: string | string[] | Record<string, string>;
}

export interface IDBUpdateQuery extends ISchema, ITableName {
  data: DataRecord | object;
  whereIn: IDBWhere;
  returning?: string | string[] | Record<string, string>;
}

export interface IDBDeleteQuery extends ISchema, ITableName {
  dangerouslyDeleteAllRows?: { confirmed: true };
  whereIn?: IDBWhere;
  returning?: string | string[] | Record<string, string>;
}

export interface IDBWhere {
  [columnName: string]: unknown[];
}

export interface IDBUpsertQuery extends ISchema, ITableName {
  data: DataRecord | DataRecord[] | object;
  conflictColumns: string[];
  insertColumns?: string[];
  excludeFromInsert?: string[];
  updateColumns?: string[];
  excludeFromUpdate?: string[];
  returning?: string | string[] | Record<string, string>;
}
