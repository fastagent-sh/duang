import type {
  Json,
  JsonSchema,
  OperationDefinition,
} from "@duang-ai/engine/definition";
import { jsonrpc, jsonrpcInput } from "../jsonrpc";

// The JSON-RPC methods of Helius's Solana endpoint that read: the standard Solana methods, which take
// their parameters by position, and the Digital Asset Standard (DAS) methods, which take an object.
// Each is one operation, named for its method (`getAccountInfo` is `get-account-info`). Written by
// hand from Solana's and Helius's documentation, because their OpenAPI documents give the parameters
// of a method as a list of any value. What is not here: the methods that send a transaction or
// change the chain (`sendTransaction`, `requestAirdrop`), and the ones that only run on a node of
// the team's own or are streams (the WebSocket subscriptions).

const BASE58 = "^[1-9A-HJ-NP-Za-km-z]+$";
const pubkey = (what: string): JsonSchema => ({
  type: "string",
  minLength: 32,
  maxLength: 44,
  pattern: BASE58,
  description: `${what}, base-58 encoded.`,
});
const signature: JsonSchema = {
  type: "string",
  minLength: 64,
  maxLength: 90,
  pattern: BASE58,
  description: "A transaction signature, base-58 encoded.",
};
const slot = (what: string): JsonSchema => ({
  type: "integer",
  minimum: 0,
  description: what,
});
const commitment: JsonSchema = {
  enum: ["processed", "confirmed", "finalized"],
  description:
    "How final the answer is: `finalized` is the safest and the oldest, `processed` the newest.",
};
const minContextSlot = slot(
  "The least slot at which the request may be answered.",
);
const ENCODING: JsonSchema = {
  enum: ["base58", "base64", "base64+zstd", "jsonParsed"],
  description:
    "How account data is encoded; `jsonParsed` gives a readable form for the programs Solana knows.",
};
const dataSlice: JsonSchema = {
  type: "object",
  properties: {
    offset: { type: "integer", minimum: 0 },
    length: { type: "integer", minimum: 0 },
  },
  required: ["offset", "length"],
  additionalProperties: false,
  description:
    "Only this part of the account's data: `length` bytes from `offset`.",
};
const filters: JsonSchema = {
  type: "array",
  maxItems: 4,
  items: {
    type: "object",
    properties: {
      dataSize: { type: "integer", minimum: 0 },
      memcmp: {
        type: "object",
        properties: {
          offset: { type: "integer", minimum: 0 },
          bytes: { type: "string" },
          encoding: { type: "string" },
        },
      },
    },
    additionalProperties: true,
  },
  description:
    "Solana filters: `{ dataSize: n }` or `{ memcmp: { offset, bytes } }`; an account must meet all.",
};
const mintOrProgram: JsonSchema = {
  type: "object",
  properties: {
    mint: pubkey("The token mint"),
    programId: pubkey("The token program"),
  },
  minProperties: 1,
  maxProperties: 1,
  additionalProperties: false,
  description: "Either `{ mint }` or `{ programId }`.",
};

/** A method that takes its parameters by position, and then a configuration object. */
interface Positional {
  readonly rpc: string;
  readonly group: string;
  readonly summary: string;
  readonly description: string;
  /** The parameters in the order that Solana takes them, which the first of the fields are. */
  readonly params: Readonly<Record<string, JsonSchema>>;
  readonly required?: readonly string[];
  /** The fields of the configuration object that follows them. */
  readonly config?: Readonly<Record<string, JsonSchema>>;
  readonly notes?: readonly string[];
  readonly example?: Readonly<Record<string, Json>>;
}

const WALLET = "83astBRguLMdt2h5U1Tpdq5tjFoJ6noeGwaY3mDLVcri";
const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const TOKEN_PROGRAM = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
const SIGNATURE =
  "5h6xBEauJ3PK6SWCZ1PGjBvj8vDdWG3KpwATGy1ARAXFSDwt8GFXM7W5Ncn16wmqokgpiKRLuS83KUxyZyv2sUYv";

