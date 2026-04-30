import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";

import type { ResourceRegistry } from "./resource.registry";

type PreHandler = (request: FastifyRequest, reply: FastifyReply) => void | Promise<void>;

const registerPostgresSchema = z
  .object({
    name: z.string().min(1).max(160).regex(/^[a-zA-Z0-9_.-]+$/),
    dsn: z.string().url()
  })
  .strict();

const resourceParamsSchema = z.object({
  name: z.string().min(1).max(160)
});

export function registerResourceRoutes(
  app: FastifyInstance,
  registry: ResourceRegistry,
  adminAuth: PreHandler
) {
  app.get("/v1/resources", { preHandler: adminAuth }, async () => {
    const resources = await registry.listResources();
    return {
      resources: resources.map((resource) => ({
        id: resource.id,
        name: resource.name,
        connector_type: resource.connectorType,
        created_at: resource.createdAt.toISOString(),
        updated_at: resource.updatedAt.toISOString()
      }))
    };
  });

  app.post("/v1/connectors/postgres", { preHandler: adminAuth }, async (request, reply) => {
    const body = registerPostgresSchema.parse(request.body);
    const resource = await registry.registerPostgres(body.name, body.dsn);

    reply.code(201);
    return {
      id: resource.id,
      name: resource.name,
      connector_type: resource.connectorType,
      created_at: resource.createdAt.toISOString(),
      updated_at: resource.updatedAt.toISOString()
    };
  });

  app.get("/v1/connectors/:name/resources", { preHandler: adminAuth }, async (request) => {
    const params = resourceParamsSchema.parse(request.params);
    const schema = await registry.introspectPostgres(params.name);

    return { resource: params.name, schema };
  });

  app.get("/v1/resources/:name/schema", { preHandler: adminAuth }, async (request) => {
    const params = resourceParamsSchema.parse(request.params);
    const schema = await registry.introspectPostgres(params.name);

    return { resource: params.name, schema };
  });
}
