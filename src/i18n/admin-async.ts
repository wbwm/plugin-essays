import type { TranslationSections } from "@openrin/i18n/async";
import type {} from "./index.ts";

export async function loadEssaysAdminLocale(locale: string): Promise<TranslationSections> {
  switch (locale) {
    case "zh-TW":
      return (await import("./dictionaries/zh-TW.ts")).essaysAdmin;
    case "en":
      return (await import("./dictionaries/en.ts")).essaysAdmin;
    case "ja":
      return (await import("./dictionaries/ja.ts")).essaysAdmin;
    default:
      return (await import("./dictionaries/zh-CN.ts")).essaysAdmin;
  }
}