const POSITIONAL: readonly Positional[] = [
  {
    rpc: "getAccountInfo",
    group: "Accounts",
    summary: "An account's lamports, owner and data.",
    description:
      "Returns everything about the account at `address`: its lamports, the program that owns it, whether it is executable, and its data (encoded as `encoding` says, or a slice of it).",
    params: { address: pubkey("The account") },
    required: ["address"],
    config: { commitment, minContextSlot, encoding: ENCODING, dataSlice },
    example: { address: WALLET },
  },
  {
    rpc: "getBalance",
    group: "Accounts",
    summary: "The SOL balance of an account, in lamports.",
    description:
      "Returns the balance of the account at `address` in lamports (1 SOL is 1,000,000,000 lamports). For the tokens of a wallet, use `get-token-accounts-by-owner` or the DAS `get-assets-by-owner`.",
    params: { address: pubkey("The account") },
    required: ["address"],
    config: { commitment, minContextSlot },
    example: { address: WALLET },
  },
  {
    rpc: "getMultipleAccounts",
    group: "Accounts",
    summary: "The accounts at up to 100 addresses.",
    description:
      "Returns the same as `get-account-info` for each of `addresses`, in order; an address that has no account gives null.",
    params: {
      addresses: {
        type: "array",
        minItems: 1,
        maxItems: 100,
        items: pubkey("An account"),
      },
    },
    required: ["addresses"],
    config: { commitment, minContextSlot, encoding: ENCODING, dataSlice },
    example: { addresses: [WALLET] },
  },
  {
    rpc: "getProgramAccounts",
    group: "Accounts",
    summary: "Every account that a program owns, optionally filtered.",
    description:
      "Returns the accounts owned by the program `programId` that meet `filters`. Without filters a large program answers with more than can be returned, so filter by `dataSize` or `memcmp`.",
    params: { programId: pubkey("The program") },
    required: ["programId"],
    config: {
      commitment,
      minContextSlot,
      encoding: ENCODING,
      dataSlice,
      filters,
      withContext: { type: "boolean" },
    },
    notes: [
      "An answer of over 8 MiB is refused: filter, or use a program's own index.",
    ],
    example: {
      programId: TOKEN_PROGRAM,
      filters: [{ dataSize: 165 }],
      dataSlice: { offset: 0, length: 0 },
    },
  },
  {
    rpc: "getLargestAccounts",
    group: "Accounts",
    summary: "The 20 accounts with the most SOL.",
    description:
      "Returns the 20 largest accounts by lamport balance, optionally only the circulating or only the non-circulating ones.",
    params: {},
    config: {
      commitment,
      filter: { enum: ["circulating", "nonCirculating"] },
    },
    example: {},
  },
  {
    rpc: "getBlock",
    group: "Blocks",
    summary: "The identity and transactions of a confirmed block.",
    description:
      "Returns a block by its `slot`: its hash, its parent, the time, the rewards and, as `transactionDetails` says, its transactions in full, as signatures, or none.",
    params: { slot: slot("The slot of the block") },
    required: ["slot"],
    config: {
      commitment: { enum: ["confirmed", "finalized"] },
      encoding: { enum: ["json", "jsonParsed", "base58", "base64"] },
      transactionDetails: { enum: ["full", "accounts", "signatures", "none"] },
      rewards: { type: "boolean" },
      maxSupportedTransactionVersion: { type: "integer", minimum: 0 },
    },
    notes: [
      "A block with its transactions in full is large: ask for `signatures` or `none` unless they are wanted.",
    ],
    example: { slot: 430, transactionDetails: "signatures", rewards: false },
  },
  {
    rpc: "getBlockHeight",
    group: "Blocks",
    summary: "The current block height.",
    description: "Returns the number of blocks beneath the current one.",
    params: {},
    config: { commitment, minContextSlot },
    example: {},
  },
  {
    rpc: "getBlockTime",
    group: "Blocks",
    summary: "The estimated Unix time at which a block was produced.",
    description:
      "Returns the time that the block at `slot` was produced, as Unix seconds.",
    params: { slot: slot("The slot of the block") },
    required: ["slot"],
    example: { slot: 430 },
  },
  {
    rpc: "getBlockCommitment",
    group: "Blocks",
    summary: "How much of the network's stake has voted for a block.",
    description:
      "Returns the commitment of the block at `slot`: the stake that has voted on it, and the total stake.",
    params: { slot: slot("The slot of the block") },
    required: ["slot"],
    example: { slot: 5 },
  },
  {
    rpc: "getBlockProduction",
    group: "Blocks",
    summary: "How many blocks each validator was to produce and did.",
    description:
      "Returns the leader slots and the blocks produced by each validator in the current epoch, or in a `range` of slots.",
    params: {},
    config: {
      commitment,
      identity: pubkey("Only this validator"),
      range: {
        type: "object",
        properties: {
          firstSlot: slot("The first slot"),
          lastSlot: slot("The last slot"),
        },
        required: ["firstSlot"],
        additionalProperties: false,
      },
    },
    example: {},
  },
  {
    rpc: "getBlocks",
    group: "Blocks",
    summary: "The slots between two slots that have blocks.",
    description:
      "Returns the slots from `startSlot` to `endSlot` (at most 500,000 apart) that have a confirmed block.",
    params: {
      startSlot: slot("The first slot"),
      endSlot: slot("The last slot"),
    },
    required: ["startSlot", "endSlot"],
    config: { commitment: { enum: ["confirmed", "finalized"] } },
    example: { startSlot: 5, endSlot: 10 },
  },
  {
    rpc: "getBlocksWithLimit",
    group: "Blocks",
    summary: "The first slots from a slot that have blocks.",
    description:
      "Returns up to `limit` slots from `startSlot` that have a confirmed block.",
    params: {
      startSlot: slot("The first slot"),
      limit: { type: "integer", minimum: 1, maximum: 500000 },
    },
    required: ["startSlot", "limit"],
    config: { commitment: { enum: ["confirmed", "finalized"] } },
    example: { startSlot: 5, limit: 3 },
  },
  {
    rpc: "getFirstAvailableBlock",
    group: "Blocks",
    summary: "The slot of the lowest block that the node has.",
    description:
      "Returns the slot of the lowest confirmed block that has not been purged.",
    params: {},
    example: {},
  },
  {
    rpc: "getLatestBlockhash",
    group: "Blocks",
    summary: "The latest blockhash, and how long it is good for.",
    description:
      "Returns the latest blockhash and the last block height at which it can be used.",
    params: {},
    config: { commitment, minContextSlot },
    example: {},
  },
  {
    rpc: "isBlockhashValid",
    group: "Blocks",
    summary: "Whether a blockhash is still valid.",
    description:
      "Returns whether `blockhash` can still be used by a transaction.",
    params: { blockhash: { type: "string", minLength: 32, maxLength: 44 } },
    required: ["blockhash"],
    config: { commitment, minContextSlot },
    example: { blockhash: "J7rBdM6AecPDEZp8aPq5iPSNKVkU5Q76F3oAV4eW5wsW" },
  },
  {
    rpc: "minimumLedgerSlot",
    group: "Blocks",
    summary: "The lowest slot that the node has information about.",
    description:
      "Returns the lowest slot that the node has any information of in its ledger.",
    params: {},
    example: {},
  },
  {
    rpc: "getTransaction",
    group: "Transactions",
    summary: "A confirmed transaction, by its signature.",
    description:
      "Returns the transaction with `signature`: its message, its signatures, its status and fee, and the balances and logs of its execution.",
    params: { signature },
    required: ["signature"],
    config: {
      commitment: { enum: ["confirmed", "finalized"] },
      encoding: { enum: ["json", "jsonParsed", "base58", "base64"] },
      maxSupportedTransactionVersion: { type: "integer", minimum: 0 },
    },
    notes: [
      "A transaction of version 0 is refused unless `maxSupportedTransactionVersion` is 0.",
    ],
    example: { signature: SIGNATURE, maxSupportedTransactionVersion: 0 },
  },
  {
    rpc: "getSignaturesForAddress",
    group: "Transactions",
    summary: "The signatures of the transactions of an address, newest first.",
    description:
      "Returns the signatures of confirmed transactions that involve `address`, newest first, at most `limit` (1,000 by default). Page back with `before`, the last signature of the page before.",
    params: { address: pubkey("The account") },
    required: ["address"],
    config: {
      limit: { type: "integer", minimum: 1, maximum: 1000 },
      before: signature,
      until: signature,
      commitment: { enum: ["confirmed", "finalized"] },
      minContextSlot,
    },
    example: { address: WALLET, limit: 5 },
  },
  {
    rpc: "getSignatureStatuses",
    group: "Transactions",
    summary: "The status of up to 256 transactions.",
    description:
      "Returns the status (slot, confirmations, error, confirmation level) of each of `signatures`; one that is not found gives null unless `searchTransactionHistory` is on.",
    params: {
      signatures: {
        type: "array",
        minItems: 1,
        maxItems: 256,
        items: signature,
      },
    },
    required: ["signatures"],
    config: { searchTransactionHistory: { type: "boolean" } },
    example: { signatures: [SIGNATURE] },
  },
  {
    rpc: "getTransactionCount",
    group: "Transactions",
    summary: "The number of transactions that the ledger has processed.",
    description: "Returns the current transaction count of the ledger.",
    params: {},
    config: { commitment, minContextSlot },
    example: {},
  },
  {
    rpc: "getFeeForMessage",
    group: "Fees",
    summary: "The fee that the network would charge for a message.",
    description:
      "Returns the fee in lamports for `message`, a base-64 encoded transaction message.",
    params: { message: { type: "string", minLength: 1 } },
    required: ["message"],
    config: { commitment, minContextSlot },
    example: {
      message:
        "AQABAgIAAQMAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA==",
    },
  },
  {
    rpc: "getRecentPrioritizationFees",
    group: "Fees",
    summary: "The prioritization fees of recent blocks.",
    description:
      "Returns the prioritization fees paid in recent blocks, optionally only by transactions that lock all of `addresses` (up to 128). For a recommendation, use `get-priority-fee-estimate`.",
    params: {
      addresses: { type: "array", maxItems: 128, items: pubkey("An account") },
    },
    example: { addresses: [WALLET] },
  },
  {
    rpc: "getMinimumBalanceForRentExemption",
    group: "Fees",
    summary: "The balance that an account of a size needs to be rent-exempt.",
    description:
      "Returns the minimum lamports for an account with `dataLength` bytes of data to stay.",
    params: { dataLength: { type: "integer", minimum: 0 } },
    required: ["dataLength"],
    config: { commitment },
    example: { dataLength: 50 },
  },
  {
    rpc: "getTokenAccountBalance",
    group: "Tokens",
    summary: "The balance of a token account.",
    description:
      "Returns the token balance of the token account at `address`: raw amount, decimals and a decimal string.",
    params: { address: pubkey("The token account") },
    required: ["address"],
    config: { commitment },
    example: { address: "3emsAVdmGKERbHjmGfQ6oZ1e35dkf5iYcS6U4CPKFVaa" },
  },
  {
    rpc: "getTokenAccountsByOwner",
    group: "Tokens",
    summary: "The token accounts that an owner has, by mint or by program.",
    description:
      "Returns the token accounts owned by `owner` that hold the mint, or belong to the token program, that `filter` names.",
    params: { owner: pubkey("The owner"), filter: mintOrProgram },
    required: ["owner", "filter"],
    config: { commitment, minContextSlot, encoding: ENCODING, dataSlice },
    example: {
      owner: WALLET,
      filter: { programId: TOKEN_PROGRAM },
      encoding: "jsonParsed",
    },
  },
  {
    rpc: "getTokenAccountsByDelegate",
    group: "Tokens",
    summary:
      "The token accounts that a delegate may spend, by mint or by program.",
    description:
      "Returns the token accounts that have approved `delegate`, filtered by the mint or the token program that `filter` names.",
    params: { delegate: pubkey("The delegate"), filter: mintOrProgram },
    required: ["delegate", "filter"],
    config: { commitment, minContextSlot, encoding: ENCODING, dataSlice },
    example: {
      delegate: WALLET,
      filter: { programId: TOKEN_PROGRAM },
      encoding: "jsonParsed",
    },
  },
  {
    rpc: "getTokenLargestAccounts",
    group: "Tokens",
    summary: "The 20 largest holders of a token.",
    description:
      "Returns the 20 largest token accounts of the mint `mint`, with their balances.",
    params: { mint: pubkey("The token mint") },
    required: ["mint"],
    config: { commitment },
    example: { mint: USDC },
  },
  {
    rpc: "getTokenSupply",
    group: "Tokens",
    summary: "The total supply of a token.",
    description:
      "Returns the total supply of the mint `mint`: raw amount, decimals and a decimal string.",
    params: { mint: pubkey("The token mint") },
    required: ["mint"],
    config: { commitment },
    example: { mint: USDC },
  },
  {
    rpc: "getSupply",
    group: "Network",
    summary: "The total, circulating and non-circulating supply of SOL.",
    description:
      "Returns the supply of SOL in lamports, and the accounts that are not circulating.",
    params: {},
    config: {
      commitment,
      excludeNonCirculatingAccountsList: { type: "boolean" },
    },
    example: { excludeNonCirculatingAccountsList: true },
  },
  {
    rpc: "getSlot",
    group: "Network",
    summary: "The current slot.",
    description:
      "Returns the slot that the node has reached at the commitment asked for.",
    params: {},
    config: { commitment, minContextSlot },
    example: {},
  },
  {
    rpc: "getSlotLeader",
    group: "Network",
    summary: "The validator that leads the current slot.",
    description:
      "Returns the identity of the validator that is the leader of the current slot.",
    params: {},
    config: { commitment, minContextSlot },
    example: {},
  },
  {
    rpc: "getSlotLeaders",
    group: "Network",
    summary: "The leaders of a range of slots.",
    description:
      "Returns the slot leaders from `startSlot`, for `limit` slots (up to 5,000).",
    params: {
      startSlot: slot("The first slot"),
      limit: { type: "integer", minimum: 1, maximum: 5000 },
    },
    required: ["startSlot", "limit"],
    example: { startSlot: 100, limit: 4 },
  },
  {
    rpc: "getLeaderSchedule",
    group: "Network",
    summary: "The leader schedule of an epoch.",
    description:
      "Returns the slots that each validator leads in the epoch that holds `slot` (the current epoch when it is left out).",
    params: { slot: slot("A slot of the epoch") },
    config: { commitment, identity: pubkey("Only this validator") },
    example: {},
  },
  {
    rpc: "getEpochInfo",
    group: "Network",
    summary: "The current epoch, and how far it has gone.",
    description:
      "Returns the epoch, the slot in it, the slots it has, the absolute slot, the block height and the transaction count.",
    params: {},
    config: { commitment, minContextSlot },
    example: {},
  },
  {
    rpc: "getEpochSchedule",
    group: "Network",
    summary: "The epoch schedule of the network.",
    description: "Returns the schedule that sets the length of the epochs.",
    params: {},
    example: {},
  },
  {
    rpc: "getHealth",
    group: "Network",
    summary: "Whether the node is healthy.",
    description:
      "Returns `ok` when the node is within a margin of the network's latest slot.",
    params: {},
    example: {},
  },
  {
    rpc: "getVersion",
    group: "Network",
    summary: "The version of Solana that the node runs.",
    description:
      "Returns the Solana core version and the feature set of the node.",
    params: {},
    example: {},
  },
  {
    rpc: "getIdentity",
    group: "Network",
    summary: "The identity of the node.",
    description: "Returns the identity public key of the node that answers.",
    params: {},
    example: {},
  },
  {
    rpc: "getGenesisHash",
    group: "Network",
    summary: "The genesis hash of the network.",
    description:
      "Returns the hash of the genesis block, which says which Solana network it is.",
    params: {},
    example: {},
  },
  {
    rpc: "getHighestSnapshotSlot",
    group: "Network",
    summary: "The highest slot that the node has a snapshot for.",
    description:
      "Returns the highest full snapshot slot and the highest incremental one that follows it.",
    params: {},
    example: {},
  },
  {
    rpc: "getMaxRetransmitSlot",
    group: "Network",
    summary: "The highest slot seen from the retransmit stage.",
    description:
      "Returns the maximum slot that the node has seen in the retransmit stage.",
    params: {},
    example: {},
  },
  {
    rpc: "getMaxShredInsertSlot",
    group: "Network",
    summary: "The highest slot seen after the shred insert.",
    description:
      "Returns the maximum slot that the node has seen after the shred insert.",
    params: {},
    example: {},
  },
  {
    rpc: "getRecentPerformanceSamples",
    group: "Network",
    summary:
      "Recent samples of how many transactions and slots were processed.",
    description:
      "Returns up to `limit` samples (one a minute, newest first) of the slots and transactions that the network processed.",
    params: { limit: { type: "integer", minimum: 1, maximum: 720 } },
    example: { limit: 3 },
  },
  {
    rpc: "getInflationGovernor",
    group: "Staking",
    summary: "The inflation governor of the network.",
    description:
      "Returns the initial, terminal, taper and foundation inflation rates, and the foundation term.",
    params: {},
    config: { commitment },
    example: {},
  },
  {
    rpc: "getInflationRate",
    group: "Staking",
    summary: "The inflation rate of the current epoch.",
    description:
      "Returns the total, validator and foundation inflation rates of the current epoch.",
    params: {},
    example: {},
  },
  {
    rpc: "getInflationReward",
    group: "Staking",
    summary: "The staking rewards that addresses earned in an epoch.",
    description:
      "Returns the reward that each of `addresses` earned in `epoch` (the last completed one when it is left out).",
    params: {
      addresses: {
        type: "array",
        minItems: 1,
        maxItems: 100,
        items: pubkey("A stake or vote account"),
      },
    },
    required: ["addresses"],
    config: { commitment, minContextSlot, epoch: slot("The epoch") },
    example: { addresses: [WALLET] },
  },
  {
    rpc: "getStakeMinimumDelegation",
    group: "Staking",
    summary: "The least that a stake account may delegate.",
    description:
      "Returns the minimum delegation, in lamports, that a stake account may have.",
    params: {},
    config: { commitment },
    example: {},
  },
  {
    rpc: "getVoteAccounts",
    group: "Staking",
    summary: "The current and delinquent vote accounts.",
    description:
      "Returns the vote accounts of the validators that are voting and of those that have fallen behind, with their stake.",
    params: {},
    config: {
      commitment,
      votePubkey: pubkey("Only this vote account"),
      keepUnstakedDelinquents: { type: "boolean" },
      delinquentSlotDistance: slot("How far behind a validator is delinquent"),
    },
    notes: ["The answer lists every validator, which is large."],
    example: { votePubkey: WALLET },
  },
];

