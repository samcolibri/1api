import { config as dotenvConfig } from "dotenv";
dotenvConfig({ override: true });

import { z } from "zod";

const intFromEnv = (fallback: number) =>
  z.preprocess(
    (value) => {
      if (value === undefined || value === "") {
        return fallback;
      }

      return Number(value);
    },
    z.number().int().positive()
  );

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  HOST: z.string().default("0.0.0.0"),
  PORT: intFromEnv(3000),
  LOG_LEVEL: z.string().default("info"),
  ADMIN_API_KEY: z.string().min(24),
  DATABASE_URL: z.string().url(),
  TOKEN_HASH_SECRET: z.string().min(32),
  VAULT_MASTER_SECRET: z.string().min(32),
  VAULT_MASTER_SALT: z.string().min(12),
  VAULT_PBKDF2_ITERATIONS: intFromEnv(310000),
  DEFAULT_TOKEN_TTL_SECONDS: intFromEnv(60 * 60 * 24 * 30),
  DEFAULT_MAX_ROWS: intFromEnv(1000),
  DEFAULT_RATE_LIMIT_PER_MINUTE: intFromEnv(120),
  POSTGRES_STATEMENT_TIMEOUT_MS: intFromEnv(5000)
});

export const config = envSchema.parse(process.env);
