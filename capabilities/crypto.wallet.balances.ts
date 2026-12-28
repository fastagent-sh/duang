import type { CapabilityDefinition } from "@duang-ai/engine/definition";

// What every provider that lists what a wallet holds has in common: the tokens of one wallet on one
// chain, the most valuable first, each with its address, its symbol, how much of it there is and what
// that is worth in dollars. A provider that lists them in some other order, such as by contract
// address, cannot say which are the most valuable without all of them, so it does not serve this.
// The NFTs, the labels and the history of the wallet are named and shaped differently from one
// provider to the next, so they are not here.
export const cryptoWalletBalances: CapabilityDefinition = {
  name: "crypto.wallet.balances",
  meta: {
    title: "List the tokens a wallet holds",
    topics: ["crypto"],
    subject: "crypto",
    summary:
      "The most valuable tokens a wallet holds on a chain, with amounts.",
    description:
      "Asks the providers that serve it, one after another, for the tokens that the wallet `address` holds on `chain`, the most valuable first, up to `limit` of them (20 unless another is given). Returns `tokens`, each with its `token` (the contract address, the mint on Solana, or `native` for the coin the chain is paid in), its `symbol`, the `amount` held as a decimal string, and its `usd_value` where the provider prices it. A chain that a provider does not have is not an error: the next is asked, and when none has it the call is refused and says why of each. A wallet that holds nothing ends the call with no result.",
    notes: [
      "Tokens that have no price come after the ones that have, and a provider may not list them at all.",
      "Some providers list the chain's own coin among the tokens and some do not.",
    ],
  },
  input: {
    type: "object",
    properties: {
      address: { type: "string", minLength: 1 },
      chain: {
        enum: [
          "ethereum",
          "base",
          "arbitrum",
          "optimism",
          "polygon",
          "bsc",
          "avalanche",
          "solana",
        ],
      },
      limit: { type: "integer", minimum: 1, maximum: 100 },
    },
    required: ["address", "chain"],
    additionalProperties: false,
  },
  output: {
    type: "object",
    properties: {
      tokens: {
        type: "array",
        items: {
          type: "object",
          properties: {
            token: { type: "string" },
            symbol: { type: "string" },
            amount: { type: "string" },
            usd_value: { type: "number" },
          },
          required: ["token", "amount"],
        },
      },
    },
    required: ["tokens"],
  },
  examples: [
    {
      input: {
        address: "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045",
        chain: "ethereum",
      },
    },
    {
      input: {
        address: "GQUtvPx89ZNCwmvQqFmH59bJcU8fW8siETpaxod7Aydz",
        chain: "solana",
        limit: 10,
      },
    },
  ],
};
