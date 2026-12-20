import type { PoolClient, QueryResultRow } from 'pg';

export type AuthSqlTransaction = PoolClient;

export async function queryAuthSql<Row extends QueryResultRow>(
  executor: AuthSqlTransaction,
  text: string,
  values: unknown[] = [],
): Promise<Row[]> {
  const result = await executor.query<Row>(text, values);
  return result.rows;
}

export async function executeAuthSql(
  executor: AuthSqlTransaction,
  text: string,
  values: unknown[] = [],
): Promise<number> {
  const result = await executor.query(text, values);
  return result.rowCount ?? 0;
}
