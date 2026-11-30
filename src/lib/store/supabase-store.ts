import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Assignment, ChatMessage, Profile, StoredAnalysis } from "../types";
import type { CachedMatch, ParseJob, Store } from "./types";

/** Supabase (Postgres) store. Uses the service-role key and is only ever called server-side. */
export class SupabaseStore implements Store {
  kind = "supabase" as const;
  private sb: SupabaseClient;
  constructor(url: string, serviceKey: string) {
    this.sb = createClient(url, serviceKey, { auth: { persistSession: false } });
  }

  private check<T>(r: { data: T; error: { message: string } | null }): T {
    if (r.error) throw new Error(`Supabase: ${r.error.message}`);
    return r.data;
  }

  async getProfile(id: string): Promise<Profile | null> {
    const row = this.check(await this.sb.from("profiles").select("*").eq("id", id).maybeSingle());
    if (!row) return null;
    return {
      id: row.id,
      accountId: row.account_id,
      steamVerified: row.steam_verified,
      personaName: row.persona_name,
      avatarUrl: row.avatar_url,
      rankTier: row.rank_tier,
      createdAt: row.created_at,
      coachMemory: row.coach_memory,
    };
  }
  async upsertProfile(p: Profile) {
    this.check(
      await this.sb.from("profiles").upsert({
        id: p.id,
        account_id: p.accountId,
        steam_verified: p.steamVerified,
        persona_name: p.personaName,
        avatar_url: p.avatarUrl,
        rank_tier: p.rankTier,
        coach_memory: p.coachMemory,
        created_at: p.createdAt,
      }),
    );
  }

  async getCachedMatch(matchId: number): Promise<CachedMatch | null> {
    const row = this.check(await this.sb.from("match_cache").select("*").eq("match_id", matchId).maybeSingle());
    return row ? { matchId: row.match_id, data: row.data, parsed: row.parsed, fetchedAt: row.fetched_at } : null;
  }
  async putCachedMatch(m: CachedMatch) {
    this.check(await this.sb.from("match_cache").upsert({ match_id: m.matchId, data: m.data, parsed: m.parsed, fetched_at: m.fetchedAt }));
  }

  async getParseJob(matchId: number): Promise<ParseJob | null> {
    const row = this.check(await this.sb.from("parse_jobs").select("*").eq("match_id", matchId).maybeSingle());
    return row ? { matchId: row.match_id, jobId: row.job_id, status: row.status, error: row.error ?? undefined, requestedAt: row.requested_at } : null;
  }
  async putParseJob(j: ParseJob) {
    this.check(await this.sb.from("parse_jobs").upsert({ match_id: j.matchId, job_id: j.jobId, status: j.status, error: j.error ?? null, requested_at: j.requestedAt }));
  }

  private toStored(row: Record<string, unknown>): StoredAnalysis {
    return {
      id: row.id as string,
      ownerId: row.owner_id as string,
      matchId: Number(row.match_id),
      accountId: row.account_id == null ? null : Number(row.account_id),
      playerSlot: row.player_slot as number,
      heroId: row.hero_id as number,
      win: row.win as boolean,
      score: Number(row.score),
      position: (row.position as StoredAnalysis["position"]) ?? null,
      createdAt: row.created_at as string,
      analysis: row.analysis as StoredAnalysis["analysis"],
      report: row.report as StoredAnalysis["report"],
    };
  }
  async saveAnalysis(a: StoredAnalysis) {
    this.check(
      await this.sb.from("analyses").upsert(
        {
          id: a.id,
          owner_id: a.ownerId,
          match_id: a.matchId,
          account_id: a.accountId,
          player_slot: a.playerSlot,
          hero_id: a.heroId,
          win: a.win,
          score: a.score,
          position: a.position,
          match_start: new Date(a.analysis.overview.startTime * 1000).toISOString(),
          analysis: a.analysis,
          report: a.report,
          created_at: a.createdAt,
        },
        { onConflict: "owner_id,match_id,player_slot" },
      ),
    );
  }
  async getAnalysis(id: string) {
    const row = this.check(await this.sb.from("analyses").select("*").eq("id", id).maybeSingle());
    return row ? this.toStored(row) : null;
  }
  async findAnalysis(ownerId: string, matchId: number, playerSlot: number) {
    const row = this.check(
      await this.sb.from("analyses").select("*").eq("owner_id", ownerId).eq("match_id", matchId).eq("player_slot", playerSlot).maybeSingle(),
    );
    return row ? this.toStored(row) : null;
  }
  async listAnalyses(ownerId: string, limit = 100) {
    const rows = this.check(await this.sb.from("analyses").select("*").eq("owner_id", ownerId).order("match_start", { ascending: false }).limit(limit));
    return (rows ?? []).map((r) => this.toStored(r));
  }

  async listAssignments(ownerId: string) {
    const rows = this.check(await this.sb.from("assignments").select("data").eq("owner_id", ownerId).order("created_at", { ascending: false }));
    return (rows ?? []).map((r) => r.data as Assignment);
  }
  async saveAssignment(ownerId: string, a: Assignment) {
    this.check(await this.sb.from("assignments").upsert({ id: a.id, owner_id: ownerId, data: a, status: a.status, created_at: a.createdAt }));
  }

  async listChat(ownerId: string, limit = 50) {
    const rows = this.check(await this.sb.from("chat_messages").select("*").eq("owner_id", ownerId).order("created_at", { ascending: false }).limit(limit));
    return (rows ?? [])
      .map((r) => ({ id: r.id, ownerId: r.owner_id, role: r.role, content: r.content, createdAt: r.created_at, matchId: r.match_id == null ? null : Number(r.match_id) }) as ChatMessage)
      .reverse();
  }
  async addChat(m: ChatMessage) {
    this.check(await this.sb.from("chat_messages").insert({ id: m.id, owner_id: m.ownerId, role: m.role, content: m.content, match_id: m.matchId, created_at: m.createdAt }));
  }
}
