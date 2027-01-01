import {
  type AssertExactDictionary,
  type FlattenDictionaryKeys,
  registerTranslations,
} from "@openrin/i18n";
import { essaysAdmin as enAdmin } from "./dictionaries/en.ts";
import { essaysAdmin as jaAdmin } from "./dictionaries/ja.ts";
import { essaysAdmin as zhCNAdmin } from "./dictionaries/zh-CN.ts";
import { essaysAdmin as zhTWAdmin } from "./dictionaries/zh-TW.ts";

type _ExactZhCN = AssertExactDictionary<typeof enAdmin, typeof zhCNAdmin>;
type _ExactZhTW = AssertExactDictionary<typeof enAdmin, typeof zhTWAdmin>;
type _ExactJa = AssertExactDictionary<typeof enAdmin, typeof jaAdmin>;
void (null as unknown as _ExactZhCN | _ExactZhTW | _ExactJa);

export type EssaysTranslationKey = FlattenDictionaryKeys<typeof enAdmin>;

type EssaysKeyMap = {
  readonly [K in EssaysTranslationKey]: true;
};

declare module "@openrin/i18n" {
  interface I18nKeyRegistry extends EssaysKeyMap {}
}

let registered = false;

export function registerEssaysI18n(): void {
  if (registered) return;
  registered = true;
  registerTranslations("en", enAdmin);
  registerTranslations("zh-CN", zhCNAdmin);
  registerTranslations("zh-TW", zhTWAdmin);
  registerTranslations("ja", jaAdmin);
}
