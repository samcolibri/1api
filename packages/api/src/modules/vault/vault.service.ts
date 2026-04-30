import { createCipheriv, createDecipheriv, pbkdf2Sync, randomBytes } from "crypto";

import { eq } from "drizzle-orm";

import { config } from "../../config";
import { db } from "../../db/client";
import { vaultSecrets, type VaultSecretRecord } from "../../db/schema";
import { notFound } from "../../errors";
import type { EncryptedValue } from "./vault.schema";

export class VaultService {
  private readonly key: Buffer;

  constructor() {
    this.key = pbkdf2Sync(
      config.VAULT_MASTER_SECRET,
      config.VAULT_MASTER_SALT,
      config.VAULT_PBKDF2_ITERATIONS,
      32,
      "sha256"
    );
  }

  encrypt(plaintext: string): EncryptedValue {
    const iv = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", this.key, iv);
    const ciphertext = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
    const authTag = cipher.getAuthTag();

    return {
      ciphertext: ciphertext.toString("base64"),
      iv: iv.toString("base64"),
      authTag: authTag.toString("base64")
    };
  }

  decrypt(value: EncryptedValue): string {
    const decipher = createDecipheriv("aes-256-gcm", this.key, Buffer.from(value.iv, "base64"));
    decipher.setAuthTag(Buffer.from(value.authTag, "base64"));

    return Buffer.concat([
      decipher.update(Buffer.from(value.ciphertext, "base64")),
      decipher.final()
    ]).toString("utf8");
  }

  async createSecret(name: string, plaintext: string): Promise<Pick<VaultSecretRecord, "id" | "name" | "updatedAt">> {
    const encrypted = this.encrypt(plaintext);
    const now = new Date();
    const [record] = await db
      .insert(vaultSecrets)
      .values({
        name,
        ciphertext: encrypted.ciphertext,
        iv: encrypted.iv,
        authTag: encrypted.authTag,
        updatedAt: now
      })
      .onConflictDoUpdate({
        target: vaultSecrets.name,
        set: {
          ciphertext: encrypted.ciphertext,
          iv: encrypted.iv,
          authTag: encrypted.authTag,
          updatedAt: now
        }
      })
      .returning({
        id: vaultSecrets.id,
        name: vaultSecrets.name,
        updatedAt: vaultSecrets.updatedAt
      });

    return record;
  }

  async getSecret(name: string): Promise<string> {
    const [record] = await db.select().from(vaultSecrets).where(eq(vaultSecrets.name, name)).limit(1);

    if (!record) {
      throw notFound("Secret not found");
    }

    return this.decrypt({
      ciphertext: record.ciphertext,
      iv: record.iv,
      authTag: record.authTag
    });
  }

  async listSecrets(): Promise<Array<Pick<VaultSecretRecord, "id" | "name" | "createdAt" | "updatedAt">>> {
    return db
      .select({ id: vaultSecrets.id, name: vaultSecrets.name, createdAt: vaultSecrets.createdAt, updatedAt: vaultSecrets.updatedAt })
      .from(vaultSecrets)
      .orderBy(vaultSecrets.name);
  }

  async deleteSecret(name: string): Promise<void> {
    await db.delete(vaultSecrets).where(eq(vaultSecrets.name, name));
  }
}
