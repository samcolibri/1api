import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";

import { config } from "../config";
import * as schema from "./schema";

export const metadataPool = new Pool({
  connectionString: config.DATABASE_URL,
  max: 10
});

export const db = drizzle(metadataPool, { schema });
