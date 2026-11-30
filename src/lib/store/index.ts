import "server-only";
import { env } from "../env";
import { ensureSchema } from "./ensure-schema";
import { FileStore } from "./file-store";
import { SupabaseStore } from "./supabase-store";
import type { Store } from "./types";

let store: Store | null = null;

/** Supabase when configured, otherwise a local JSON store under DATA_DIR. */
export function getStore(): Store {
  if (!store) {
    if (env.supabaseUrl && env.supabaseServiceKey) {
      const sb = new SupabaseStore(env.supabaseUrl, env.supabaseServiceKey);
      // Every call waits for the (one-time, idempotent) table creation first.
      store = new Proxy(sb, {
        get(target, prop, recv) {
          const v = Reflect.get(target, prop, recv);
          if (typeof v !== "function") return v;
          return async (...args: unknown[]) => {
            await ensureSchema(env.postgresUrl);
            return v.apply(target, args);
          };
        },
      });
    } else {
      store = new FileStore(env.dataDir);
    }
  }
  return store;
}

export type { Store } from "./types";
