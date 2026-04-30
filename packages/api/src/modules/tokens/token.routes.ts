import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";

import { badRequest } from "../../errors";
import { tokenPolicySchema } from "../policy/policy.schema";
import type { TokenService } from "./token.service";

type PreHandler = (request: FastifyRequest, reply: FastifyReply) => void | Promise<void>;

const createTokenRequestSchema = z
  .object({
    name: z.string().min(1).max(160),
    policy: tokenPolicySchema,
    expires_at: z.string().datetime().optional(),
    expires_in_seconds: z.number().int().positive().optional()
  })
  .strict()
  .refine((body) => !(body.expires_at && body.expires_in_seconds), {
    message: "Use either expires_at or expires_in_seconds, not both"
  });

const revokeParamsSchema = z.object({
  id: z.string().uuid()
});

export function registerTokenRoutes(
  app: FastifyInstance,
  tokenService: TokenService,
  adminAuth: PreHandler
) {
  app.get("/v1/tokens", { preHandler: adminAuth }, async () => {
    const tokens = await tokenService.listTokens();
    return {
      tokens: tokens.map((t) => ({
        id: t.id,
        name: t.name,
        policy: t.policy,
        expires_at: t.expiresAt.toISOString(),
        revoked_at: t.revokedAt?.toISOString() ?? null,
        created_at: t.createdAt.toISOString()
      }))
    };
  });

  app.post("/v1/tokens", { preHandler: adminAuth }, async (request, reply) => {
    const body = createTokenRequestSchema.parse(request.body);
    const expiresAt = body.expires_at ? new Date(body.expires_at) : undefined;

    if (expiresAt && expiresAt <= new Date()) {
      throw badRequest("expires_at must be in the future");
    }

    const result = await tokenService.createToken({
      name: body.name,
      policy: body.policy,
      expiresAt,
      ttlSeconds: body.expires_in_seconds
    });

    reply.code(201);
    return {
      token: result.token,
      token_id: result.record.id,
      expires_at: result.record.expiresAt.toISOString(),
      policy: result.record.policy
    };
  });

  app.delete("/v1/tokens/:id", { preHandler: adminAuth }, async (request) => {
    const params = revokeParamsSchema.parse(request.params);
    const token = await tokenService.revokeToken(params.id);

    return {
      token_id: token.id,
      revoked_at: token.revokedAt?.toISOString() ?? new Date().toISOString()
    };
  });
}
