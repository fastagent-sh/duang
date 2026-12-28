import { LOCALE_COOKIE_NAME } from "./src/locale-contract.ts";

export { LOCALE_COOKIE_NAME };

export const consoleParaglideOptions = {
  outputStructure: "message-modules" as const,
  emitTsDeclarations: true,
  cookieName: LOCALE_COOKIE_NAME,
  cookieSameSite: "lax" as const,
  cookieSecure: "auto" as const,
  strategy: ["cookie", "baseLocale"] as ["cookie", "baseLocale"],
};