/** A method that takes one object, as the Digital Asset Standard's do. */
interface Named {
  readonly rpc: string;
  readonly summary: string;
  readonly description: string;
  readonly params: Readonly<Record<string, JsonSchema>>;
  readonly required?: readonly string[];
  readonly notes?: readonly string[];
  readonly example: Readonly<Record<string, Json>>;
}

const displayOptions: JsonSchema = {
  type: "object",
  properties: {
    showFungible: { type: "boolean" },
    showInscription: { type: "boolean" },
    showCollectionMetadata: { type: "boolean" },
    showUnverifiedCollections: { type: "boolean" },
    showNativeBalance: { type: "boolean" },
    showZeroBalance: { type: "boolean" },
    showClosedAccounts: { type: "boolean" },
  },
  additionalProperties: false,
  description:
    "What to add to an asset: fungible tokens, inscriptions, collection metadata, native balance.",
};
const sortBy: JsonSchema = {
  type: "object",
  properties: {
    sortBy: { enum: ["created", "updated", "recent_action", "none"] },
    sortDirection: { enum: ["asc", "desc"] },
  },
  additionalProperties: false,
};
const paging = {
  page: { type: "integer", minimum: 1, description: "The page, from 1." },
  limit: {
    type: "integer",
    minimum: 1,
    maximum: 1000,
    description: "How many assets a page has.",
  },
  before: { type: "string", description: "Page before this asset id." },
  after: { type: "string", description: "Page after this asset id." },
  cursor: {
    type: "string",
    description: "Page by the cursor that the last answer gave.",
  },
  sortBy,
} satisfies Record<string, JsonSchema>;
const ASSET = "F9Lw3ki3hJ7PF9HQXsBzoY8GyE6sPoEZZdXJBsTTD2rk";

