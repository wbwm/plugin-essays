/** @jsxImportSource @openrin/jsx */
import { defineSsrPlugin } from "@openrin/plugin-kernel/ssr";
import type { RinTheme, ThemeSiteViewModel } from "@openrin/theme-sdk";
import {
  countEssays,
  ensureEssaysTables,
  getAlbumById,
  getEssayById,
  listAlbums,
  listApprovedEssayComments,
  listAuthors,
  listGroups,
  listLabels,
  mapEssayRows,
  queryEssayRows,
} from "./server/storage.ts";
import { parsePositiveInt } from "./server/types.ts";

const NAV_LABEL: Record<string, string> = {
  "zh-CN": "阅读随笔",
  "zh-TW": "閱讀隨筆",
  ja: "読書随筆",
  en: "Reading Essays",
};

const PAGE_SIZE = 20;

function normalizePath(path: string): string {
  return path.replace(/\/index\.html$/i, "").replace(/\/+$/, "") || "/";
}

type ThemePages = Record<string, (props: unknown) => unknown>;

function getThemePage(theme: unknown, name: string): ((props: unknown) => unknown) | null {
  const t = theme as { pages?: ThemePages } | null;
  const fn = t?.pages?.[name];
  return typeof fn === "function" ? fn : null;
}

export const essaysSsrPlugin = defineSsrPlugin({
  id: "essays",
  inject: { required: ["ssr"] },
  apply(ctx) {
    const ssr = ctx.require("ssr");

    ctx.onDispose(
      ssr.addNavItem(
        (site) => {
          const s = site as unknown as ThemeSiteViewModel;
          const loc = s.locale || "zh-CN";
          return { label: NAV_LABEL[loc] || NAV_LABEL["zh-CN"]!, path: "/essays" };
        },
        { order: 35 },
      ),
    );

    // ---------- List page: /essays ----------
    ctx.onDispose(
      ssr.addPage({
        id: "essays",
        match: (path) => {
          const norm = normalizePath(path);
          return norm === "/essays" ? {} : null;
        },
        mirrorPaths: ({ locales, defaultLocale }) => [
          "/essays",
          ...locales.filter((l) => l !== defaultLocale).map((l) => `/${l}/essays`),
        ],
        async load(ctx) {
          const site = ctx.preloadedSite as unknown as Record<string, unknown>;
          const i18n = (site?.i18n ?? {}) as { defaultLocale?: string };
          const defaultLocale = i18n.defaultLocale || "zh-CN";
          const curLocale = ctx.locale || defaultLocale;
          const prefix = curLocale === defaultLocale ? "" : `/${curLocale}`;
          const sp = ctx.url?.searchParams;
          const groupId = parsePositiveInt(sp?.get("groupId"));
          const albumId = parsePositiveInt(sp?.get("albumId"));
          const label = String(sp?.get("label") ?? "").trim().slice(0, 64);
          const author = String(sp?.get("author") ?? "").trim().slice(0, 80);

          let data: Record<string, unknown> = {
            prefix,
            groups: [],
            albums: [],
            totalAlbums: 0,
            popularAuthors: [],
            popularLabels: [],
            essays: [],
            total: 0,
            page: 1,
            pageSize: PAGE_SIZE,
            filters: { groupId, albumId, label, author, albumName: "" },
          };
          try {
            const db = ctx.db as unknown as D1Database;
            await ensureEssaysTables(db);
            const filters = { groupId, albumId, label, author };
            const [groups, albums, authors, labels, total, rows] = await Promise.all([
              listGroups(db),
              listAlbums(db),
              listAuthors(db, 20),
              listLabels(db, 20),
              countEssays(db, filters),
              queryEssayRows(db, filters, PAGE_SIZE, 0),
            ]);
            const essays = await mapEssayRows(db, rows, null);
            const albumName = albumId ? albums.find((a) => a.id === albumId)?.name ?? "" : "";
            data = {
              prefix,
              groups,
              albums,
              totalAlbums: albums.length,
              popularAuthors: authors.slice(0, 5),
              popularLabels: labels,
              essays,
              total,
              page: 1,
              pageSize: PAGE_SIZE,
              filters: { groupId, albumId, label, author, albumName },
            };
          } catch {
            // Tables not ready yet: render an empty essays page.
          }
          return { data, site: ctx.preloadedSite };
        },
        render({ data, theme, site: rawSite, render, slots }) {
          const site = rawSite as unknown as ThemeSiteViewModel;
          const EssayPage = getThemePage(theme, "Essays");
          if (EssayPage) {
            return EssayPage({
              model: { site, ...(data as Record<string, unknown>) },
              slots: { ...(slots as object) },
              render,
            });
          }
          return fallbackLayout(theme, site, render, slots, "Essays");
        },
      }),
    );

    // ---------- Album page: /essays/album/:id ----------
    ctx.onDispose(
      ssr.addPage({
        id: "essay-album",
        match: (path) => {
          const norm = normalizePath(path);
          const m = /^\/essays\/album\/(\d+)$/.exec(norm);
          return m ? { albumId: m[1]! } : null;
        },
        mirrorPaths: () => [],
        async load(ctx, params) {
          const site = ctx.preloadedSite as unknown as Record<string, unknown>;
          const i18n = (site?.i18n ?? {}) as { defaultLocale?: string };
          const defaultLocale = i18n.defaultLocale || "zh-CN";
          const curLocale = ctx.locale || defaultLocale;
          const prefix = curLocale === defaultLocale ? "" : `/${curLocale}`;
          const albumId = parsePositiveInt(params.albumId);
          let data: Record<string, unknown> = {
            prefix,
            album: null,
            essays: [],
          };
          let status = 200;
          try {
            const db = ctx.db as unknown as D1Database;
            await ensureEssaysTables(db);
            const album = albumId ? await getAlbumById(db, albumId) : null;
            if (!album) {
              status = 404;
            } else {
              const rows = await queryEssayRows(db, { albumId: album.id }, 200, 0);
              const essays = await mapEssayRows(db, rows, null);
              data = { prefix, album, essays };
            }
          } catch {
            status = 200;
          }
          return { data, site: ctx.preloadedSite, status };
        },
        render({ data, theme, site: rawSite, render, slots }) {
          const d = data as Record<string, unknown>;
          const site = rawSite as unknown as ThemeSiteViewModel;
          const AlbumPage = getThemePage(theme, "EssayAlbum");
          if (AlbumPage) {
            return AlbumPage({
              model: { site, ...d },
              slots: { ...(slots as object) },
              render,
            });
          }
          return fallbackLayout(theme, site, render, slots, "Essay album");
        },
      }),
    );

    // ---------- Detail page: /essays/:id ----------
    ctx.onDispose(
      ssr.addPage({
        id: "essay-detail",
        match: (path) => {
          const norm = normalizePath(path);
          const m = /^\/essays\/(\d+)$/.exec(norm);
          return m ? { id: m[1]! } : null;
        },
        mirrorPaths: () => [],
        async load(ctx, params) {
          const site = ctx.preloadedSite as unknown as Record<string, unknown>;
          const i18n = (site?.i18n ?? {}) as { defaultLocale?: string };
          const defaultLocale = i18n.defaultLocale || "zh-CN";
          const curLocale = ctx.locale || defaultLocale;
          const prefix = curLocale === defaultLocale ? "" : `/${curLocale}`;
          const id = parsePositiveInt(params.id);
          let data: Record<string, unknown> = {
            prefix,
            essay: null,
            initialComments: [],
            siteTitle: "",
          };
          let status = 200;
          try {
            const db = ctx.db as unknown as D1Database;
            await ensureEssaysTables(db);
            const essay = id ? await getEssayById(db, id, null) : null;
            if (!essay) {
              status = 404;
            } else {
              const comments = await listApprovedEssayComments(db, essay.id);
              data = { prefix, essay, initialComments: comments, siteTitle: "" };
            }
          } catch {
            status = 200;
          }
          return { data, site: ctx.preloadedSite, status };
        },
        render({ data, theme, site: rawSite, render, slots }) {
          const d = data as Record<string, unknown>;
          const site = rawSite as unknown as ThemeSiteViewModel;
          const DetailPage = getThemePage(theme, "EssayDetail");
          if (DetailPage) {
            return DetailPage({
              model: { site, ...d },
              slots: { ...(slots as object) },
              render,
            });
          }
          return fallbackLayout(theme, site, render, slots, "Essay");
        },
      }),
    );
  },
});

function fallbackLayout(
  theme: unknown,
  site: ThemeSiteViewModel,
  render: unknown,
  slots: unknown,
  title: string,
): unknown {
  const t = theme as unknown as RinTheme;
  const Layout = t.Layout as unknown as (props: Record<string, unknown>) => unknown;
  const headerActions = (slots as { headerActions?: unknown } | null)?.headerActions;
  return Layout({
    site,
    render,
    headerActions,
    title,
    children: null,
  });
}

export default essaysSsrPlugin;
