import { ESSAYS_SCHEMA_SQL } from "../migrations.ts";
import type {
  EssayAlbumDTO,
  EssayAuthorStatDTO,
  EssayDTO,
  EssayFilters,
  EssayGroupDTO,
  EssayLabelStatDTO,
} from "./types.ts";
import { sanitizeUrl } from "./types.ts";

let schemaReady = false;

/** Ensure plugin tables exist even if bundled migrations have not been applied yet. */
export async function ensureEssaysTables(db: D1Database): Promise<void> {
  if (schemaReady) return;
  const existing = await db
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'essays'")
    .first();
  if (existing) {
    schemaReady = true;
    return;
  }
  const statements = ESSAYS_SCHEMA_SQL.split(";")
    .map((s) => s.trim())
    .filter(Boolean);
  for (const statement of statements) {
    await db.prepare(statement).run();
  }
  schemaReady = true;
}

interface EssayRow {
  id: number;
  content: string;
  author: string | null;
  works_name: string | null;
  group_id: number | null;
  group_name: string | null;
  album_id: number | null;
  album_name: string | null;
  labels_json: string | null;
  like_times: number | null;
  created_at: string;
}

interface GroupRow {
  id: number;
  name: string;
  sort_order: number | null;
  count: number | null;
}

interface AlbumRow {
  id: number;
  name: string;
  cover: string | null;
  brief: string | null;
  created_at: string;
  count: number | null;
}

const ESSAY_SELECT = `SELECT e.id, e.content, e.author, e.works_name, e.group_id, g.name AS group_name,
  e.album_id, a.name AS album_name, e.labels_json, e.like_times, e.created_at
  FROM essays e
  LEFT JOIN essay_groups g ON g.id = e.group_id
  LEFT JOIN essay_albums a ON a.id = e.album_id`;

export function parseLabelsJson(raw: unknown): string[] {
  if (Array.isArray(raw)) return raw.map((x) => String(x)).filter(Boolean);
  try {
    const parsed = JSON.parse(String(raw ?? "[]"));
    return Array.isArray(parsed) ? parsed.map((x) => String(x)).filter(Boolean) : [];
  } catch {
    return [];
  }
}

export function buildEssayFilterSql(filters: Partial<EssayFilters>): {
  where: string;
  args: unknown[];
} {
  const conds: string[] = [];
  const args: unknown[] = [];
  if (filters.groupId) {
    conds.push("e.group_id = ?");
    args.push(filters.groupId);
  }
  if (filters.albumId) {
    conds.push("e.album_id = ?");
    args.push(filters.albumId);
  }
  if (filters.author) {
    conds.push("e.author = ?");
    args.push(filters.author);
  }
  if (filters.label) {
    conds.push(
      "EXISTS (SELECT 1 FROM json_each(CASE WHEN json_valid(e.labels_json) THEN e.labels_json ELSE '[]' END) je WHERE je.value = ?)",
    );
    args.push(filters.label);
  }
  return { where: conds.length ? ` WHERE ${conds.join(" AND ")}` : "", args };
}

export async function countEssays(db: D1Database, filters: Partial<EssayFilters>): Promise<number> {
  const { where, args } = buildEssayFilterSql(filters);
  const row = await db
    .prepare(`SELECT COUNT(*) AS total FROM essays e${where}`)
    .bind(...args)
    .first<{ total?: number }>();
  return Number(row?.total ?? 0);
}

export async function queryEssayRows(
  db: D1Database,
  filters: Partial<EssayFilters>,
  limit: number,
  offset: number,
): Promise<EssayRow[]> {
  const { where, args } = buildEssayFilterSql(filters);
  const res = await db
    .prepare(`${ESSAY_SELECT}${where} ORDER BY e.created_at DESC, e.id DESC LIMIT ? OFFSET ?`)
    .bind(...args, limit, offset)
    .all<EssayRow>();
  return (res.results ?? []) as EssayRow[];
}

export async function commentCountsByEssay(
  db: D1Database,
  ids: readonly number[],
): Promise<Record<string, number>> {
  if (ids.length === 0) return {};
  try {
    const placeholders = ids.map(() => "?").join(",");
    const res = await db
      .prepare(
        `SELECT target_id, COUNT(*) AS cnt FROM content_comments
         WHERE target_type = 'essay' AND status = 'approved' AND target_id IN (${placeholders})
         GROUP BY target_id`,
      )
      .bind(...ids)
      .all<{ target_id: number; cnt: number }>();
    const out: Record<string, number> = {};
    for (const row of res.results ?? []) out[String(row.target_id)] = Number(row.cnt ?? 0);
    return out;
  } catch {
    return {};
  }
}

