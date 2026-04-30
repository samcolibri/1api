import { config } from "../../config";
import { forbidden } from "../../errors";
import type { GatewayAction, ResourcePolicy, TokenPolicy } from "./policy.schema";
import { tokenPolicySchema } from "./policy.schema";

export type ExecutionPolicy = {
  maxRows: number;
  allowedColumns?: string[];
};

export class PolicyEngine {
  parse(policy: unknown): TokenPolicy {
    return tokenPolicySchema.parse(policy);
  }

  getResourcePolicy(policy: TokenPolicy, resource: string): ResourcePolicy {
    const resourcePolicy = policy.resources[resource];

    if (!resourcePolicy) {
      throw forbidden("Token is not allowed to access this resource", { resource });
    }

    return resourcePolicy;
  }

  assertAllowed(policy: TokenPolicy, resource: string, action: GatewayAction, table?: string): ResourcePolicy {
    const resourcePolicy = this.getResourcePolicy(policy, resource);

    if (!resourcePolicy.actions.includes(action)) {
      throw forbidden("Token is not allowed to perform this action", { resource, action });
    }

    if (table && resourcePolicy.tables && !resourcePolicy.tables[table]) {
      throw forbidden("Token is not allowed to access this table", { resource, table });
    }

    return resourcePolicy;
  }

  getExecutionPolicy(policy: TokenPolicy, resource: string, table?: string): ExecutionPolicy {
    const resourcePolicy = this.getResourcePolicy(policy, resource);
    const tablePolicy = table ? resourcePolicy.tables?.[table] : undefined;

    return {
      maxRows: tablePolicy?.max_rows ?? resourcePolicy.max_rows ?? config.DEFAULT_MAX_ROWS,
      allowedColumns: tablePolicy?.columns ?? resourcePolicy.columns
    };
  }

  getRateLimit(policy: TokenPolicy, resource?: string): number {
    if (resource && policy.resources[resource]?.rate_limit_per_minute) {
      return policy.resources[resource].rate_limit_per_minute;
    }

    return policy.rate_limit_per_minute ?? config.DEFAULT_RATE_LIMIT_PER_MINUTE;
  }
}
