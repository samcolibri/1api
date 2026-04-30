import { and, desc, eq, type SQL } from "drizzle-orm";

import { db } from "../../db/client";
import { auditLogs, type AuditLogRecord } from "../../db/schema";

export type AuditLogInput = {
  tokenId?: string;
  resource: string;
  action: string;
  rowCount: number;
  ip: string;
  metadata?: Record<string, unknown>;
};

export type AuditListFilter = {
  tokenId?: string;
  resource?: string;
  limit?: number;
};

export class AuditService {
  async logAccess(input: AuditLogInput): Promise<AuditLogRecord> {
    const [record] = await db
      .insert(auditLogs)
      .values({
        tokenId: input.tokenId,
        resource: input.resource,
        action: input.action,
        rowCount: input.rowCount,
        ip: input.ip,
        metadata: input.metadata ?? {}
      })
      .returning();

    return record;
  }

  async list(filter: AuditListFilter = {}): Promise<AuditLogRecord[]> {
    const conditions: SQL[] = [];

    if (filter.tokenId) {
      conditions.push(eq(auditLogs.tokenId, filter.tokenId));
    }

    if (filter.resource) {
      conditions.push(eq(auditLogs.resource, filter.resource));
    }

    const where = conditions.length ? and(...conditions) : undefined;
    const limit = Math.min(Math.max(filter.limit ?? 100, 1), 1000);

    if (where) {
      return db.select().from(auditLogs).where(where).orderBy(desc(auditLogs.timestamp)).limit(limit);
    }

    return db.select().from(auditLogs).orderBy(desc(auditLogs.timestamp)).limit(limit);
  }
}