export async function likedEssayIds(
  db: D1Database,
  userId: number | null | undefined,
  ids: readonly number[],
): Promise<Set<number>> {
  const out = new Set<number>();
  if (!userId || ids.length === 0) return out;
  try {
    const placeholders = ids.map(() => "?").join(",");
    const res = await db
      .prepare(`SELECT essay_id FROM essay_likes WHERE user_id = ? AND essay_id IN (${placeholders})`)
      .bind(userId, ...ids)
      .all<{ essay_id: number }>();
    for (const row of res.results ?? []) out.add(Number(row.essay_id));
  } catch {
    // essay_likes table may not exist yet on a fresh install
  }
  return out;
}

export async function mapEssayRows(
  db: D1Database,
  rows: readonly EssayRow[],
  userId?: number | null,
): Promise<EssayDTO[]> {
  const ids = rows.map((r) => Number(r.id));
  const [counts, liked] = await Promise.all([
    commentCountsByEssay(db, ids),
    likedEssayIds(db, userId, ids),
  ]);
  return rows.map((row) => mapEssayRow(row, counts, liked));
}

function mapEssayRow(
  row: EssayRow,
  counts: Record<string, number>,
  liked: Set<number>,
): EssayDTO {
  const id = Number(row.id);
  return {
    id,
    content: String(row.content ?? ""),
    author: String(row.author ?? ""),
    worksName: String(row.works_name ?? ""),
    groupId: row.group_id != null ? Number(row.group_id) : null,
    groupName: String(row.group_name ?? ""),
    albumId: row.album_id != null ? Number(row.album_id) : null,
    albumName: String(row.album_name ?? ""),
    labels: parseLabelsJson(row.labels_json),
    likeTimes: Math.max(0, Number(row.like_times ?? 0)),
    liked: liked.has(id),
    commentCount: counts[String(id)] ?? 0,
    createdAt: String(row.created_at ?? ""),
  };
}

export async function getEssayById(
  db: D1Database,
  id: number,
  userId?: number | null,
): Promise<EssayDTO | null> {
  const row = await db
    .prepare(`${ESSAY_SELECT} WHERE e.id = ? LIMIT 1`)
    .bind(id)
    .first<EssayRow>();
  if (!row) return null;
  const [dto] = await mapEssayRows(db, [row], userId);
  return dto ?? null;
}

export async function listGroups(db: D1Database): Promise<EssayGroupDTO[]> {
  const res = await db
    .prepare(
      `SELECT g.id, g.name, g.sort_order, (SELECT COUNT(*) FROM essays e WHERE e.group_id = g.id) AS count
       FROM essay_groups g ORDER BY g.sort_order ASC, g.id ASC`,
    )
    .all<GroupRow>();
  return ((res.results ?? []) as GroupRow[]).map((row) => ({
    id: Number(row.id),
    name: String(row.name ?? ""),
    sortOrder: Number(row.sort_order ?? 0),
    count: Number(row.count ?? 0),
  }));
}

export async function listAlbums(db: D1Database): Promise<EssayAlbumDTO[]> {
  const res = await db
    .prepare(
      `SELECT a.id, a.name, a.cover, a.brief, a.created_at,
              (SELECT COUNT(*) FROM essays e WHERE e.album_id = a.id) AS count
       FROM essay_albums a ORDER BY a.id DESC`,
    )
    .all<AlbumRow>();
  return ((res.results ?? []) as AlbumRow[]).map((row) => ({
    id: Number(row.id),
    name: String(row.name ?? ""),
    cover: sanitizeUrl(row.cover),
    brief: String(row.brief ?? ""),
    createdAt: String(row.created_at ?? ""),
    count: Number(row.count ?? 0),
  }));
}

export async function getAlbumById(db: D1Database, id: number): Promise<EssayAlbumDTO | null> {
  const albums = await listAlbums(db);
  return albums.find((a) => a.id === id) ?? null;
}

export async function listAuthors(db: D1Database, limit = 20): Promise<EssayAuthorStatDTO[]> {
  const res = await db
    .prepare(
      `SELECT author, COUNT(*) AS count FROM essays
       WHERE trim(author) <> '' GROUP BY author ORDER BY count DESC, author ASC LIMIT ?`,
    )
    .bind(limit)
    .all<{ author: string; count: number }>();
  return (res.results ?? []).map((row) => ({
    author: String(row.author ?? ""),
    count: Number(row.count ?? 0),
  }));
}

