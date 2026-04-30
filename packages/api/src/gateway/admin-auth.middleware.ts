import type { FastifyReply, FastifyRequest } from "fastify";

import { config } from "../config";
import { unauthorized } from "../errors";

export async function adminAuthMiddleware(request: FastifyRequest, _reply: FastifyReply) {
  const apiKey = request.headers["x-admin-api-key"];

  if (apiKey !== config.ADMIN_API_KEY) {
    throw unauthorized("Invalid admin API key");
  }
}
