/** The version of the package, which the build writes in; a command run from source has none. */
declare const __DUANG_VERSION__: string | undefined;

export const VERSION =
  typeof __DUANG_VERSION__ === "string" ? __DUANG_VERSION__ : "0.0.0-source";
