import type { TokenContext } from "../modules/tokens/token.service";

declare module "fastify" {
  interface FastifyRequest {
    tokenContext?: TokenContext;
  }
}

export {};
