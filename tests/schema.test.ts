import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { SCHEMA_SQL } from "@/lib/store/schema";

describe("auto-applied schema", () => {
  it("matches the migration file", () => {
    expect(SCHEMA_SQL).toBe(readFileSync("supabase/migrations/0001_init.sql", "utf8"));
  });
  it("is idempotent", () => {
    for (const m of SCHEMA_SQL.matchAll(/create (table|index) (\w+)/gi)) expect(m[2].toLowerCase()).toBe("if");
  });
});
