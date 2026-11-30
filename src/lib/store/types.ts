import type { ODMatch } from "../data/opendota";
import type { Assignment, ChatMessage, Profile, StoredAnalysis } from "../types";

export interface CachedMatch {
  matchId: number;
  data: ODMatch;
  parsed: boolean;
  fetchedAt: string;
}

export interface ParseJob {
  matchId: number;
  jobId: number | null;
  requestedAt: string;
  status: "pending" | "done" | "failed";
  error?: string;
}

/** Persistence interface implemented by the local JSON store and the Supabase store. */
export interface Store {
  kind: "file" | "supabase";
  getProfile(id: string): Promise<Profile | null>;
  upsertProfile(p: Profile): Promise<void>;

  getCachedMatch(matchId: number): Promise<CachedMatch | null>;
  putCachedMatch(m: CachedMatch): Promise<void>;

  getParseJob(matchId: number): Promise<ParseJob | null>;
  putParseJob(j: ParseJob): Promise<void>;

  saveAnalysis(a: StoredAnalysis): Promise<void>;
  getAnalysis(id: string): Promise<StoredAnalysis | null>;
  findAnalysis(ownerId: string, matchId: number, playerSlot: number): Promise<StoredAnalysis | null>;
  listAnalyses(ownerId: string, limit?: number): Promise<StoredAnalysis[]>;

  listAssignments(ownerId: string): Promise<Assignment[]>;
  saveAssignment(ownerId: string, a: Assignment): Promise<void>;

  listChat(ownerId: string, limit?: number): Promise<ChatMessage[]>;
  addChat(m: ChatMessage): Promise<void>;
}
