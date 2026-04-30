import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";

import { badRequest, unauthorized } from "../errors";
import type { AuditService } from "../modules/audit/audit.service";
import type { PolicyEngine } from "../modules/policy/policy.engine";
import type { ResourcePolicy } from "../modules/policy/policy.schema";
import type { ResourceRegistry } from "../modules/resources/resource.registry";
import type { TokenService } from "../modules/tokens/token.service";
import { createGatewayAuthMiddleware } from "./auth.middleware";
import type { GatewayRateLimiter } from "./rate-limiter";

const dataParamsSchema = z.object({
  slug: z.string().min(1).max(160)
});

const filterValueSchema = z.union([z.string(), z.number(), z.boolean(), z.null()]);

const gatewayQueryRequestSchema = z
  .object({
    table: z.string().min(1).max(160).optional(),
    filters: z.record(z.string().min(1).max(160), filterValueSchema).optional(),
    limit: z.number().int().positive().max(100000).optional()
  })
  .strict();

const gatewayQueryStringSchema = z
  .object({
    table: z.string().min(1).max(160).optional(),
    limit: z.coerce.number().int().positive().max(100000).optional()
  })
  .strict();

type GatewayQueryRequest = z.infer<typeof gatewayQueryRequestSchema>;

export function registerGatewayRoutes(
  app: FastifyInstance,
  services: {
    tokenService: TokenService;
    policyEngine: PolicyEngine;
    registry: ResourceRegistry;
    auditService: AuditService;
    rateLimiter: GatewayRateLimiter;
  }
) {
  const auth = createGatewayAuthMiddleware(services.tokenService);
  const rateLimit = services.rateLimiter.createPreHandler();

  app.get(
    "/v1/data/:slug/schema",
    { preHandler: [auth, rateLimit] },
    async (request) => {
      const params = dataParamsSchema.parse(request.params);
      const context = request.tokenContext;
      let rowCount = 0;
      let metadata: Record<string, unknown> = { status: "success" };

      if (!context) {
        throw unauthorized();
      }

      try {
        services.policyEngine.assertAllowed(context.policy, params.slug, "schema");
        const schema = await services.registry.introspectPostgres(params.slug);
        rowCount = schema.tables.length;

        return { resource: params.slug, schema };
      } catch (error) {
        metadata = { status: "error", error: error instanceof Error ? error.message : "Unknown error" };
        throw error;
      } finally {
        await services.auditService.logAccess({
          tokenId: context.tokenId,
          resource: params.slug,
          action: "schema",
          rowCount,
          ip: request.ip,
          metadata
        });
      }
    }
  );

  app.get(
    "/v1/data/:slug",
    { preHandler: [auth, rateLimit] },
    async (request) => {
      const query = gatewayQueryStringSchema.parse(request.query);
      return executeGatewayQuery(query, request);
    }
  );

  app.post(
    "/v1/data/:slug",
    { preHandler: [auth, rateLimit] },
    async (request) => {
      const body = gatewayQueryRequestSchema.parse(request.body ?? {});
      return executeGatewayQuery(body, request);
    }
  );

  async function executeGatewayQuery(query: GatewayQueryRequest, request: FastifyRequest) {
    const params = dataParamsSchema.parse(request.params);
    const context = request.tokenContext;
    let rowCount = 0;
    let table = query.table;
    let metadata: Record<string, unknown> = { status: "success", table };

    if (!context) {
      throw unauthorized();
    }

    try {
      const resourcePolicy = services.policyEngine.assertAllowed(context.policy, params.slug, "query");
      table = resolveQueryTable(table, params.slug, resourcePolicy);
      services.policyEngine.assertAllowed(context.policy, params.slug, "query", table);
      const executionPolicy = services.policyEngine.getExecutionPolicy(context.policy, params.slug, table);
      const result = await services.registry.executePostgresRead(params.slug, {
        table,
        filters: query.filters,
        limit: query.limit,
        maxRows: executionPolicy.maxRows,
        allowedColumns: executionPolicy.allowedColumns
      });
      rowCount = result.rowCount;
      metadata = { status: "success", table };

      return {
        resource: params.slug,
        table,
        columns: result.columns,
        row_count: result.rowCount,
        rows: result.rows
      };
    } catch (error) {
      metadata = {
        status: "error",
        table,
        error: error instanceof Error ? error.message : "Unknown error"
      };
      throw error;
    } finally {
      await services.auditService.logAccess({
        tokenId: context.tokenId,
        resource: params.slug,
        action: "query",
        rowCount,
        ip: request.ip,
        metadata
      });
    }
  }
}

function resolveQueryTable(
  requestedTable: string | undefined,
  resource: string,
  resourcePolicy: ResourcePolicy
): string {
  if (requestedTable) {
    return requestedTable;
  }

  const allowedTables = resourcePolicy.tables ? Object.keys(resourcePolicy.tables) : [];

  if (allowedTables.length === 1) {
    return allowedTables[0];
  }

  if (allowedTables.length > 1) {
    throw badRequest("table is required when a token policy allows multiple tables");
  }

  // Require explicit table — resource slug may not be a valid SQL identifier
  throw badRequest("table is required: specify ?table=<name> or pass {\"table\":\"<name>\"} in body");
}