const NAMED: readonly Named[] = [
  {
    rpc: "getAsset",
    summary: "One digital asset (NFT, token or compressed NFT) by its id.",
    description:
      "Returns an asset: its content and metadata, its owner and authorities, its royalties, its collection and whether it is compressed or burnt. `id` is the asset's mint address.",
    params: { id: pubkey("The asset's id"), displayOptions },
    required: ["id"],
    example: { id: ASSET },
  },
  {
    rpc: "getAssetBatch",
    summary: "Up to 1,000 digital assets by their ids.",
    description: "Returns the same as `get-asset` for each of `ids`, in order.",
    params: {
      ids: {
        type: "array",
        minItems: 1,
        maxItems: 1000,
        items: pubkey("An asset's id"),
      },
      displayOptions,
    },
    required: ["ids"],
    example: { ids: [ASSET] },
  },
  {
    rpc: "getAssetsByOwner",
    summary: "The digital assets that a wallet owns.",
    description:
      "Returns the NFTs (and with `displayOptions.showFungible` the tokens) that the wallet `ownerAddress` owns, a page at a time.",
    params: { ownerAddress: pubkey("The wallet"), displayOptions, ...paging },
    required: ["ownerAddress"],
    example: { ownerAddress: WALLET, page: 1, limit: 5 },
  },
  {
    rpc: "getAssetsByGroup",
    summary: "The digital assets of a group, such as a collection.",
    description:
      "Returns the assets whose `groupKey` (such as `collection`) has the value `groupValue`, a page at a time.",
    params: {
      groupKey: {
        type: "string",
        minLength: 1,
        description: "The kind of group: `collection`.",
      },
      groupValue: {
        type: "string",
        minLength: 1,
        description: "The collection's address.",
      },
      displayOptions,
      ...paging,
    },
    required: ["groupKey", "groupValue"],
    example: {
      groupKey: "collection",
      groupValue: "J1S9H3QjnRtBbbuD4HjPV6RpRhwuk4zKbxsnCHuTgh9w",
      page: 1,
      limit: 3,
    },
  },
  {
    rpc: "getAssetsByCreator",
    summary: "The digital assets that a creator made.",
    description:
      "Returns the assets with the creator `creatorAddress`, optionally only where the creator is verified.",
    params: {
      creatorAddress: pubkey("The creator"),
      onlyVerified: { type: "boolean" },
      displayOptions,
      ...paging,
    },
    required: ["creatorAddress"],
    example: { creatorAddress: WALLET, onlyVerified: true, page: 1, limit: 3 },
  },
  {
    rpc: "getAssetsByAuthority",
    summary: "The digital assets that an authority may change.",
    description:
      "Returns the assets whose update authority is `authorityAddress`.",
    params: {
      authorityAddress: pubkey("The authority"),
      displayOptions,
      ...paging,
    },
    required: ["authorityAddress"],
    example: { authorityAddress: WALLET, page: 1, limit: 3 },
  },
  {
    rpc: "searchAssets",
    summary:
      "Search digital assets by owner, creator, collection, name, kind and more.",
    description:
      'Returns the assets that meet every filter given: `ownerAddress`, `creatorAddress`, `authorityAddress`, `grouping` (`["collection", address]`), `compressed`, `burnt`, `frozen`, `tokenType` (`fungible`, `nonFungible`, `regularNft`, `compressedNft`, `all`), `name`, `jsonUri` and others.',
    params: {
      ownerAddress: pubkey("The owner"),
      creatorAddress: pubkey("The creator"),
      authorityAddress: pubkey("The authority"),
      delegate: pubkey("The delegate"),
      grouping: {
        type: "array",
        minItems: 2,
        maxItems: 2,
        items: { type: "string" },
        description: '`["collection", address]`.',
      },
      tokenType: {
        enum: ["fungible", "nonFungible", "regularNft", "compressedNft", "all"],
      },
      compressed: { type: "boolean" },
      burnt: { type: "boolean" },
      frozen: { type: "boolean" },
      name: { type: "string", minLength: 1 },
      jsonUri: { type: "string", minLength: 1 },
      displayOptions,
      ...paging,
    },
    example: {
      ownerAddress: WALLET,
      tokenType: "nonFungible",
      page: 1,
      limit: 3,
    },
  },
  {
    rpc: "getAssetProof",
    summary: "The Merkle proof of a compressed NFT.",
    description:
      "Returns the proof that a compressed asset `id` is in its tree: its root, the proof path, the leaf and the tree.",
    params: { id: pubkey("The asset's id") },
    required: ["id"],
    example: { id: ASSET },
  },
  {
    rpc: "getAssetProofBatch",
    summary: "The Merkle proofs of many compressed NFTs.",
    description: "Returns the same as `get-asset-proof` for each of `ids`.",
    params: {
      ids: {
        type: "array",
        minItems: 1,
        maxItems: 1000,
        items: pubkey("An asset's id"),
      },
    },
    required: ["ids"],
    example: { ids: [ASSET] },
  },
  {
    rpc: "getSignaturesForAsset",
    summary: "The signatures of the transactions of a compressed NFT.",
    description:
      "Returns the transaction signatures that involve the compressed asset `id`, a page at a time.",
    params: {
      id: pubkey("The asset's id"),
      page: paging.page,
      limit: paging.limit,
      before: paging.before,
      after: paging.after,
    },
    required: ["id"],
    example: { id: ASSET, page: 1, limit: 3 },
  },
  {
    rpc: "getTokenAccounts",
    summary: "The token accounts of a mint or of an owner.",
    description:
      "Returns the token accounts that hold `mint`, or that `owner` has, a page at a time: the way to list the holders of a token. Give one of them or both.",
    params: {
      mint: pubkey("The token mint"),
      owner: pubkey("The owner"),
      page: paging.page,
      limit: paging.limit,
      cursor: paging.cursor,
      before: paging.before,
      after: paging.after,
      options: {
        type: "object",
        properties: { showZeroBalance: { type: "boolean" } },
        additionalProperties: false,
      },
    },
    example: { mint: USDC, limit: 3 },
  },
  {
    rpc: "getNftEditions",
    summary: "The editions that were printed from a master NFT.",
    description:
      "Returns the editions of the master edition `mint`, a page at a time.",
    params: {
      mint: pubkey("The master edition's mint"),
      page: paging.page,
      limit: paging.limit,
    },
    required: ["mint"],
    example: { mint: ASSET, page: 1, limit: 3 },
  },
  {
    rpc: "getPriorityFeeEstimate",
    summary: "A priority fee to pay for a transaction to land, by urgency.",
    description:
      "Estimates the priority fee (in micro-lamports per compute unit) that a transaction needs: from the `accountKeys` it locks, at the `priorityLevel` asked (`min`, `low`, `medium`, `high`, `veryHigh`, `unsafeMax`), or all of them.",
    params: {
      accountKeys: {
        type: "array",
        minItems: 1,
        items: pubkey("An account the transaction locks"),
      },
      options: {
        type: "object",
        properties: {
          priorityLevel: {
            enum: ["min", "low", "medium", "high", "veryHigh", "unsafeMax"],
          },
          includeAllPriorityFeeLevels: { type: "boolean" },
          lookbackSlots: { type: "integer", minimum: 1, maximum: 150 },
        },
        additionalProperties: false,
      },
    },
    required: ["accountKeys"],
    example: {
      accountKeys: [TOKEN_PROGRAM],
      options: { includeAllPriorityFeeLevels: true },
    },
  },
];

