import type { AuditService } from "../modules/audit/audit.service";
import type { PolicyEngine } from "../modules/policy/policy.engine";
import type { ResourceRegistry } from "../modules/resources/resource.registry";
import type { TokenContext } from "../modules/tokens/token.service";

export type McpServices = {
  policyEngine: PolicyEngine;
  registry: ResourceRegistry;
  auditService: AuditService;
};

type JsonRpcRequest = {
  jsonrpc: "2.0";
  id?: string | number | null;
  method: string;
  params?: unknown;
};

type JsonRpcResponse = {
  jsonrpc: "2.0";
  id?: string | number | null;
  result?: unknown;
  error?: { code: number; message: string; data?: unknown };
};

const SERVER_INFO = { name: "1api", version: "0.1.0" };
const PROTOCOL_VERSION = "2024-11-05";

const TOOL_LIST_RESOURCES = {
  name: "list_resources",
  description: "List database resources available to this token",
  inputSchema: { type: "object", properties: {} }
};

const TOOL_GET_SCHEMA = {
  name: "get_schema",
  description: "Get table/column schema for a resource",
  inputSchema: {
    type: "object",
    properties: {
      resource: { type: "string", description: "Resource slug (e.g. 'demo-db')" }
    },
    required: ["resource"]
  }
};

const TOOL_QUERY_TABLE = {
  name: "query_table",
  description: "Query rows from a database table. Returns columns and rows.",
  inputSchema: {
    type: "object",
    properties: {
      resource: { type: "string", description: "Resource slug" },
      table: { type: "string", description: "Table name to query" },
      filters: {
        type: "object",
        description: "Key-value pairs to filter rows (equality)",
        additionalProperties: true
      },
      limit: { type: "number", description: "Max number of rows to return" }
    },
    required: ["resource", "table"]
  }
};

function buildToolList(policy: TokenContext["policy"]) {
  const hasQuery = Object.values(policy.resources).some((r) => r.actions.includes("query"));
  const hasSchema = Object.values(policy.resources).some((r) => r.actions.includes("schema"));

  const tools = [TOOL_LIST_RESOURCES];
  if (hasSchema) tools.push(TOOL_GET_SCHEMA);
  if (hasQuery) tools.push(TOOL_QUERY_TABLE);

  return tools;
}

function textContent(text: string) {
  return { content: [{ type: "text", text }] };
}

function errorContent(message: string) {
  return { content: [{ type: "text", text: message }], isError: true };
}

export async function handleMcpMessage(
  message: JsonRpcRequest,
  context: TokenContext,
  services: McpServices,
  ip: string
): Promise<JsonRpcResponse | null> {
  const { method, id, params } = message;

  if (id === undefined) {
    return null;
  }

  try {
    switch (method) {
      case "initialize": {
        return {
          jsonrpc: "2.0",
          id,
          result: {
            protocolVersion: PROTOCOL_VERSION,
            capabilities: { tools: {} },
            serverInfo: SERVER_INFO
          }
        };
      }

      case "ping": {
        return { jsonrpc: "2.0", id, result: {} };
      }

      case "tools/list": {
        return {
          jsonrpc: "2.0",
          id,
          result: { tools: buildToolList(context.policy) }
        };
      }

      case "tools/call": {
        const p = params as { name?: string; arguments?: Record<string, unknown> };
        const toolName = p?.name;
        const args = p?.arguments ?? {};
        const result = await callTool(toolName, args, context, services, ip);
        return { jsonrpc: "2.0", id, result };
      }

      default: {
        return {
          jsonrpc: "2.0",
          id,
          error: { code: -32601, message: `Method not found: ${method}` }
        };
      }
    }
  } catch (error) {
    return {
      jsonrpc: "2.0",
      id,
      error: {
        code: -32603,
        message: error instanceof Error ? error.message : "Internal error"
      }
    };
  }
}

async function callTool(
  name: string | undefined,
  args: Record<string, unknown>,
  context: TokenContext,
  services: McpServices,
  ip: string
): Promise<unknown> {
  switch (name) {
    case "list_resources": {
      const resourceSlugs = Object.keys(context.policy.resources);
      return textContent(
        `Resources available to this token:\n${resourceSlugs.map((r) => `- ${r}`).join("\n")}`
      );
    }

    case "get_schema": {
      const resource = String(args.resource ?? "");
      let rowCount = 0;
      let metadata: Record<string, unknown> = { status: "success" };

      try {
        services.policyEngine.assertAllowed(context.policy, resource, "schema");
        const schema = await services.registry.introspectPostgres(resource);
        rowCount = schema.tables.length;

        const schemaText = schema.tables
          .map((t) => {
            const cols = t.columns.map((c) => `  ${c.name} (${c.type}${c.nullable ? ", nullable" : ""})`).join("\n");
            return `Table: ${t.name}\n${cols}`;
          })
          .join("\n\n");

        return textContent(`Schema for resource "${resource}":\n\n${schemaText}`);
      } catch (error) {
        metadata = { status: "error", error: error instanceof Error ? error.message : "Unknown error" };
        const msg = error instanceof Error ? error.message : "Unknown error";
        return errorContent(`Failed to get schema for "${resource}": ${msg}`);
      } finally {
        await services.auditService.logAccess({
          tokenId: context.tokenId,
          resource,
          action: "schema",
          rowCount,
          ip,
          metadata
        });
      }
    }

    case "query_table": {
      const resource = String(args.resource ?? "");
      const table = String(args.table ?? "");
      const filters = (args.filters as Record<string, unknown> | undefined) ?? {};
      const limit = typeof args.limit === "number" ? args.limit : undefined;
      let rowCount = 0;
      let metadata: Record<string, unknown> = { status: "success", table };

      try {
        services.policyEngine.assertAllowed(context.policy, resource, "query");
        services.policyEngine.assertAllowed(context.policy, resource, "query", table);
        const executionPolicy = services.policyEngine.getExecutionPolicy(context.policy, resource, table);

        const result = await services.registry.executePostgresRead(resource, {
          table,
          filters: sanitizeFilters(filters),
          limit,
          maxRows: executionPolicy.maxRows,
          allowedColumns: executionPolicy.allowedColumns
        });

        rowCount = result.rowCount;
        metadata = { status: "success", table };

        const header = result.columns.join(" | ");
        const separator = result.columns.map(() => "---").join(" | ");
        const rows = result.rows.map((r) => result.columns.map((c) => String(r[c] ?? "")).join(" | ")).join("\n");
        const tableText = `${header}\n${separator}\n${rows}`;

        return textContent(
          `resource: ${resource}, table: ${table}\n\n${tableText}\n\n${rowCount} row(s) returned.`
        );
      } catch (error) {
        metadata = {
          status: "error",
          table,
          error: error instanceof Error ? error.message : "Unknown error"
        };
        const msg = error instanceof Error ? error.message : "Unknown error";
        return errorContent(`Failed to query "${resource}.${table}": ${msg}`);
      } finally {
        await services.auditService.logAccess({
          tokenId: context.tokenId,
          resource,
          action: "query",
          rowCount,
          ip,
          metadata
        });
      }
    }

    default: {
      return errorContent(`Unknown tool: ${name}`);
    }
  }
}

function sanitizeFilters(raw: Record<string, unknown>): Record<string, string | number | boolean | null> {
  const out: Record<string, string | number | boolean | null> = {};
  for (const [k, v] of Object.entries(raw)) {
    if (v === null || typeof v === "string" || typeof v === "number" || typeof v === "boolean") {
      out[k] = v;
    }
  }
  return out;
}
