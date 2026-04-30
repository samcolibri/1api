import { Pool } from "pg";

import { badRequest } from "../../../errors";
import type { Connector, ConnectorSchema, ReadFilterValue, ReadQueryInput, ReadQueryResult } from "../connector.interface";

const identifierPattern = /^[A-Za-z_][A-Za-z0-9_]*$/;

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
    const tableName = this.quoteQualifiedIdentifier(input.table);
    const selectColumns = this.buildSelectColumns(input.allowedColumns);
    const { whereSql, values } = this.buildWhereClause(input.filters, input.allowedColumns);
    const maxRows = Math.max(1, Math.floor(input.maxRows));
    const requestedLimit = input.limit === undefined ? maxRows : Math.max(1, Math.floor(input.limit));
    const effectiveLimit = Math.min(requestedLimit, maxRows);
    const limitParameter = values.length + 1;
    const sql = `select ${selectColumns} from ${tableName}${whereSql} limit $${limitParameter}`;
    const client = await this.pool.connect();

    try {
      await client.query("begin transaction read only");
      await client.query("select set_config('statement_timeout', $1, true)", [`${this.statementTimeoutMs}ms`]);

      const result = await client.query<Record<string, unknown>>(sql, [...values, effectiveLimit]);
      await client.query("commit");

      return {
        rows: result.rows,
        rowCount: result.rows.length,
        columns: result.fields.map((field) => field.name)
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

  private buildSelectColumns(allowedColumns?: string[]): string {
    if (!allowedColumns?.length) {
      return "*";
    }

    return Array.from(new Set(allowedColumns)).map((column) => this.quoteIdentifier(column)).join(", ");
  }

  private buildWhereClause(
    filters: Record<string, ReadFilterValue> | undefined,
    allowedColumns?: string[]
  ): { whereSql: string; values: ReadFilterValue[] } {
    const entries = Object.entries(filters ?? {});

    if (entries.length === 0) {
      return { whereSql: "", values: [] };
    }

    const allowed = allowedColumns?.length ? new Set(allowedColumns) : undefined;
    const values: ReadFilterValue[] = [];
    const clauses = entries.map(([column, value]) => {
      if (allowed && !allowed.has(column)) {
        throw badRequest("Filter column is not allowed by policy", { column });
      }

      values.push(value);
      return `${this.quoteIdentifier(column)} is not distinct from $${values.length}`;
    });

    return {
      whereSql: ` where ${clauses.join(" and ")}`,
      values
    };
  }

  private quoteQualifiedIdentifier(identifier: string): string {
    const parts = identifier.split(".");

    if (parts.length < 1 || parts.length > 2 || parts.some((part) => part.length === 0)) {
      throw badRequest("Invalid table identifier", { table: identifier });
    }

    return parts.map((part) => this.quoteIdentifier(part)).join(".");
  }

  private quoteIdentifier(identifier: string): string {
    if (!identifierPattern.test(identifier)) {
      throw badRequest("Invalid SQL identifier", { identifier });
    }

    return `"${identifier}"`;
  }
}
