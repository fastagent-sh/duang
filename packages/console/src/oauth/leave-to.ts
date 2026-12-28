// What the server sends the person to is its own page or the address the client registered; a
// scheme that runs code is neither.
const NOT_AN_ADDRESS = /^(javascript|data|vbscript):/i;

/** The browser's way to leave the page, kept apart so that a test can see where it goes. */
export const browser = {
  assign: (url: string) => window.location.assign(url),
};

/** Leaves the console for where the server says: the client, or the next page of the approval. */
export function leaveTo(url: string): void {
  if (NOT_AN_ADDRESS.test(url.trim())) return;
  browser.assign(url);
}

/** Where the client is, for the person to see it before they decide. */
export function hostOf(address: string | null): string | undefined {
  if (address === null) return undefined;
  try {
    return new URL(address).host;
  } catch {
    return undefined;
  }
}

/** The site that publishes a client's metadata document, when the client is named by its URL. */
export function publisherOf(clientId: string | null): string | undefined {
  return clientId?.startsWith("https://") === true
    ? hostOf(clientId)
    : undefined;
}
