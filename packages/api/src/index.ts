import cors from "@fastify/cors";
import Fastify from "fastify";
import { ZodError } from "zod";

import { config } from "./config";
import { metadataPool } from "./db/client";
import { HttpError } from "./errors";
import { adminAuthMiddleware } from "./gateway/admin-auth.middleware";
import { GatewayRateLimiter } from "./gateway/rate-limiter";
import { registerGatewayRoutes } from "./gateway/request-router";
import { AuditService } from "./modules/audit/audit.service";
import { registerAuditRoutes } from "./modules/audit/audit.routes";
import { PolicyEngine } from "./modules/policy/policy.engine";
import { ResourceRegistry } from "./modules/resources/resource.registry";
import { registerResourceRoutes } from "./modules/resources/resource.routes";
import { TokenService } from "./modules/tokens/token.service";
import { registerTokenRoutes } from "./modules/tokens/token.routes";
import { VaultService } from "./modules/vault/vault.service";
import { registerVaultRoutes } from "./modules/vault/vault.routes";

export async function buildServer() {
  const app = Fastify({
    logger: {
      level: config.LOG_LEVEL
    },
    trustProxy: true
  });

  const tokenService = new TokenService();
  const vaultService = new VaultService();
  const policyEngine = new PolicyEngine();
  const auditService = new AuditService();
  const registry = new ResourceRegistry(vaultService);
  const rateLimiter = new GatewayRateLimiter(policyEngine);

  await app.register(cors, { origin: ["http://localhost:3001", "http://127.0.0.1:3001"] });

  app.get("/v1/health", async () => ({ ok: true }));

  registerTokenRoutes(app, tokenService, adminAuthMiddleware);
  registerVaultRoutes(app, vaultService, adminAuthMiddleware);
  registerResourceRoutes(app, registry, adminAuthMiddleware);
  registerAuditRoutes(app, auditService, adminAuthMiddleware);
  registerGatewayRoutes(app, {
    tokenService,
    policyEngine,
    registry,
    auditService,
    rateLimiter
  });

  app.setErrorHandler((error, request, reply) => {
    if (error instanceof ZodError) {
      reply.status(400).send({
        code: "validation_error",
        error: "Validation failed",
        details: error.flatten()
      });
      return;
    }

    if (error instanceof HttpError) {
      reply.status(error.statusCode).send({
        code: error.code,
        error: error.message,
        details: error.details
      });
      return;
    }

    request.log.error(error);
    reply.status(500).send({
      code: "internal_server_error",
      error: "Internal server error"
    });
  });

  app.addHook("onClose", async () => {
    await registry.close();
    await metadataPool.end();
  });

  return app;
}

async function main() {
  const app = await buildServer();
  await app.listen({
    host: config.HOST,
    port: config.PORT
  });
}

if (require.main === module) {
  main().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
