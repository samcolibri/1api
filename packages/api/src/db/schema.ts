import { sql } from "drizzle-orm";
import { index, integer, jsonb, pgTable, text, timestamp, uniqueIndex, uuid, varchar } from "drizzle-orm/pg-core";

import type { TokenPolicy } from "../modules/policy/policy.schema";

export const tokens = pgTable(
  "tokens",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    name: varchar("name", { length: 160 }).notNull(),
    tokenHash: text("token_hash").notNull(),
    policy: jsonb("policy").$type<TokenPolicy>().notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull()
  },
  (table) => ({
    tokenHashIdx: uniqueIndex("tokens_token_hash_idx").on(table.tokenHash),
    expiresAtIdx: index("tokens_expires_at_idx").on(table.expiresAt)
  })
);

export const vaultSecrets = pgTable(
  "vault_secrets",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    name: varchar("name", { length: 240 }).notNull(),
    ciphertext: text("ciphertext").notNull(),
    iv: text("iv").notNull(),
    authTag: text("auth_tag").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull()
  },
  (table) => ({
    nameIdx: uniqueIndex("vault_secrets_name_idx").on(table.name)
  })
);

export const resources = pgTable(
  "resources",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    name: varchar("name", { length: 160 }).notNull(),
    connectorType: varchar("connector_type", { length: 80 }).notNull(),
    dsnSecretName: varchar("dsn_secret_name", { length: 240 }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull()
  },
  (table) => ({
    nameIdx: uniqueIndex("resources_name_idx").on(table.name),
    typeIdx: index("resources_connector_type_idx").on(table.connectorType)
  })
);

export const auditLogs = pgTable(
  "audit_logs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tokenId: uuid("token_id"),
    resource: varchar("resource", { length: 160 }).notNull(),
    action: varchar("action", { length: 80 }).notNull(),
    rowCount: integer("row_count").notNull().default(0),
    ip: varchar("ip", { length: 128 }).notNull(),
    metadata: jsonb("metadata").$type<Record<string, unknown>>().notNull().default(sql`'{}'::jsonb`),
    timestamp: timestamp("timestamp", { withTimezone: true }).defaultNow().notNull()
  },
  (table) => ({
    tokenTimeIdx: index("audit_logs_token_time_idx").on(table.tokenId, table.timestamp),
    resourceTimeIdx: index("audit_logs_resource_time_idx").on(table.resource, table.timestamp)
  })
);

export type TokenRecord = typeof tokens.$inferSelect;
export type VaultSecretRecord = typeof vaultSecrets.$inferSelect;
export type ResourceRecord = typeof resources.$inferSelect;
export type AuditLogRecord = typeof auditLogs.$inferSelect;
