export type ConnectorSchema = {
  tables: Array<{
    schema: string;
    name: string;
    columns: Array<{
      name: string;
      dataType: string;
      nullable: boolean;
    }>;
  }>;
};

export type ReadQueryInput = {
  sql: string;
  params?: Array<string | number | boolean | null>;
  maxRows: number;
  allowedColumns?: string[];
};

export type ReadQueryResult = {
  rows: Array<Record<string, unknown>>;
  rowCount: number;
  columns: string[];
};

export interface Connector {
  introspect(): Promise<ConnectorSchema>;
  executeRead(input: ReadQueryInput): Promise<ReadQueryResult>;
  close(): Promise<void>;
}
