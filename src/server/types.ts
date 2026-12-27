/** A number the brief did not state stays null, and the UI shows it as "Unknown" rather than a guess. */
export interface Pay {
  ratePer1k: number | null;
  budgetTotal: number | null;
  budgetUsedPct: number | null;
  capPerClip: number | null;
  minViews: number | null;
}

export interface Constraints {
  minSeconds: number | null;
  maxSeconds: number | null;
  musicAllowed: boolean | null;
  platforms: string[];
  requiredCaption: string | null;
  hashtags: string[];
  disclosure: string | null;
  countries: string[];
  submitWithinMinutes: number | null;
  officialFootageOnly: boolean | null;
}

export interface Rule {
  id: string;
  text: string;
  /** `rejection` rules were learned from a rejected clip and are checked like the brief's own. */
  source: "brief" | "rejection" | "manual";
}

export interface Hook {
  id: string;
  text: string;
  why: string;
}

export interface Research {
  at: string;
  query: string;
  patterns: string[];
  topics: string[];
  typicalSeconds: number | null;
  samples: { url: string; desc: string; views: number; seconds: number; author: string }[];
  note: string | null;
}

export interface Campaign {
  id: string;
  name: string;
  creator: string;
  url: string | null;
  brief: string;
  talking: boolean | null;
  pay: Pay;
  constraints: Constraints;
  rules: Rule[];
  hooks: Hook[];
  research: Research | null;
  score: number;
  verdict: string;
  unknowns: string[];
  joined: boolean;
  createdAt: string;
}

export interface Word {
  w: string;
  s: number;
  e: number;
}

export interface Footage {
  id: string;
  campaignId: string;
  name: string;
  file: string;
  official: boolean;
  seconds: number;
  width: number;
  height: number;
  status: "uploaded" | "transcribing" | "transcribed" | "finding" | "error";
  error: string | null;
  createdAt: string;
}

export const STAGES = ["found", "rendering", "review", "ready", "posted", "submitted", "approved", "rejected"] as const;
export type Stage = (typeof STAGES)[number];

export interface Check {
  rule: string;
  pass: boolean | null;
  note: string;
}

export interface PostCopy {
  caption: string;
  hashtags: string[];
  disclosure: string | null;
  whopTitle: string;
}

export interface ClipStyle {
  /** Horizontal centre of the crop in the source frame, 0 to 1. */
  cropX: number;
  captionSize: number;
  /** Vertical position of the captions, 0 (top) to 1 (bottom). */
  captionY: number;
  showHook: boolean;
}

export interface Note {
  from: "you" | "editor";
  text: string;
  at: string;
}

export interface Clip {
  id: string;
  campaignId: string;
  footageId: string;
  n: number;
  start: number;
  end: number;
  hook: string;
  reason: string;
  stage: Stage;
  style: ClipStyle;
  /** Bumped on every render so the browser never shows a cached older cut. */
  version: number;
  file: string | null;
  stills: string[];
  /** True once a hand-edited export from the editor replaced the rendered file. */
  edited: boolean;
  checks: Check[];
  visual: string | null;
  copy: PostCopy | null;
  platform: string | null;
  postedUrl: string | null;
  postedAt: string | null;
  submittedAt: string | null;
  views: number | null;
  rejectReason: string | null;
  error: string | null;
  /** The running conversation with the editor about this clip. */
  notes: Note[];
  createdAt: string;
}

export interface Insight {
  id: string;
  campaignId: string;
  at: string;
  input: string;
  working: string[];
  doMore: string[];
  stop: string[];
  budgetNote: string | null;
}

export interface Task {
  id: string;
  label: string;
  status: "running" | "done" | "failed";
  detail: string;
  error: string | null;
  href: string | null;
  at: string;
}

export interface Db {
  campaigns: Campaign[];
  footage: Footage[];
  clips: Clip[];
  insights: Insight[];
  tasks: Task[];
}
