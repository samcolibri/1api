import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";

import type { AuditService } from "./audit.service";

type PreHandler = (request: FastifyRequest, reply: FastifyReply) => void | Promise<void>;

const auditQuerySchema = z.object({
  token_id: z.string().uuid().optional(),
  resource: z.string().min(1).optional(),
  limit: z.coerce.number().int().positive().max(1000).optional()
});

export function registerAuditRoutes(
  app: FastifyInstance,
  auditService: AuditService,
  adminAuth: PreHandler
) {
  app.get("/v1/audit", { preHandler: adminAuth }, async (request) => {
    const query = auditQuerySchema.parse(request.query);
    const logs = await auditService.list({
      tokenId: query.token_id,
      resource: query.resource,
      limit: query.limit
    });

    return {
      audit: logs.map((log) => ({
        id: log.id,
        token_id: log.tokenId,
        resource: log.resource,
        action: log.action,
        row_count: log.rowCount,
        ip: log.ip,
        metadata: log.metadata,
        timestamp: log.timestamp.toISOString()
      }))
    };
  });
}
