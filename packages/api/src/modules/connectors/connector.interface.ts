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

export type ReadFilterValue = string | number | boolean | null;

export type ReadQueryInput = {
  table: string;
  filters?: Record<string, ReadFilterValue>;
  limit?: number;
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
