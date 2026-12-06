export type { Locale, Messages } from "./types";
export {
  DEFAULT_LOCALE,
  LOCALE_STORAGE_KEY,
  getMessages,
  loadLocale,
  normalizeLocale,
  saveLocale,
} from "./config";
export { I18nProvider, useI18n } from "./I18nProvider";
