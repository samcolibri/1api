import type { FastifyReply, FastifyRequest } from "fastify";

import { unauthorized } from "../errors";
import type { TokenService } from "../modules/tokens/token.service";

export function createGatewayAuthMiddleware(tokenService: TokenService) {
  return async function gatewayAuthMiddleware(request: FastifyRequest, _reply: FastifyReply) {
    const token = extractToken(request);
    request.tokenContext = await tokenService.validateOpaqueToken(token);
  };
}

function extractToken(request: FastifyRequest): string {
  const authorization = request.headers.authorization;

  if (authorization?.startsWith("Bearer ")) {
    return authorization.slice("Bearer ".length).trim();
  }

  const apiToken = request.headers["x-api-token"];

  if (typeof apiToken === "string" && apiToken.length > 0) {
    return apiToken;
  }

  throw unauthorized("Missing bearer token");
}