const kebab = (rpc: string) =>
  rpc.replace(/([a-z0-9])([A-Z])/g, "$1-$2").toLowerCase();

const withoutUndefined = (fields: Record<string, Json | undefined>) =>
  Object.fromEntries(
    Object.entries(fields).filter(([, value]) => value !== undefined),
  ) as Record<string, Json>;

/** A parameter, which the method takes by its position, with its name. */
const named = (title: string, schema: JsonSchema): JsonSchema =>
  typeof schema === "object" ? { title, ...schema } : schema;

/**
 * The parameters of a method that takes them by position, from an example of them by name: a
 * position left out but followed by another is null, and the configuration is the object last.
 */
function positions(
  method: Positional,
  given: Readonly<Record<string, Json>>,
): Json[] {
  const names = Object.keys(method.params);
  const options = withoutUndefined(
    Object.fromEntries(
      Object.keys(method.config ?? {}).map((name) => [name, given[name]]),
    ),
  );
  const values = names.map((name) => given[name]);
  const last = values.map((value) => value !== undefined).lastIndexOf(true);
  const params: Json[] = values
    .slice(0, last + 1)
    .map((value) => (value === undefined ? null : value));
  if (Object.keys(options).length > 0) {
    while (params.length < names.length) params.push(null);
    params.push(options);
  }
  return params;
}

