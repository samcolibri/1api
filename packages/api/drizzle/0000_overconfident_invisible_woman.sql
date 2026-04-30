CREATE TABLE IF NOT EXISTS "audit_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"token_id" uuid,
	"resource" varchar(160) NOT NULL,
	"action" varchar(80) NOT NULL,
	"row_count" integer DEFAULT 0 NOT NULL,
	"ip" varchar(128) NOT NULL,
	"metadata" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"timestamp" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "resources" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" varchar(160) NOT NULL,
	"connector_type" varchar(80) NOT NULL,
	"dsn_secret_name" varchar(240) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "tokens" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" varchar(160) NOT NULL,
	"token_hash" text NOT NULL,
	"policy" jsonb NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"revoked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "vault_secrets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" varchar(240) NOT NULL,
	"ciphertext" text NOT NULL,
	"iv" text NOT NULL,
	"auth_tag" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "audit_logs_token_time_idx" ON "audit_logs" USING btree ("token_id","timestamp");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "audit_logs_resource_time_idx" ON "audit_logs" USING btree ("resource","timestamp");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "resources_name_idx" ON "resources" USING btree ("name");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "resources_connector_type_idx" ON "resources" USING btree ("connector_type");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "tokens_token_hash_idx" ON "tokens" USING btree ("token_hash");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "tokens_expires_at_idx" ON "tokens" USING btree ("expires_at");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "vault_secrets_name_idx" ON "vault_secrets" USING btree ("name");