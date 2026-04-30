import { z } from "zod";

export const gatewayActionSchema = z.enum(["query", "schema"]);

export const tablePolicySchema = z
  .object({
    columns: z.array(z.string().min(1)).optional(),
    max_rows: z.number().int().min(1).max(100000).optional()
  })
  .strict();

export const resourcePolicySchema = z
  .object({
    actions: z.array(gatewayActionSchema).min(1),
    columns: z.array(z.string().min(1)).optional(),
    max_rows: z.number().int().min(1).max(100000).optional(),
    rate_limit_per_minute: z.number().int().min(1).max(100000).optional(),
    tables: z.record(tablePolicySchema).optional()
  })
  .strict();

export const tokenPolicySchema = z
  .object({
    resources: z.record(resourcePolicySchema),
    rate_limit_per_minute: z.number().int().min(1).max(100000).optional()
  })
  .strict()
  .refine((policy) => Object.keys(policy.resources).length > 0, {
    message: "At least one resource policy is required",
    path: ["resources"]
  });

export type GatewayAction = z.infer<typeof gatewayActionSchema>;
export type TablePolicy = z.infer<typeof tablePolicySchema>;
export type ResourcePolicy = z.infer<typeof resourcePolicySchema>;
export type TokenPolicy = z.infer<typeof tokenPolicySchema>;
