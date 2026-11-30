import "server-only";
import { env } from "../env";
import { FileStore } from "./file-store";
import { SupabaseStore } from "./supabase-store";
import type { Store } from "./types";

let store: Store | null = null;

/** Supabase when configured, otherwise a local JSON store under DATA_DIR. */
export function getStore(): Store {
  if (!store) {
    store = env.supabaseUrl && env.supabaseServiceKey ? new SupabaseStore(env.supabaseUrl, env.supabaseServiceKey) : new FileStore(env.dataDir);
  }
  return store;
}

export type { Store } from "./types";
