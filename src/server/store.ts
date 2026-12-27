import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { Db, Task, Word } from "./types";

/** Everything the studio keeps lives in one folder: the JSON record, the footage and the finished clips. */
export const WORKSPACE = path.resolve(/*turbopackIgnore: true*/ process.env.CLIPPING_WORKSPACE ?? path.join(/*turbopackIgnore: true*/ process.cwd(), "workspace"));

const DB_FILE = path.join(/*turbopackIgnore: true*/ WORKSPACE, "db.json");
const EMPTY: Db = { campaigns: [], footage: [], clips: [], insights: [], tasks: [] };

export const id = (prefix: string) => `${prefix}_${randomBytes(5).toString("hex")}`;
export const now = () => new Date().toISOString();

// Next loads server code more than once in dev, so the cache hangs off globalThis to stay single.
const cache = globalThis as unknown as { __clipDb?: Db };

export function read(): Db {
  if (cache.__clipDb) return cache.__clipDb;
  mkdirSync(WORKSPACE, { recursive: true });
  const db: Db = existsSync(DB_FILE) ? { ...EMPTY, ...(JSON.parse(readFileSync(DB_FILE, "utf8")) as Partial<Db>) } : structuredClone(EMPTY);
  // A task still marked running was cut off by a restart.
  for (const task of db.tasks) if (task.status === "running") Object.assign(task, { status: "failed", error: "Interrupted by a restart" });
  for (const footage of db.footage) if (footage.status === "transcribing" || footage.status === "finding") Object.assign(footage, { status: "error", error: "Interrupted by a restart" });
  for (const clip of db.clips) if (clip.stage === "rendering") Object.assign(clip, { stage: "found", error: "Interrupted by a restart" });
  cache.__clipDb = db;
  return db;
}

/** Node runs one mutation at a time, so a synchronous change followed by an atomic write needs no lock. */
export function write<T>(change: (db: Db) => T): T {
  const db = read();
  const result = change(db);
  db.tasks = db.tasks.slice(-40);
  const tmp = `${DB_FILE}.tmp`;
  writeFileSync(tmp, JSON.stringify(db, null, 2));
  renameSync(tmp, DB_FILE);
  return result;
}

/** A path inside the workspace, refusing anything that would escape it. */
export function inWorkspace(relative: string): string {
  const full = path.resolve(/*turbopackIgnore: true*/ WORKSPACE, relative);
  if (full !== WORKSPACE && !full.startsWith(WORKSPACE + path.sep)) throw new Error("Path is outside the workspace");
  return full;
}

export function dirFor(campaignId: string, sub: "footage" | "clips"): string {
  const relative = path.join(campaignId, sub);
  mkdirSync(inWorkspace(relative), { recursive: true });
  return relative;
}

const wordsFile = (footageId: string, campaignId: string) => inWorkspace(path.join(dirFor(campaignId, "footage"), `${footageId}.words.json`));

export function saveWords(campaignId: string, footageId: string, words: Word[]) {
  writeFileSync(wordsFile(footageId, campaignId), JSON.stringify(words));
}

export function loadWords(campaignId: string, footageId: string): Word[] {
  const file = wordsFile(footageId, campaignId);
  return existsSync(file) ? (JSON.parse(readFileSync(file, "utf8")) as Word[]) : [];
}

/**
 * Runs slow work (transcribing, rendering) after the request returns. The task row is what the pages poll,
 * and a failure is recorded with its message instead of vanishing.
 */
export function background(label: string, href: string | null, work: (say: (detail: string) => void) => Promise<void>): string {
  const task: Task = { id: id("task"), label, status: "running", detail: "Starting", error: null, href, at: now() };
  write((db) => db.tasks.push(task));
  const patch = (fields: Partial<Task>) =>
    write((db) => {
      const row = db.tasks.find((t) => t.id === task.id);
      if (row) Object.assign(row, fields);
    });
  void work((detail) => patch({ detail }))
    .then(() => patch({ status: "done", detail: "Done" }))
    .catch((error: unknown) => {
      console.error(`[task] ${label}:`, error);
      patch({ status: "failed", error: error instanceof Error ? error.message : String(error) });
    });
  return task.id;
}