export async function listLabels(db: D1Database, limit = 20): Promise<EssayLabelStatDTO[]> {
  const res = await db.prepare("SELECT labels_json FROM essays").all<{ labels_json: string | null }>();
  const tally = new Map<string, number>();
  for (const row of res.results ?? []) {
    for (const label of parseLabelsJson(row.labels_json)) {
      tally.set(label, (tally.get(label) ?? 0) + 1);
    }
  }
  return [...tally.entries()]
    .map(([label, count]) => ({ label, count }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, "zh-CN"))
    .slice(0, limit);
}

export async function essayExists(db: D1Database, id: number): Promise<boolean> {
  const row = await db.prepare("SELECT id FROM essays WHERE id = ? LIMIT 1").bind(id).first();
  return Boolean(row);
}

export async function groupExists(db: D1Database, id: number): Promise<boolean> {
  const row = await db.prepare("SELECT id FROM essay_groups WHERE id = ? LIMIT 1").bind(id).first();
  return Boolean(row);
}

export async function albumExists(db: D1Database, id: number): Promise<boolean> {
  const row = await db.prepare("SELECT id FROM essay_albums WHERE id = ? LIMIT 1").bind(id).first();
  return Boolean(row);
}

export interface EssayWriteInput {
  content: string;
  author: string;
  worksName: string;
  groupId: number | null;
  albumId: number | null;
  labelsJson: string;
  likeTimes: number;
  createdAt: string | null;
}

export async function insertEssay(db: D1Database, input: EssayWriteInput): Promise<number> {
  const now = new Date().toISOString();
  const row = await db
    .prepare(
      `INSERT INTO essays (content, author, works_name, group_id, album_id, labels_json, like_times, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`,
    )
    .bind(
      input.content,
      input.author,
      input.worksName,
      input.groupId,
      input.albumId,
      input.labelsJson,
      input.likeTimes,
      input.createdAt ?? now,
      now,
    )
    .first<{ id: number }>();
  return Number(row?.id ?? 0);
}

export async function updateEssay(
  db: D1Database,
  id: number,
  input: EssayWriteInput,
): Promise<boolean> {
  const now = new Date().toISOString();
  const res = await db
    .prepare(
      `UPDATE essays SET content = ?, author = ?, works_name = ?, group_id = ?, album_id = ?,
        labels_json = ?, like_times = ?, created_at = COALESCE(?, created_at), updated_at = ?
       WHERE id = ?`,
    )
    .bind(
      input.content,
      input.author,
      input.worksName,
      input.groupId,
      input.albumId,
      input.labelsJson,
      input.likeTimes,
      input.createdAt,
      now,
      id,
    )
    .run();
  return Boolean(res.meta?.changes);
}

export async function deleteEssay(db: D1Database, id: number): Promise<boolean> {
  await db.prepare("DELETE FROM essay_likes WHERE essay_id = ?").bind(id).run();
  try {
    await db
      .prepare("DELETE FROM content_comments WHERE target_type = 'essay' AND target_id = ?")
      .bind(id)
      .run();
  } catch {
    // comments table may not exist
  }
  const res = await db.prepare("DELETE FROM essays WHERE id = ?").bind(id).run();
  return Boolean(res.meta?.changes);
}

export async function toggleEssayLike(
  db: D1Database,
  essayId: number,
  userId: number,
): Promise<{ liked: boolean; likeTimes: number }> {
  const existing = await db
    .prepare("SELECT id FROM essay_likes WHERE essay_id = ? AND user_id = ? LIMIT 1")
    .bind(essayId, userId)
    .first<{ id: number }>();
  if (existing) {
    await db.batch([
      db.prepare("DELETE FROM essay_likes WHERE id = ?").bind(existing.id),
      db
        .prepare(
          "UPDATE essays SET like_times = CASE WHEN like_times > 0 THEN like_times - 1 ELSE 0 END WHERE id = ?",
        )
        .bind(essayId),
    ]);
  } else {
    await db.batch([
      db
        .prepare(
          "INSERT OR IGNORE INTO essay_likes (essay_id, user_id, created_at) VALUES (?, ?, ?)",
        )
        .bind(essayId, userId, new Date().toISOString()),
      db.prepare("UPDATE essays SET like_times = like_times + 1 WHERE id = ?").bind(essayId),
    ]);
  }
  const row = await db
    .prepare("SELECT like_times FROM essays WHERE id = ? LIMIT 1")
    .bind(essayId)
    .first<{ like_times?: number }>();
  const likedRow = await db
    .prepare("SELECT id FROM essay_likes WHERE essay_id = ? AND user_id = ? LIMIT 1")
    .bind(essayId, userId)
    .first();
  return { liked: Boolean(likedRow), likeTimes: Math.max(0, Number(row?.like_times ?? 0)) };
}

