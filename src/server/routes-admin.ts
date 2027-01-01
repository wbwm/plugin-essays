import { Router } from "@openrin/contracts/router";
import type { ServerEnv } from "@openrin/server";
import { requirePermission } from "@openrin/server/auth";
import { AppError } from "@openrin/server/errors";
import {
  albumExists,
  deleteAlbum,
  deleteEssay,
  deleteGroup,
  ensureEssaysTables,
  getEssayById,
  groupExists,
  insertAlbum,
  insertEssay,
  insertGroup,
  listAlbums,
  listGroups,
  updateAlbum,
  updateEssay,
  updateGroup,
  type AlbumWriteInput,
  type EssayWriteInput,
  type GroupWriteInput,
} from "./storage.ts";
import {
  normalizeDateTime,
  normalizeLabels,
  parsePositiveInt,
} from "./types.ts";

const MAX_CONTENT = 4000;

function asRecord(body: unknown): Record<string, unknown> {
  return body && typeof body === "object" ? (body as Record<string, unknown>) : {};
}

function parseEssayWrite(body: Record<string, unknown>): EssayWriteInput {
  const content = String(body.content ?? "").trim();
  if (content.length < 1 || content.length > MAX_CONTENT) {
    throw AppError.raw("BAD_REQUEST", 400, "Essay content must be 1-4000 characters");
  }
  const author = String(body.author ?? "").trim().slice(0, 120);
  const worksName = String(body.worksName ?? "").trim().slice(0, 160);
  const groupId = parsePositiveInt(body.groupId);
  const albumId = parsePositiveInt(body.albumId);
  const labelList = normalizeLabels(body.labels);
  const likeRaw = Number(body.likeTimes ?? 0);
  const likeTimes = Number.isFinite(likeRaw) ? Math.min(1_000_000, Math.max(0, Math.floor(likeRaw))) : 0;
  const createdAt = normalizeDateTime(body.createdAt);
  return {
    content,
    author,
    worksName,
    groupId,
    albumId,
    labelsJson: JSON.stringify(labelList),
    likeTimes,
    createdAt,
  };
}

function parseGroupWrite(body: Record<string, unknown>): GroupWriteInput {
  const name = String(body.name ?? "").trim().slice(0, 40);
  if (!name) throw AppError.raw("BAD_REQUEST", 400, "Group name is required");
  const sortRaw = Number(body.sortOrder ?? 0);
  const sortOrder = Number.isFinite(sortRaw) ? Math.trunc(sortRaw) : 0;
  return { name, sortOrder };
}

function parseAlbumWrite(body: Record<string, unknown>): AlbumWriteInput {
  const name = String(body.name ?? "").trim().slice(0, 80);
  if (!name) throw AppError.raw("BAD_REQUEST", 400, "Album name is required");
  const cover = String(body.cover ?? "").trim();
  if (cover && !/^(https?:\/\/|\/)/i.test(cover)) {
    throw AppError.raw("BAD_REQUEST", 400, "Album cover must be an http(s) or relative URL");
  }
  const brief = String(body.brief ?? "").trim().slice(0, 1000);
  return { name, cover, brief };
}

async function readJson(c: { req: { json: () => Promise<unknown> } }): Promise<Record<string, unknown>> {
  try {
    return asRecord(await c.req.json());
  } catch {
    throw AppError.raw("BAD_REQUEST", 400, "Invalid JSON body");
  }
}

