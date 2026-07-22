import { InvalidSqlIdentifierError } from "./errors/InvalidSqlIdentifierError";
import { NoColumnsToUpdateError } from "./errors/NoColumnsToUpdateError";
import { NoConflictColumnsProvidedError } from "./errors/NoConflictColumnsProvidedError";
import { NoDataToInsertError } from "./errors/NoDataToInsertError";
import { NoWhereInDeleteQueryError } from "./errors/NoWhereInDeleteQueryError";
import { NoWhereInUpdateQueryError } from "./errors/NoWhereInUpdateQueryError";
import { removeUndefinedFromObjectList } from "../../utils/functions.util";
import {
  DataRecord,
  IDBDeleteQuery,
  IDBInsertQuery,
  IDBUpdateQuery,
  IDBUpsertQuery,
  IParameterizedQuery,
} from "./IQueryBuilder";

const SAFE_IDENTIFIER_REGEX = /^[a-zA-Z_][a-zA-Z0-9_]{0,62}$/;

function assertSafeIdentifier(value: string, context: string): void {
  if (!SAFE_IDENTIFIER_REGEX.test(value)) {
    throw new InvalidSqlIdentifierError(
      `Invalid SQL identifier in ${context}: "${value}"`
    );
  }
}

function buildReturningClause(returning: string | string[] | Record<string, string> | undefined): string {
  if (!returning) return "";

  // Scenario 3: alias object — { column: alias }
  if (typeof returning === "object" && !Array.isArray(returning)) {
    const pairs = Object.entries(returning).map(([col, alias]) => {
      assertSafeIdentifier(col, "returning column");
      assertSafeIdentifier(alias, "returning alias");
      return `"${col}" AS "${alias}"`;
    });
    return ` RETURNING ${pairs.join(", ")}`;
  }

  // Scenario 1: wildcard shorthand
  if (returning === "*") return " RETURNING *";

  // Scenario 1 (single string) & Scenario 2 (array of strings)
  const cols = Array.isArray(returning) ? returning : [returning];
  cols.forEach((col) => assertSafeIdentifier(col, "returning"));
  return ` RETURNING ${cols.map((col) => `"${col}"`).join(", ")}`;
}

export class QueryBuilder {
  /** Builds a parameterized SQL INSERT query
   * @throws {NoDataToInsertError} If there is no data to insert
   * @throws {InvalidSqlIdentifierError} If any identifier contains unsafe characters
   */
  static insert(params: IDBInsertQuery): IParameterizedQuery {
    const { schema = "public", tableName, data, onConflictDoNothing, returning, insertColumns, excludeFromInsert } = params;
    const records: DataRecord[] = !Array.isArray(data) ? [data] : data;
    const cleanedRecords = removeUndefinedFromObjectList(records) as DataRecord[];
    const [firstRecord] = cleanedRecords;

    if (!firstRecord) {
      throw new NoDataToInsertError(tableName);
    }

    assertSafeIdentifier(schema, "schema");
    assertSafeIdentifier(tableName, "tableName");

    const baseColumns: string[] = Object.keys(firstRecord);
    let finalInsertColumns = baseColumns;
    if (insertColumns && insertColumns.length > 0) {
      finalInsertColumns = baseColumns.filter((col) => insertColumns.includes(col));
    }
    if (excludeFromInsert && excludeFromInsert.length > 0) {
      finalInsertColumns = finalInsertColumns.filter((col) => !excludeFromInsert.includes(col));
    }

    if (finalInsertColumns.length === 0) {
      throw new NoDataToInsertError(tableName);
    }

    finalInsertColumns.forEach((col) => assertSafeIdentifier(col, `column in ${tableName}`));

    const values: unknown[] = [];
    let paramIndex = 1;

    const placeholderRows = cleanedRecords.map((record: DataRecord) => {
      const row = finalInsertColumns.map((col) => {
        values.push(record[col] ?? null);
        return `$${paramIndex++}`;
      });
      return `(${row.join(", ")})`;
    });

    const safeColumns = finalInsertColumns.map((col) => `"${col}"`).join(", ");
    const conflictClause = onConflictDoNothing ? " ON CONFLICT DO NOTHING" : "";

    return {
      text: `INSERT INTO "${schema}"."${tableName}" (${safeColumns}) VALUES ${placeholderRows.join(", ")}${conflictClause}${buildReturningClause(returning)}`,
      values,
    };
  }

  /** Builds a parameterized SQL UPDATE query
   * @throws {NoColumnsToUpdateError} If there are no columns to update
   * @throws {NoWhereInUpdateQueryError} If there is no WHERE clause
   * @throws {InvalidSqlIdentifierError} If any identifier contains unsafe characters
   */
  static update(params: IDBUpdateQuery): IParameterizedQuery {
    const { schema = "public", tableName, data, whereIn, returning } = params;

    if (!data || typeof data !== "object") {
      throw new NoColumnsToUpdateError(tableName);
    }

    const keys: string[] = Object.keys(data);

    if (keys.length === 0) {
      throw new NoColumnsToUpdateError(tableName);
    }

    if (!whereIn || Object.keys(whereIn).length === 0) {
      throw new NoWhereInUpdateQueryError(tableName);
    }

    assertSafeIdentifier(schema, "schema");
    assertSafeIdentifier(tableName, "tableName");
    keys.forEach((key) => assertSafeIdentifier(key, `column in ${tableName}`));

    const values: unknown[] = [];
    let paramIndex = 1;

    const setClauses = keys.map((key) => {
      values.push(data[key] ?? null);
      return `"${key}" = $${paramIndex++}`;
    });

    const whereClauses: string[] = [];
    for (const [column, filterValues] of Object.entries(whereIn)) {
      assertSafeIdentifier(column, `whereIn in ${tableName}`);
      const placeholders = filterValues.map(() => `$${paramIndex++}`);
      values.push(...filterValues);
      whereClauses.push(`"${column}" IN (${placeholders.join(", ")})`);
    }

    return {
      text: `UPDATE "${schema}"."${tableName}" SET ${setClauses.join(", ")} WHERE ${whereClauses.join(" AND ")}${buildReturningClause(returning)}`,
      values,
    };
  }

