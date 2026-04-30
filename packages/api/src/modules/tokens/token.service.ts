import { createHmac, randomBytes } from "crypto";

import { and, desc, eq, gt, isNull } from "drizzle-orm";

import { config } from "../../config";
import { db } from "../../db/client";
import { tokens, type TokenRecord } from "../../db/schema";
import { unauthorized } from "../../errors";
import { tokenPolicySchema, type TokenPolicy } from "../policy/policy.schema";

export type TokenContext = {
  tokenId: string;
  policy: TokenPolicy;
  expiresAt: Date;
};

export type CreateTokenInput = {
  name: string;
  policy: TokenPolicy;
  expiresAt?: Date;
  ttlSeconds?: number;
};

export class TokenService {
  hashToken(token: string): string {
    return createHmac("sha256", config.TOKEN_HASH_SECRET).update(token).digest("hex");
  }

  async createToken(input: CreateTokenInput): Promise<{ token: string; record: TokenRecord }> {
    const opaqueToken = `oneapi_${randomBytes(32).toString("base64url")}`;
    const tokenHash = this.hashToken(opaqueToken);
    const expiresAt =
      input.expiresAt ?? new Date(Date.now() + (input.ttlSeconds ?? config.DEFAULT_TOKEN_TTL_SECONDS) * 1000);
    const policy = tokenPolicySchema.parse(input.policy);

    const [record] = await db
      .insert(tokens)
      .values({
        name: input.name,
        tokenHash,
        policy,
        expiresAt
      })
      .returning();

    return { token: opaqueToken, record };
  }

  async validateOpaqueToken(token: string): Promise<TokenContext> {
    const tokenHash = this.hashToken(token);
    const [record] = await db
      .select()
      .from(tokens)
      .where(and(eq(tokens.tokenHash, tokenHash), isNull(tokens.revokedAt), gt(tokens.expiresAt, new Date())))
      .limit(1);

    if (!record) {
      throw unauthorized("Invalid or expired token");
    }

    return {
      tokenId: record.id,
      policy: tokenPolicySchema.parse(record.policy),
      expiresAt: record.expiresAt
    };
  }

  async revokeToken(tokenId: string): Promise<TokenRecord> {
    const [record] = await db.update(tokens).set({ revokedAt: new Date() }).where(eq(tokens.id, tokenId)).returning();

    if (!record) {
      throw unauthorized("Token not found");
    }

    return record;
  }

  async listTokens(limit = 100): Promise<Array<Omit<TokenRecord, "tokenHash">>> {
    const records = await db.select().from(tokens).orderBy(desc(tokens.createdAt)).limit(limit);

    return records.map(({ tokenHash: _tokenHash, ...record }) => record);
  }
}
