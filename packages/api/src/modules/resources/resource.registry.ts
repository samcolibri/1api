import { eq } from "drizzle-orm";

import { config } from "../../config";
import { db } from "../../db/client";
import { resources, type ResourceRecord } from "../../db/schema";
import { badRequest, notFound } from "../../errors";
import { PostgresConnector } from "../connectors/postgres/postgres.connector";
import type { ConnectorSchema, ReadQueryInput, ReadQueryResult } from "../connectors/connector.interface";
import type { VaultService } from "../vault/vault.service";

type CachedConnector = {
  connector: PostgresConnector;
  dsnSecretName: string;
};

export class ResourceRegistry {
  private readonly postgresConnectors = new Map<string, CachedConnector>();

  constructor(private readonly vaultService: VaultService) {}

  async registerPostgres(name: string, dsn: string): Promise<ResourceRecord> {
    const dsnSecretName = `resource:${name}:dsn`;
    await this.vaultService.createSecret(dsnSecretName, dsn);

    const [record] = await db
      .insert(resources)
      .values({
        name,
        connectorType: "postgres",
        dsnSecretName,
        updatedAt: new Date()
      })
      .onConflictDoUpdate({
        target: resources.name,
        set: {
          connectorType: "postgres",
          dsnSecretName,
          updatedAt: new Date()
        }
      })
      .returning();

    await this.evictPostgres(name);

    return record;
  }

  async listResources(): Promise<ResourceRecord[]> {
    return db.select().from(resources);
  }

  async getResource(name: string): Promise<ResourceRecord> {
    const [resource] = await db.select().from(resources).where(eq(resources.name, name)).limit(1);

    if (!resource) {
      throw notFound("Resource not found");
    }

    return resource;
  }

  async introspectPostgres(name: string): Promise<ConnectorSchema> {
    const connector = await this.getPostgresConnector(name);
    return connector.introspect();
  }

  async executePostgresRead(name: string, input: ReadQueryInput): Promise<ReadQueryResult> {
    const connector = await this.getPostgresConnector(name);
    return connector.executeRead(input);
  }

  async close(): Promise<void> {
    await Promise.all(Array.from(this.postgresConnectors.values(), ({ connector }) => connector.close()));
    this.postgresConnectors.clear();
  }

  private async getPostgresConnector(name: string): Promise<PostgresConnector> {
    const resource = await this.getResource(name);

    if (resource.connectorType !== "postgres") {
      throw badRequest("Resource is not a Postgres connector");
    }

    const cached = this.postgresConnectors.get(name);

    if (cached && cached.dsnSecretName === resource.dsnSecretName) {
      return cached.connector;
    }

    const dsn = await this.vaultService.getSecret(resource.dsnSecretName);
    const connector = new PostgresConnector(dsn, config.POSTGRES_STATEMENT_TIMEOUT_MS);
    this.postgresConnectors.set(name, { connector, dsnSecretName: resource.dsnSecretName });

    return connector;
  }

  private async evictPostgres(name: string): Promise<void> {
    const cached = this.postgresConnectors.get(name);

    if (!cached) {
      return;
    }

    this.postgresConnectors.delete(name);
    await cached.connector.close();
  }
}
