export type EssayCommentStatus = "pending" | "approved" | "rejected";

export interface EssayDTO {
  id: number;
  content: string;
  author: string;
  worksName: string;
  groupId: number | null;
  groupName: string;
  albumId: number | null;
  albumName: string;
  labels: string[];
  likeTimes: number;
  liked: boolean;
  commentCount: number;
  createdAt: string;
}

export interface EssayGroupDTO {
  id: number;
  name: string;
  sortOrder: number;
  count: number;
}

export interface EssayAlbumDTO {
  id: number;
  name: string;
  cover: string;
  brief: string;
  createdAt: string;
  count: number;
}

export interface EssayAuthorStatDTO {
  author: string;
  count: number;
}

export interface EssayLabelStatDTO {
  label: string;
  count: number;
}

export interface EssayFilters {
  groupId: number | null;
  albumId: number | null;
  label: string;
  author: string;
}

export interface EssayInput {
  content: string;
  author?: string;
  worksName?: string;
  groupId?: number | null;
  albumId?: number | null;
  labels?: string[];
  likeTimes?: number;
  createdAt?: string;
}

export interface EssayCommentDTO {
  id: number;
  parentId: number | null;
  authorName: string;
  authorAvatar: string | null;
  authorWebsite: string | null;
  isRegisteredUser: boolean;
  content: string;
  status: string;
  createdAt: string;
}

export function sanitizeUrl(raw: unknown): string {
  const t = String(raw ?? "").trim();
  if (!t) return "";
  if (t.startsWith("/") && !t.startsWith("//")) return t;
  if (/^https?:\/\//i.test(t)) return t;
  return "";
}

export function normalizeLabels(raw: unknown): string[] {
  let list: unknown[] = [];
  if (Array.isArray(raw)) list = raw;
  else if (typeof raw === "string") list = raw.split(/[,，]/);
  else if (raw && typeof raw === "object" && Array.isArray((raw as { labels?: unknown[] }).labels)) {
    list = (raw as { labels: unknown[] }).labels;
  }
  const out: string[] = [];
  for (const item of list) {
    const label = String(item ?? "").replace(/^#+/, "").trim().slice(0, 32);
    if (label && !out.includes(label)) out.push(label);
    if (out.length >= 8) break;
  }
  return out;
}

export function normalizeDateTime(raw: unknown): string | null {
  const t = String(raw ?? "").trim();
  if (!t) return null;
  const d = new Date(t);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString();
}

export function parsePositiveInt(raw: unknown): number | null {
  const n = typeof raw === "number" ? raw : Number.parseInt(String(raw ?? ""), 10);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}
