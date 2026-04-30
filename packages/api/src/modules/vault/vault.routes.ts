import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";

import { createSecretRequestSchema, secretNameParamsSchema } from "./vault.schema";
import type { VaultService } from "./vault.service";

type PreHandler = (request: FastifyRequest, reply: FastifyReply) => void | Promise<void>;

export function registerVaultRoutes(
  app: FastifyInstance,
  vaultService: VaultService,
  adminAuth: PreHandler
) {
  app.get("/v1/vault/entries", { preHandler: adminAuth }, async () => {
    const secrets = await vaultService.listSecrets();
    return {
      entries: secrets.map((s) => ({
        id: s.id,
        name: s.name,
        updated_at: s.updatedAt.toISOString()
      }))
    };
  });

  app.post("/v1/vault/entries", { preHandler: adminAuth }, async (request, reply) => {
    const body = createSecretRequestSchema.parse(request.body);
    const secret = await vaultService.createSecret(body.name, body.value);

    reply.code(201);
    return {
      secret_id: secret.id,
      name: secret.name,
      updated_at: secret.updatedAt.toISOString()
    };
  });

  app.get("/v1/vault/entries/:name", { preHandler: adminAuth }, async (request) => {
    const params = secretNameParamsSchema.parse(request.params);
    const value = await vaultService.getSecret(params.name);

    return { name: params.name, value };
  });

  app.delete("/v1/vault/entries/:name", { preHandler: adminAuth }, async (request, reply) => {
    const params = secretNameParamsSchema.parse(request.params);
    await vaultService.deleteSecret(params.name);

    reply.code(204);
  });
}
