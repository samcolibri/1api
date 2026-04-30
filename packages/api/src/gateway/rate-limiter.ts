import type { FastifyReply, FastifyRequest } from "fastify";

import { tooManyRequests, unauthorized } from "../errors";
import type { PolicyEngine } from "../modules/policy/policy.engine";

type RateWindow = {
  count: number;
  resetAt: number;
};

export class GatewayRateLimiter {
  private readonly windows = new Map<string, RateWindow>();

  constructor(private readonly policyEngine: PolicyEngine) {}

  createPreHandler() {
    return async (request: FastifyRequest, _reply: FastifyReply) => {
      const context = request.tokenContext;

      if (!context) {
        throw unauthorized();
      }

      const params = request.params as { resource?: unknown; slug?: unknown };
      let resource: string | undefined;

      if (typeof params.slug === "string") {
        resource = params.slug;
      } else if (typeof params.resource === "string") {
        resource = params.resource;
      }

      const limit = this.policyEngine.getRateLimit(context.policy, resource);
      const now = Date.now();
      const key = `${context.tokenId}:${request.ip}`;
      const current = this.windows.get(key);

      if (!current || current.resetAt <= now) {
        this.windows.set(key, { count: 1, resetAt: now + 60_000 });
        return;
      }

      if (current.count >= limit) {
        throw tooManyRequests();
      }

      current.count += 1;
    };
  }
}
