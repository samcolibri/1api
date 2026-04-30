import type { FastifyInstance } from "fastify";
import { z } from "zod";

import { unauthorized } from "../errors";
import type { AuditService } from "../modules/audit/audit.service";
import type { PolicyEngine } from "../modules/policy/policy.engine";
import type { ResourceRegistry } from "../modules/resources/resource.registry";
import type { TokenService } from "../modules/tokens/token.service";
import { createGatewayAuthMiddleware } from "./auth.middleware";
import type { GatewayRateLimiter } from "./rate-limiter";

const resourceParamsSchema = z.object({
  resource: z.string().min(1).max(160)
});

const gatewayQueryRequestSchema = z
  .object({
    sql: z.string().min(1),
    params: z.array(z.union([z.string(), z.number(), z.boolean(), z.null()])).optional(),
    table: z.string().min(1).max(160).optional()
  })
  .strict();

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
    "/gateway/resources/:resource/schema",
    { preHandler: [auth, rateLimit] },
    async (request) => {
      const params = resourceParamsSchema.parse(request.params);
      const context = request.tokenContext;
      let rowCount = 0;
      let metadata: Record<string, unknown> = { status: "success" };

      if (!context) {
        throw unauthorized();
      }

      try {
        services.policyEngine.assertAllowed(context.policy, params.resource, "schema");
        const schema = await services.registry.introspectPostgres(params.resource);
        rowCount = schema.tables.length;

        return { resource: params.resource, schema };
      } catch (error) {
        metadata = { status: "error", error: error instanceof Error ? error.message : "Unknown error" };
        throw error;
      } finally {
        await services.auditService.logAccess({
          tokenId: context.tokenId,
          resource: params.resource,
          action: "schema",
          rowCount,
          ip: request.ip,
          metadata
        });
      }
    }
  );

  app.post(
    "/gateway/resources/:resource/query",
    { preHandler: [auth, rateLimit] },
    async (request) => {
      const params = resourceParamsSchema.parse(request.params);
      const body = gatewayQueryRequestSchema.parse(request.body);
      const context = request.tokenContext;
      let rowCount = 0;
      let metadata: Record<string, unknown> = { status: "success", table: body.table };

      if (!context) {
        throw unauthorized();
      }

      try {
        services.policyEngine.assertAllowed(context.policy, params.resource, "query", body.table);
        const executionPolicy = services.policyEngine.getExecutionPolicy(context.policy, params.resource, body.table);
        const result = await services.registry.executePostgresRead(params.resource, {
          sql: body.sql,
          params: body.params,
          maxRows: executionPolicy.maxRows,
          allowedColumns: executionPolicy.allowedColumns
        });
        rowCount = result.rowCount;

        return {
          resource: params.resource,
          columns: result.columns,
          row_count: result.rowCount,
          rows: result.rows
        };
      } catch (error) {
        metadata = {
          status: "error",
          table: body.table,
          error: error instanceof Error ? error.message : "Unknown error"
        };
        throw error;
      } finally {
        await services.auditService.logAccess({
          tokenId: context.tokenId,
          resource: params.resource,
          action: "query",
          rowCount,
          ip: request.ip,
          metadata
        });
      }
    }
  );
}
