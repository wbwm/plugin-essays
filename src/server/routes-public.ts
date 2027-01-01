import { Router } from "@openrin/contracts/router";
import type { ServerEnv } from "@openrin/server";
import { AppError } from "@openrin/server/errors";
import {
  ensureEssaysTables,
  essayExists,
  getEssayById,
  listAlbums,
  listAuthors,
  listGroups,
  listLabels,
  mapEssayRows,
  queryEssayRows,
  countEssays,
  toggleEssayLike,
} from "./storage.ts";
import { parsePositiveInt, type EssayDTO } from "./types.ts";

const MAX_PAGE_SIZE = 50;
const MAX_IDS = 100;

function parseIdList(raw: string | undefined): number[] {
  if (!raw) return [];
  const out: number[] = [];
  for (const part of raw.split(",")) {
    const id = parsePositiveInt(part.trim());
    if (id && !out.includes(id)) out.push(id);
    if (out.length >= MAX_IDS) break;
  }
  return out;
}

function getUser(c: { get: (key: "user") => { id?: number } | null }): { id: number } | null {
  try {
    const user = c.get("user");
    return user && typeof user.id === "number" ? { id: user.id } : null;
  } catch {
    return null;
  }
}

export function createPublicEssaysRoutes() {
  const app = new Router<ServerEnv>();

  app.get("/groups", async (c) => {
    const db = c.get("rawDb") as unknown as D1Database;
    await ensureEssaysTables(db);
    const rows = await listGroups(db);
    c.header("Cache-Control", "public, max-age=30, s-maxage=120, stale-while-revalidate=600");
    return c.json({ rows });
  });

  app.get("/albums", async (c) => {
    const db = c.get("rawDb") as unknown as D1Database;
    await ensureEssaysTables(db);
    const rows = await listAlbums(db);
    c.header("Cache-Control", "public, max-age=30, s-maxage=120, stale-while-revalidate=600");
    return c.json({ rows, total: rows.length });
  });

  app.get("/authors", async (c) => {
    const db = c.get("rawDb") as unknown as D1Database;
    await ensureEssaysTables(db);
    const limit = Math.min(50, Math.max(1, parsePositiveInt(c.req.query("limit")) ?? 20));
    const rows = await listAuthors(db, limit);
    c.header("Cache-Control", "public, max-age=30, s-maxage=120, stale-while-revalidate=600");
    return c.json({ rows });
  });

  app.get("/labels", async (c) => {
    const db = c.get("rawDb") as unknown as D1Database;
    await ensureEssaysTables(db);
    const limit = Math.min(100, Math.max(1, parsePositiveInt(c.req.query("limit")) ?? 20));
    const rows = await listLabels(db, limit);
    c.header("Cache-Control", "public, max-age=30, s-maxage=120, stale-while-revalidate=600");
    return c.json({ rows });
  });

  app.get("/", async (c) => {
    const db = c.get("rawDb") as unknown as D1Database;
    await ensureEssaysTables(db);

    const idParam = parsePositiveInt(c.req.query("id"));
    if (idParam) {
      const essay = await getEssayById(db, idParam, getUser(c)?.id ?? null);
      if (!essay) throw AppError.raw("NOT_FOUND", 404, "Essay not found");
      c.header("Cache-Control", "no-store");
      return c.json({ essay });
    }

    const likeIds = parseIdList(c.req.query("likes"));
    if (likeIds.length > 0) {
      const userId = getUser(c)?.id ?? null;
      const rows = await queryEssayRowsByIds(db, likeIds, userId);
      c.header("Cache-Control", "no-store");
      return c.json({ rows });
    }

    const pageSize = Math.min(
      MAX_PAGE_SIZE,
      Math.max(1, parsePositiveInt(c.req.query("pageSize") ?? c.req.query("limit")) ?? 20),
    );
    const pageNum = Math.max(1, parsePositiveInt(c.req.query("pageNum") ?? c.req.query("page")) ?? 1);
    const filters = {
      groupId: parsePositiveInt(c.req.query("groupId")),
      albumId: parsePositiveInt(c.req.query("albumId")),
      label: String(c.req.query("label") ?? "").trim().slice(0, 64),
      author: String(c.req.query("author") ?? "").trim().slice(0, 80),
    };
    const [total, rows] = await Promise.all([
      countEssays(db, filters),
      queryEssayRows(db, filters, pageSize, (pageNum - 1) * pageSize),
    ]);
    const mapped = await mapEssayRows(db, rows, getUser(c)?.id ?? null);
    c.header("Cache-Control", "no-store");
    return c.json({ rows: mapped, total, pageNum, pageSize });
  });

  app.post("/like", async (c) => {
    let body: unknown;
    try {
      body = await c.req.json();
    } catch {
      throw AppError.raw("BAD_REQUEST", 400, "Invalid JSON body");
    }
    const essayId = parsePositiveInt((body as { essayId?: unknown } | null)?.essayId);
    if (!essayId) throw AppError.raw("BAD_REQUEST", 400, "Invalid essayId");
    const user = getUser(c);
    if (!user) throw AppError.raw("UNAUTHORIZED", 401, "Authentication required");
    const db = c.get("rawDb") as unknown as D1Database;
    await ensureEssaysTables(db);
    if (!(await essayExists(db, essayId))) {
      throw AppError.raw("NOT_FOUND", 404, "Essay not found");
    }
    const result = await toggleEssayLike(db, essayId, user.id);
    c.header("Cache-Control", "no-store");
    return c.json(result);
  });

  return app;
}

async function queryEssayRowsByIds(
  db: D1Database,
  ids: readonly number[],
  userId: number | null,
): Promise<EssayDTO[]> {
  const placeholders = ids.map(() => "?").join(",");
  const res = await db
    .prepare(
      `SELECT e.id, e.content, e.author, e.works_name, e.group_id, g.name AS group_name,
              e.album_id, a.name AS album_name, e.labels_json, e.like_times, e.created_at
         FROM essays e LEFT JOIN essay_groups g ON g.id = e.group_id
         LEFT JOIN essay_albums a ON a.id = e.album_id
        WHERE e.id IN (${placeholders})`,
    )
    .bind(...ids)
    .all<Record<string, unknown>>();
  const rows = (res.results ?? []) as never[];
  const mapped = await mapEssayRows(db, rows, userId);
  const byId = new Map(mapped.map((e) => [e.id, e]));
  return ids.map((id) => byId.get(id)).filter((x): x is EssayDTO => Boolean(x));
}
