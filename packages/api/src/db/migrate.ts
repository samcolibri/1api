import { migrate } from "drizzle-orm/node-postgres/migrator";

import { db, metadataPool } from "./client";

async function main() {
  await migrate(db, {
    migrationsFolder: process.env.DRIZZLE_MIGRATIONS_FOLDER ?? "drizzle"
  });

  await metadataPool.end();
}

main().catch(async (error) => {
  console.error(error);
  await metadataPool.end();
  process.exit(1);
});