function positional(method: Positional): OperationDefinition {
  const names = Object.keys(method.params);
  const required = method.required ?? [];
  const items = names.map((name) => {
    const schema = method.params[name] as JsonSchema;
    // A position that is left out but followed by another is null.
    return named(
      name,
      required.includes(name) ? schema : { anyOf: [schema, { type: "null" }] },
    );
  });
  if (method.config !== undefined)
    items.push(
      named("config", { type: "object", properties: { ...method.config } }),
    );
  return {
    name: kebab(method.rpc),
    meta: {
      summary: method.summary,
      description: method.description,
      ...(method.notes === undefined ? {} : { notes: method.notes }),
      group: method.group,
    },
    examples: [
      {
        input: {
          body: jsonrpc(method.rpc, positions(method, method.example ?? {})),
        },
      },
    ],
    effect: "read",
    input: jsonrpcInput(method.rpc, {
      type: "array",
      ...(items.length === 0 ? {} : { prefixItems: items }),
      minItems: Math.max(0, ...required.map((name) => names.indexOf(name) + 1)),
      maxItems: items.length,
    }),
    request: {
      method: "POST",
      path: "/",
      jsonrpc: { method: method.rpc },
    },
  };
}

function byName(method: Named): OperationDefinition {
  const params: JsonSchema = {
    type: "object",
    properties: { ...method.params },
    ...(method.required === undefined
      ? {}
      : { required: [...method.required] }),
  };
  // `getPriorityFeeEstimate` is the only one of them that takes its object in a list.
  const listed = method.rpc === "getPriorityFeeEstimate";
  return {
    name: kebab(method.rpc),
    meta: {
      summary: method.summary,
      description: method.description,
      ...(method.notes === undefined ? {} : { notes: method.notes }),
      group: "Digital assets (DAS)",
    },
    examples: [
      {
        input: {
          body: jsonrpc(method.rpc, listed ? [method.example] : method.example),
        },
      },
    ],
    effect: "read",
    input: jsonrpcInput(
      method.rpc,
      listed
        ? { type: "array", prefixItems: [params], minItems: 1, maxItems: 1 }
        : params,
    ),
    request: {
      method: "POST",
      path: "/",
      jsonrpc: { method: method.rpc },
    },
  };
}

export const rpcOperations: OperationDefinition[] = [
  ...POSITIONAL.map(positional),
  ...NAMED.map(byName),
];
