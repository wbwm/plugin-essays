import type { PluginMigration } from "@openrin/plugin-kernel/server";

export const ESSAYS_OWNED_TABLES = [
  "essay_groups",
  "essay_albums",
  "essays",
  "essay_likes",
] as const;

export const ESSAYS_SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS essay_groups (
  id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
  name TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
  updated_at TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL
);
CREATE TABLE IF NOT EXISTS essay_albums (
  id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
  name TEXT NOT NULL,
  cover TEXT NOT NULL DEFAULT '',
  brief TEXT NOT NULL DEFAULT '',
  created_at TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
  updated_at TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL
);
CREATE TABLE IF NOT EXISTS essays (
  id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
  content TEXT NOT NULL,
  author TEXT NOT NULL DEFAULT '',
  works_name TEXT NOT NULL DEFAULT '',
  group_id INTEGER REFERENCES essay_groups(id) ON DELETE SET NULL,
  album_id INTEGER REFERENCES essay_albums(id) ON DELETE SET NULL,
  labels_json TEXT NOT NULL DEFAULT '[]',
  like_times INTEGER NOT NULL DEFAULT 0,
  created_at TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
  updated_at TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL
);
CREATE TABLE IF NOT EXISTS essay_likes (
  id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
  essay_id INTEGER NOT NULL REFERENCES essays(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL,
  created_at TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
  UNIQUE (essay_id, user_id)
);
CREATE INDEX IF NOT EXISTS essay_groups_sort_idx ON essay_groups (sort_order, id);
CREATE INDEX IF NOT EXISTS essays_created_idx ON essays (created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS essays_group_idx ON essays (group_id);
CREATE INDEX IF NOT EXISTS essays_album_idx ON essays (album_id);
CREATE INDEX IF NOT EXISTS essay_likes_essay_idx ON essay_likes (essay_id);
CREATE INDEX IF NOT EXISTS essay_likes_user_idx ON essay_likes (user_id, essay_id);
`;

export const ESSAYS_MIGRATIONS: readonly PluginMigration[] = [
  {
    name: "0001_init_essays.sql",
    ownedTables: ESSAYS_OWNED_TABLES,
    sql: ESSAYS_SCHEMA_SQL,
  },
];

export default ESSAYS_MIGRATIONS;