export async function listApprovedEssayComments(
  db: D1Database,
  essayId: number,
): Promise<
  Array<{
    id: number;
    parentId: number | null;
    authorName: string;
    authorAvatar: string | null;
    authorWebsite: string | null;
    isRegisteredUser: boolean;
    content: string;
    status: string;
    createdAt: string;
  }>
> {
  try {
    const res = await db
      .prepare(
        `SELECT c.id, c.parent_id, c.user_id, c.guest_name, c.guest_website, c.content, c.status, c.created_at,
                u.display_name AS user_display_name, u.avatar_url AS user_avatar
           FROM content_comments c LEFT JOIN users u ON c.user_id = u.id
          WHERE c.target_type = 'essay' AND c.target_id = ? AND c.status = 'approved'
          ORDER BY c.created_at ASC, c.id ASC`,
      )
      .bind(essayId)
      .all<Record<string, unknown>>();
    return (res.results ?? []).map((row) => ({
      id: Number(row.id),
      parentId: row.parent_id != null ? Number(row.parent_id) : null,
      authorName: String(row.user_display_name || row.guest_name || "访客"),
      authorAvatar: (row.user_avatar as string | null) ?? null,
      authorWebsite: (row.guest_website as string | null) || null,
      isRegisteredUser: Boolean(row.user_id),
      content: String(row.content ?? ""),
      status: String(row.status ?? "approved"),
      createdAt: String(row.created_at ?? ""),
    }));
  } catch {
    return [];
  }
}

export interface GroupWriteInput {
  name: string;
  sortOrder: number;
}

export async function insertGroup(db: D1Database, input: GroupWriteInput): Promise<number> {
  const now = new Date().toISOString();
  const row = await db
    .prepare("INSERT INTO essay_groups (name, sort_order, created_at, updated_at) VALUES (?, ?, ?, ?) RETURNING id")
    .bind(input.name, input.sortOrder, now, now)
    .first<{ id: number }>();
  return Number(row?.id ?? 0);
}

export async function updateGroup(db: D1Database, id: number, input: GroupWriteInput): Promise<boolean> {
  const res = await db
    .prepare("UPDATE essay_groups SET name = ?, sort_order = ?, updated_at = ? WHERE id = ?")
    .bind(input.name, input.sortOrder, new Date().toISOString(), id)
    .run();
  return Boolean(res.meta?.changes);
}

export async function deleteGroup(db: D1Database, id: number): Promise<boolean> {
  await db.prepare("UPDATE essays SET group_id = NULL WHERE group_id = ?").bind(id).run();
  const res = await db.prepare("DELETE FROM essay_groups WHERE id = ?").bind(id).run();
  return Boolean(res.meta?.changes);
}

export interface AlbumWriteInput {
  name: string;
  cover: string;
  brief: string;
}

export async function insertAlbum(db: D1Database, input: AlbumWriteInput): Promise<number> {
  const now = new Date().toISOString();
  const row = await db
    .prepare("INSERT INTO essay_albums (name, cover, brief, created_at, updated_at) VALUES (?, ?, ?, ?, ?) RETURNING id")
    .bind(input.name, input.cover, input.brief, now, now)
    .first<{ id: number }>();
  return Number(row?.id ?? 0);
}

export async function updateAlbum(db: D1Database, id: number, input: AlbumWriteInput): Promise<boolean> {
  const res = await db
    .prepare("UPDATE essay_albums SET name = ?, cover = ?, brief = ?, updated_at = ? WHERE id = ?")
    .bind(input.name, input.cover, input.brief, new Date().toISOString(), id)
    .run();
  return Boolean(res.meta?.changes);
}

export async function deleteAlbum(db: D1Database, id: number): Promise<boolean> {
  await db.prepare("UPDATE essays SET album_id = NULL WHERE album_id = ?").bind(id).run();
  const res = await db.prepare("DELETE FROM essay_albums WHERE id = ?").bind(id).run();
  return Boolean(res.meta?.changes);
}
