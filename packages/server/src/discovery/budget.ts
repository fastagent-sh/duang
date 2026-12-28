/**
 * The most one discovery answer lists at one level, in tokens: a list that would be longer is
 * given as the level below it, by name and count. It is what MCP clients pass to the model whole
 * by default, at the smallest of them: Codex cuts a tool's output at about 10k tokens, and Claude
 * Code warns above 10k and moves a result above 25k to a file. It follows the clients.
 */
export const CLIENT_RESULT_TOKENS = 10_000;

/** About how many tokens a model reads for a value sent as JSON, at four characters a token. */
export function tokensOf(value: unknown): number {
  return Math.ceil(JSON.stringify(value).length / 4);
}
