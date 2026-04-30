import { z } from "zod";

export const encryptedValueSchema = z.object({
  ciphertext: z.string().min(1),
  iv: z.string().min(1),
  authTag: z.string().min(1)
});

export const createSecretRequestSchema = z
  .object({
    name: z.string().min(1).max(240),
    value: z.string().min(1)
  })
  .strict();

export const secretNameParamsSchema = z.object({
  name: z.string().min(1).max(240)
});

export type EncryptedValue = z.infer<typeof encryptedValueSchema>;
