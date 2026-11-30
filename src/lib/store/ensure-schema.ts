import "server-only";
import { Client } from "pg";
import { SCHEMA_SQL } from "./schema";

let done: Promise<void> | null = null;

/**
 * Creates the tables on first use when a direct Postgres URL is available (the Vercel Supabase
 * integration provides one), so no manual SQL step is needed. The schema is idempotent.
 */
export function ensureSchema(postgresUrl: string): Promise<void> {
  if (!postgresUrl) return Promise.resolve();
  if (!done) {
    done = (async () => {
      const url = new URL(postgresUrl);
      url.searchParams.delete("sslmode"); // let the ssl option below decide
      url.searchParams.delete("supa");
      const client = new Client({ connectionString: url.toString(), ssl: { rejectUnauthorized: false } });
      await client.connect();
      try {
        await client.query(SCHEMA_SQL);
        await client.query("notify pgrst, 'reload schema'");
      } finally {
        await client.end();
      }
    })().catch((e) => {
      done = null; // retry on the next request
      throw new Error(`Could not create database tables: ${e instanceof Error ? e.message : String(e)}`);
    });
  }
  return done;
}
