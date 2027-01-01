import { defineAdminPlugin } from "@openrin/plugin-kernel/admin";
import { BookOpen } from "lucide-vue-next";
import { loadEssaysAdminLocale } from "./i18n/admin-async.ts";
import { registerEssaysI18n } from "./i18n/index.ts";

registerEssaysI18n();

export const essaysAdminPlugin = defineAdminPlugin({
  id: "essays",
  inject: ["admin"],
  apply(ctx) {
    const admin = ctx.require("admin");
    ctx.onDispose(admin.addLocaleLoader(loadEssaysAdminLocale));
    ctx.onDispose(
      admin.addRoute({
        path: "/essays",
        name: "essays",
        component: () => import("./admin/EssaysPage.vue"),
        meta: { titleKey: "essaysAdmin.title", skeleton: "list" },
      }),
    );
    ctx.onDispose(
      admin.addNavItem({
        id: "essays",
        labelKey: "essaysAdmin.title",
        to: "/essays",
        icon: BookOpen,
        section: "content",
        order: 34,
      }),
    );
  },
});

export default essaysAdminPlugin;