  /** Builds a parameterized SQL DELETE query
   * @throws {NoWhereInDeleteQueryError} If there is no WHERE clause and dangerouslyDeleteAllRows is not confirmed
   * @throws {InvalidSqlIdentifierError} If any identifier contains unsafe characters
   */
  static delete(params: IDBDeleteQuery): IParameterizedQuery {
    const { schema = "public", tableName, whereIn = {}, dangerouslyDeleteAllRows, returning } = params;
    const whereKeys: string[] = Object.keys(whereIn);

    if (!dangerouslyDeleteAllRows?.confirmed && whereKeys.length === 0) {
      throw new NoWhereInDeleteQueryError(tableName);
    }

    assertSafeIdentifier(schema, "schema");
    assertSafeIdentifier(tableName, "tableName");

    if (dangerouslyDeleteAllRows?.confirmed) {
      console.warn(`[SECURITY] DELETE ALL executed on "${schema}"."${tableName}"`);
      return {
        text: `DELETE FROM "${schema}"."${tableName}"${buildReturningClause(returning)}`,
        values: [],
      };
    }

    const values: unknown[] = [];
    let paramIndex = 1;
    const whereClauses: string[] = [];

    for (const [column, filterValues] of Object.entries(whereIn)) {
      assertSafeIdentifier(column, `whereIn in ${tableName}`);
      const placeholders = filterValues.map(() => `$${paramIndex++}`);
      values.push(...filterValues);
      whereClauses.push(`"${column}" IN (${placeholders.join(", ")})`);
    }

    return {
      text: `DELETE FROM "${schema}"."${tableName}" WHERE ${whereClauses.join(" AND ")}${buildReturningClause(returning)}`,
      values,
    };
  }

  /** Builds a parameterized SQL UPSERT query (INSERT ... ON CONFLICT (...) DO UPDATE SET ...)
   * @throws {NoDataToInsertError} If there is no data to insert
   * @throws {NoConflictColumnsProvidedError} If conflictColumns is empty
   * @throws {InvalidSqlIdentifierError} If any identifier contains unsafe characters
   */
  static upsert(params: IDBUpsertQuery): IParameterizedQuery {
    const { schema = "public", tableName, data, conflictColumns, insertColumns, excludeFromInsert, updateColumns, excludeFromUpdate, returning } = params;
    const records: DataRecord[] = !Array.isArray(data) ? [data as DataRecord] : (data as DataRecord[]);
    const cleanedRecords = removeUndefinedFromObjectList(records) as DataRecord[];
    const [firstRecord] = cleanedRecords;

    if (!firstRecord) {
      throw new NoDataToInsertError(tableName);
    }

    if (!conflictColumns || conflictColumns.length === 0) {
      throw new NoConflictColumnsProvidedError(tableName);
    }

    assertSafeIdentifier(schema, "schema");
    assertSafeIdentifier(tableName, "tableName");

    const baseColumns: string[] = Object.keys(firstRecord);

    let finalInsertColumns = baseColumns;
    if (insertColumns && insertColumns.length > 0) {
      finalInsertColumns = baseColumns.filter((col) => insertColumns.includes(col));
    }
    if (excludeFromInsert && excludeFromInsert.length > 0) {
      finalInsertColumns = finalInsertColumns.filter((col) => !excludeFromInsert.includes(col));
    }

    if (finalInsertColumns.length === 0) {
      throw new NoDataToInsertError(tableName);
    }

    finalInsertColumns.forEach((col) => assertSafeIdentifier(col, `column in ${tableName}`));
    conflictColumns.forEach((col) => assertSafeIdentifier(col, `conflictColumn in ${tableName}`));

    let finalUpdateColumns = baseColumns;
    if (updateColumns && updateColumns.length > 0) {
      finalUpdateColumns = baseColumns.filter((col) => updateColumns.includes(col));
    }
    finalUpdateColumns = finalUpdateColumns.filter((col) => !conflictColumns.includes(col));
    if (excludeFromUpdate && excludeFromUpdate.length > 0) {
      finalUpdateColumns = finalUpdateColumns.filter((col) => !excludeFromUpdate.includes(col));
    }

    if (finalUpdateColumns.length === 0) {
      throw new NoColumnsToUpdateError(tableName);
    }

    finalUpdateColumns.forEach((col) => assertSafeIdentifier(col, `updateColumn in ${tableName}`));

    const values: unknown[] = [];
    let paramIndex = 1;

    const placeholderRows = cleanedRecords.map((record: DataRecord) => {
      const row = finalInsertColumns.map((col) => {
        values.push(record[col] ?? null);
        return `$${paramIndex++}`;
      });
      return `(${row.join(", ")})`;
    });

    const safeColumns = finalInsertColumns.map((col) => `"${col}"`).join(", ");
    const conflictClause = conflictColumns.map((col) => `"${col}"`).join(", ");
    const updateClause = finalUpdateColumns.map((col) => `"${col}" = EXCLUDED."${col}"`).join(", ");

    return {
      text: `INSERT INTO "${schema}"."${tableName}" (${safeColumns}) VALUES ${placeholderRows.join(", ")} ON CONFLICT (${conflictClause}) DO UPDATE SET ${updateClause}${buildReturningClause(returning)}`,
      values,
    };
  }
}