export function createAdminEssaysRoutes() {
  const app = new Router<ServerEnv>();
  app.use("*", requirePermission("site:manage"));

  // ---------- Groups ----------
  app.get("/groups", async (c) => {
    const db = c.get("rawDb") as unknown as D1Database;
    await ensureEssaysTables(db);
    return c.json({ items: await listGroups(db) });
  });

  app.post("/groups", async (c) => {
    const body = await readJson(c);
    const input = parseGroupWrite(body);
    const db = c.get("rawDb") as unknown as D1Database;
    await ensureEssaysTables(db);
    const id = await insertGroup(db, input);
    return c.json({ ok: true, id }, 201);
  });

  app.put("/groups/:id", async (c) => {
    const id = parsePositiveInt(c.req.param("id"));
    if (!id) throw AppError.raw("BAD_REQUEST", 400, "Invalid group ID");
    const input = parseGroupWrite(await readJson(c));
    const db = c.get("rawDb") as unknown as D1Database;
    await ensureEssaysTables(db);
    if (!(await updateGroup(db, id, input))) throw AppError.raw("NOT_FOUND", 404, "Group not found");
    return c.json({ ok: true, id });
  });

  app.delete("/groups/:id", async (c) => {
    const id = parsePositiveInt(c.req.param("id"));
    if (!id) throw AppError.raw("BAD_REQUEST", 400, "Invalid group ID");
    const db = c.get("rawDb") as unknown as D1Database;
    await ensureEssaysTables(db);
    if (!(await deleteGroup(db, id))) throw AppError.raw("NOT_FOUND", 404, "Group not found");
    return c.json({ ok: true, id });
  });

  // ---------- Albums ----------
  app.get("/albums", async (c) => {
    const db = c.get("rawDb") as unknown as D1Database;
    await ensureEssaysTables(db);
    const items = await listAlbums(db);
    return c.json({ items });
  });

  app.post("/albums", async (c) => {
    const input = parseAlbumWrite(await readJson(c));
    const db = c.get("rawDb") as unknown as D1Database;
    await ensureEssaysTables(db);
    const id = await insertAlbum(db, input);
    return c.json({ ok: true, id }, 201);
  });

  app.put("/albums/:id", async (c) => {
    const id = parsePositiveInt(c.req.param("id"));
    if (!id) throw AppError.raw("BAD_REQUEST", 400, "Invalid album ID");
    const input = parseAlbumWrite(await readJson(c));
    const db = c.get("rawDb") as unknown as D1Database;
    await ensureEssaysTables(db);
    if (!(await updateAlbum(db, id, input))) throw AppError.raw("NOT_FOUND", 404, "Album not found");
    return c.json({ ok: true, id });
  });

  app.delete("/albums/:id", async (c) => {
    const id = parsePositiveInt(c.req.param("id"));
    if (!id) throw AppError.raw("BAD_REQUEST", 400, "Invalid album ID");
    const db = c.get("rawDb") as unknown as D1Database;
    await ensureEssaysTables(db);
    if (!(await deleteAlbum(db, id))) throw AppError.raw("NOT_FOUND", 404, "Album not found");
    return c.json({ ok: true, id });
  });

  // ---------- Essays ----------
  app.get("/", async (c) => {
    const db = c.get("rawDb") as unknown as D1Database;
    await ensureEssaysTables(db);
    const q = c.req.query();
    const keyword = String(q.q ?? "").trim().slice(0, 80);
    const groupId = parsePositiveInt(q.groupId);
    const albumId = parsePositiveInt(q.albumId);
    const limit = Math.min(100, Math.max(1, parsePositiveInt(q.limit) ?? 20));
    const offset = Math.max(0, Number.parseInt(q.offset ?? "0", 10) || 0);

    const conds: string[] = [];
    const args: unknown[] = [];
    if (keyword) {
      conds.push("(e.content LIKE ? OR e.author LIKE ? OR e.works_name LIKE ?)");
      const like = `%${keyword}%`;
      args.push(like, like, like);
    }
    if (groupId) {
      conds.push("e.group_id = ?");
      args.push(groupId);
    }
    if (albumId) {
      conds.push("e.album_id = ?");
      args.push(albumId);
    }
    const where = conds.length ? ` WHERE ${conds.join(" AND ")}` : "";
    const [countRes, listRes] = await db.batch([
      db.prepare(`SELECT COUNT(*) AS total FROM essays e${where}`).bind(...args),
      db
        .prepare(
          `SELECT e.id, e.content, e.author, e.works_name, e.group_id, g.name AS group_name,
                  e.album_id, a.name AS album_name, e.labels_json, e.like_times, e.created_at
             FROM essays e
             LEFT JOIN essay_groups g ON g.id = e.group_id
             LEFT JOIN essay_albums a ON a.id = e.album_id
             ${where} ORDER BY e.created_at DESC, e.id DESC LIMIT ? OFFSET ?`,
        )
        .bind(...args, limit, offset),
    ]);
    const rows = ((listRes?.results ?? []) as Array<Record<string, unknown>>).map((row) => ({
      id: Number(row.id),
      content: String(row.content ?? ""),
      author: String(row.author ?? ""),
      worksName: String(row.works_name ?? ""),
      groupId: row.group_id != null ? Number(row.group_id) : null,
      groupName: String(row.group_name ?? ""),
      albumId: row.album_id != null ? Number(row.album_id) : null,
      albumName: String(row.album_name ?? ""),
      labels: parseLabelsJsonSafe(row.labels_json),
      likeTimes: Number(row.like_times ?? 0),
      createdAt: String(row.created_at ?? ""),
    }));
    const total = Number(
      (countRes?.results?.[0] as { total?: number } | undefined)?.total ?? 0,
    );
    return c.json({ items: rows, total });
  });

  app.post("/", async (c) => {
    const body = await readJson(c);
    const input = parseEssayWrite(body);
    const db = c.get("rawDb") as unknown as D1Database;
    await ensureEssaysTables(db);
    if (input.groupId && !(await groupExists(db, input.groupId))) {
      throw AppError.raw("BAD_REQUEST", 400, "Group not found");
    }
    if (input.albumId && !(await albumExists(db, input.albumId))) {
      throw AppError.raw("BAD_REQUEST", 400, "Album not found");
    }
    const id = await insertEssay(db, input);
    return c.json({ ok: true, essay: await getEssayById(db, id) }, 201);
  });

  app.put("/:id", async (c) => {
    const id = parsePositiveInt(c.req.param("id"));
    if (!id) throw AppError.raw("BAD_REQUEST", 400, "Invalid essay ID");
    const body = await readJson(c);
    const input = parseEssayWrite(body);
    const db = c.get("rawDb") as unknown as D1Database;
    await ensureEssaysTables(db);
    if (input.groupId && !(await groupExists(db, input.groupId))) {
      throw AppError.raw("BAD_REQUEST", 400, "Group not found");
    }
    if (input.albumId && !(await albumExists(db, input.albumId))) {
      throw AppError.raw("BAD_REQUEST", 400, "Album not found");
    }
    if (!(await updateEssay(db, id, input))) throw AppError.raw("NOT_FOUND", 404, "Essay not found");
    return c.json({ ok: true, essay: await getEssayById(db, id) });
  });

  app.delete("/:id", async (c) => {
    const id = parsePositiveInt(c.req.param("id"));
    if (!id) throw AppError.raw("BAD_REQUEST", 400, "Invalid essay ID");
    const db = c.get("rawDb") as unknown as D1Database;
    await ensureEssaysTables(db);
    if (!(await deleteEssay(db, id))) throw AppError.raw("NOT_FOUND", 404, "Essay not found");
    return c.json({ ok: true, id });
  });

  return app;
}

function parseLabelsJsonSafe(raw: unknown): string[] {
  try {
    const parsed = JSON.parse(String(raw ?? "[]"));
    return Array.isArray(parsed) ? parsed.map((x) => String(x)).filter(Boolean) : [];
  } catch {
    return [];
  }
}
