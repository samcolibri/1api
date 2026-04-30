import { Pool } from "pg";

import { badRequest } from "../../../errors";
import type { Connector, ConnectorSchema, ReadQueryInput, ReadQueryResult } from "../connector.interface";

const bannedSqlPattern =
  /\b(insert|update|delete|drop|alter|create|truncate|grant|revoke|copy|call|execute|merge|vacuum|analyze)\b/i;

export class PostgresConnector implements Connector {
  private readonly pool: Pool;

  constructor(
    dsn: string,
    private readonly statementTimeoutMs: number
  ) {
    this.pool = new Pool({
      connectionString: dsn,
      max: 5
    });
  }

  async introspect(): Promise<ConnectorSchema> {
    const result = await this.pool.query<{
      table_schema: string;
      table_name: string;
      column_name: string;
      data_type: string;
      is_nullable: "YES" | "NO";
      ordinal_position: number;
    }>(
      `
        select table_schema, table_name, column_name, data_type, is_nullable, ordinal_position
        from information_schema.columns
        where table_schema not in ('pg_catalog', 'information_schema')
        order by table_schema, table_name, ordinal_position
      `
    );

    const tables = new Map<string, ConnectorSchema["tables"][number]>();

    for (const row of result.rows) {
      const key = `${row.table_schema}.${row.table_name}`;
      const table =
        tables.get(key) ??
        {
          schema: row.table_schema,
          name: row.table_name,
          columns: []
        };

      table.columns.push({
        name: row.column_name,
        dataType: row.data_type,
        nullable: row.is_nullable === "YES"
      });

      tables.set(key, table);
    }

    return { tables: Array.from(tables.values()) };
  }

  async executeRead(input: ReadQueryInput): Promise<ReadQueryResult> {
    const sql = this.normalizeReadSql(input.sql);
    const params = input.params ?? [];
    const maxRows = Math.max(1, Math.floor(input.maxRows));
    const limitParameter = params.length + 1;
    const wrappedSql = `select * from (${sql}) as oneapi_read_query limit $${limitParameter}`;
    const client = await this.pool.connect();

    try {
      await client.query("begin transaction read only");
      await client.query("select set_config('statement_timeout', $1, true)", [`${this.statementTimeoutMs}ms`]);

      const result = await client.query(wrappedSql, [...params, maxRows]);
      await client.query("commit");

      const rows = this.filterRows(result.rows, input.allowedColumns);
      const columns = rows.length > 0 ? Object.keys(rows[0]) : this.filterColumnsFromFields(result.fields, input.allowedColumns);

      return {
        rows,
        rowCount: rows.length,
        columns
      };
    } catch (error) {
      await client.query("rollback").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async close(): Promise<void> {
    await this.pool.end();
  }

  private normalizeReadSql(sql: string): string {
    const trimmed = sql.trim().replace(/;$/, "").trim();

    if (!/^(select|with)\b/i.test(trimmed)) {
      throw badRequest("Only SELECT or WITH read queries are allowed");
    }

    if (trimmed.includes(";")) {
      throw badRequest("Multiple SQL statements are not allowed");
    }

    if (bannedSqlPattern.test(trimmed)) {
      throw badRequest("SQL contains a disallowed operation");
    }

    return trimmed;
  }

  private filterRows(rows: Array<Record<string, unknown>>, allowedColumns?: string[]): Array<Record<string, unknown>> {
    if (!allowedColumns?.length) {
      return rows;
    }

    const allowed = new Set(allowedColumns);

    return rows.map((row) =>
      Object.fromEntries(Object.entries(row).filter(([column]) => allowed.has(column)))
    );
  }

  private filterColumnsFromFields(
    fields: Array<{ name: string }>,
    allowedColumns?: string[]
  ): string[] {
    const columns = fields.map((field) => field.name);

    if (!allowedColumns?.length) {
      return columns;
    }

    const allowed = new Set(allowedColumns);
    return columns.filter((column) => allowed.has(column));
  }
}
