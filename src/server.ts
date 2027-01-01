import { defineServerPlugin } from "@openrin/plugin-kernel/server";
import { ESSAYS_MIGRATIONS, ESSAYS_OWNED_TABLES } from "./migrations.ts";

export { ESSAYS_MIGRATIONS };

export const essaysServerPlugin = defineServerPlugin({
  id: "essays",
  name: "Essays",
  description: "Reading essays with groups, albums, labels, likes and comments",
  defaultEnabled: true,
  ownedTables: ESSAYS_OWNED_TABLES,
  migrations: ESSAYS_MIGRATIONS,
  inject: { required: ["router"] },
  apply(ctx) {
    const router = ctx.require("router");
    ctx.onDispose(
      router.lazy("/v1/essays", () =>
        import("./server/routes-public.ts").then((m) => m.createPublicEssaysRoutes()),
      ),
    );
    ctx.onDispose(
      router.lazy("/v1/admin/essays", () =>
        import("./server/routes-admin.ts").then((m) => m.createAdminEssaysRoutes()),
      ),
    );
  },
});

export default essaysServerPlugin;
