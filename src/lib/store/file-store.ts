import "server-only";
import { promises as fs } from "fs";
import path from "path";
import type { Assignment, ChatMessage, Profile, StoredAnalysis } from "../types";
import type { CachedMatch, ParseJob, Store } from "./types";

/**
 * Zero-config local store: JSON files under DATA_DIR. Good for local development and
 * single-user self-hosting. Use the Supabase store for multi-user deployments.
 */
interface DB {
  profiles: Record<string, Profile>;
  analyses: Record<string, StoredAnalysis>;
  assignments: Record<string, Assignment & { ownerId: string }>;
  chat: ChatMessage[];
  parseJobs: Record<string, ParseJob>;
}

export class FileStore implements Store {
  kind = "file" as const;
  private db: DB | null = null;
  private writing: Promise<void> = Promise.resolve();
  constructor(private readonly dir: string) {}

  private get dbFile() {
    return path.join(this.dir, "db.json");
  }
  private matchFile(id: number) {
    return path.join(this.dir, "matches", `${id}.json`);
  }

  private async load(): Promise<DB> {
    if (this.db) return this.db;
    try {
      this.db = JSON.parse(await fs.readFile(this.dbFile, "utf8")) as DB;
    } catch {
      this.db = { profiles: {}, analyses: {}, assignments: {}, chat: [], parseJobs: {} };
    }
    return this.db;
  }

  private persist() {
    this.writing = this.writing.then(async () => {
      await fs.mkdir(this.dir, { recursive: true });
      const tmp = `${this.dbFile}.tmp`;
      await fs.writeFile(tmp, JSON.stringify(this.db));
      await fs.rename(tmp, this.dbFile);
    });
    return this.writing;
  }

  async getProfile(id: string) {
    return (await this.load()).profiles[id] ?? null;
  }
  async upsertProfile(p: Profile) {
    (await this.load()).profiles[p.id] = p;
    await this.persist();
  }

  async getCachedMatch(matchId: number): Promise<CachedMatch | null> {
    try {
      return JSON.parse(await fs.readFile(this.matchFile(matchId), "utf8")) as CachedMatch;
    } catch {
      return null;
    }
  }
  async putCachedMatch(m: CachedMatch) {
    await fs.mkdir(path.dirname(this.matchFile(m.matchId)), { recursive: true });
    await fs.writeFile(this.matchFile(m.matchId), JSON.stringify(m));
  }

  async getParseJob(matchId: number) {
    return (await this.load()).parseJobs[matchId] ?? null;
  }
  async putParseJob(j: ParseJob) {
    (await this.load()).parseJobs[j.matchId] = j;
    await this.persist();
  }

  async saveAnalysis(a: StoredAnalysis) {
    (await this.load()).analyses[a.id] = a;
    await this.persist();
  }
  async getAnalysis(id: string) {
    return (await this.load()).analyses[id] ?? null;
  }
  async findAnalysis(ownerId: string, matchId: number, playerSlot: number) {
    return Object.values((await this.load()).analyses).find((a) => a.ownerId === ownerId && a.matchId === matchId && a.playerSlot === playerSlot) ?? null;
  }
  async listAnalyses(ownerId: string, limit = 100) {
    return Object.values((await this.load()).analyses)
      .filter((a) => a.ownerId === ownerId)
      .sort((a, b) => b.analysis.overview.startTime - a.analysis.overview.startTime)
      .slice(0, limit);
  }

  async listAssignments(ownerId: string) {
    return Object.values((await this.load()).assignments)
      .filter((a) => a.ownerId === ownerId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }
  async saveAssignment(ownerId: string, a: Assignment) {
    (await this.load()).assignments[a.id] = { ...a, ownerId };
    await this.persist();
  }

  async listChat(ownerId: string, limit = 50) {
    return (await this.load()).chat.filter((c) => c.ownerId === ownerId).slice(-limit);
  }
  async addChat(m: ChatMessage) {
    (await this.load()).chat.push(m);
    await this.persist();
  }
}
