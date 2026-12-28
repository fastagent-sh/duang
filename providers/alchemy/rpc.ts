import type {
  Json,
  JsonSchema,
  OperationDefinition,
} from "@duang-ai/engine/definition";
import { jsonrpc, jsonrpcInput } from "../jsonrpc";

// The JSON-RPC methods of Alchemy's node for each of the chains that it serves here: the Ethereum
// methods that read, and Alchemy's own for tokens, allowances, transfers and receipts. Each chain
// is its own address (`eth-mainnet.g.alchemy.com`) and each method of each chain is one operation,
// named for the chain and the method (`ethereum-get-balance`), so that a call names the chain it
// is for. Written by hand from the Ethereum JSON-RPC specification and Alchemy's documentation.
// What is not here: the methods that send a transaction (`eth_sendRawTransaction`), the filters and
// subscriptions that keep state on a node (`eth_newFilter`, `eth_subscribe`), the `debug_` and
// `trace_` methods, and the accounts of the node itself.

export interface Chain {
  readonly name: string;
  readonly title: string;
  /** The host's name under `g.alchemy.com`. */
  readonly host: string;
}

export const CHAINS: readonly Chain[] = [
  { name: "ethereum", title: "Ethereum", host: "eth-mainnet" },
  { name: "base", title: "Base", host: "base-mainnet" },
  { name: "arbitrum", title: "Arbitrum", host: "arb-mainnet" },
  { name: "optimism", title: "Optimism", host: "opt-mainnet" },
  { name: "polygon", title: "Polygon", host: "polygon-mainnet" },
  { name: "bnb", title: "BNB Smart Chain", host: "bnb-mainnet" },
];

const address = (what: string): JsonSchema => ({
  type: "string",
  pattern: "^0x[0-9a-fA-F]{40}$",
  description: `${what}, as 0x and 40 hex digits.`,
});
const hash = (what: string): JsonSchema => ({
  type: "string",
  pattern: "^0x[0-9a-fA-F]{64}$",
  description: `${what}, as 0x and 64 hex digits.`,
});
const block: JsonSchema = {
  type: "string",
  pattern: "^(?:latest|earliest|pending|safe|finalized|0x[0-9a-fA-F]+)$",
  description:
    "A block: `latest` (the default), `safe`, `finalized`, `earliest`, `pending`, or a number in hex such as `0x10d4f`.",
};
const quantity = (what: string): JsonSchema => ({
  type: "string",
  pattern: "^0x[0-9a-fA-F]+$",
  description: `${what}, as hex.`,
});
const data: JsonSchema = {
  type: "string",
  pattern: "^0x(?:[0-9a-fA-F]{2})*$",
  description: "Call data, as 0x and hex bytes.",
};

const WALLET = "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045";
const USDC = "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48";
const TX = "0x88df016429689c079f3b2f6ad39fa052532c56795b733da78a91ebe6a713944b";

interface Method {
  readonly rpc: string;
  /** What the operation is called, without its chain. */
  readonly name: string;
  readonly group: string;
  readonly summary: string;
  readonly description: string;
  /** The method's parameters, by position, each with its name as its title. */
  readonly params: readonly JsonSchema[];
  /** How many of the first are required. */
  readonly required: number;
  readonly example: readonly Json[];
  readonly notes?: readonly string[];
}

/** A parameter, which the method takes by its position, with its name. */
const named = (title: string, schema: JsonSchema): JsonSchema =>
  typeof schema === "object" ? { title, ...schema } : schema;

const callObject = {
  from: address("The caller"),
  to: address("The contract or account that is called"),
  gas: quantity("The gas to use"),
  gasPrice: quantity("The gas price"),
  value: quantity("The value to send, in wei"),
  data,
};

const logFilter: Readonly<Record<string, JsonSchema>> = {
  fromBlock: block,
  toBlock: block,
  blockHash: hash("A block, instead of a range"),
  address: {
    oneOf: [
      address("A contract"),
      { type: "array", items: address("A contract") },
    ],
  },
  topics: {
    type: "array",
    maxItems: 4,
    items: {
      oneOf: [
        { type: "null" },
        hash("A topic"),
        { type: "array", items: hash("A topic") },
      ],
    },
    description: "The topics to match, by position; null matches any.",
  },
};

const transferFilter: Readonly<Record<string, JsonSchema>> = {
  category: {
    type: "array",
    minItems: 1,
    items: {
      enum: [
        "external",
        "internal",
        "erc20",
        "erc721",
        "erc1155",
        "specialnft",
      ],
    },
  },
  fromAddress: address("The sender"),
  toAddress: address("The recipient"),
  contractAddresses: {
    type: "array",
    maxItems: 100,
    items: address("A contract"),
  },
  fromBlock: block,
  toBlock: block,
  order: { enum: ["asc", "desc"] },
  withMetadata: { type: "boolean" },
  excludeZeroValue: { type: "boolean" },
  maxCount: quantity("How many transfers a page has (up to 1000)"),
  pageKey: { type: "string", minLength: 1 },
};

const METHODS: readonly Method[] = [
  {
    rpc: "eth_blockNumber",
    name: "block-number",
    group: "Blocks",
    summary: "The number of the latest block.",
    description: "Returns the number of the most recent block, as hex.",
    params: [],
    required: 0,
    example: [],
  },
  {
    rpc: "eth_chainId",
    name: "chain-id",
    group: "Network",
    summary: "The chain id.",
    description: "Returns the id of the chain that the node serves, as hex.",
    params: [],
    required: 0,
    example: [],
  },
  {
    rpc: "eth_gasPrice",
    name: "gas-price",
    group: "Network",
    summary: "The current gas price, in wei.",
    description: "Returns the current price per gas in wei, as hex.",
    params: [],
    required: 0,
    example: [],
  },
  {
    rpc: "eth_maxPriorityFeePerGas",
    name: "max-priority-fee-per-gas",
    group: "Network",
    summary: "A suggested priority fee (tip) per gas, in wei.",
    description:
      "Returns a suggested `maxPriorityFeePerGas` for a transaction to be included soon, as hex.",
    params: [],
    required: 0,
    example: [],
  },
  {
    rpc: "eth_feeHistory",
    name: "fee-history",
    group: "Network",
    summary: "The base fees and priority fees of recent blocks.",
    description:
      "Returns, for `blockCount` blocks up to `newestBlock`, their base fee per gas, how full they were and, for each of `rewardPercentiles`, the priority fee paid.",
    params: [
      named("blockCount", quantity("How many blocks (up to 1024)")),
      named("newestBlock", block),
      named("rewardPercentiles", {
        type: "array",
        maxItems: 100,
        items: { type: "number", minimum: 0, maximum: 100 },
      }),
    ],
    required: 3,
    example: ["0x4", "latest", [25, 75]],
  },
  {
    rpc: "eth_getBalance",
    name: "get-balance",
    group: "Accounts",
    summary: "The ETH (native) balance of an address, in wei.",
    description:
      "Returns the balance of `address` in wei, as hex, at `block` (the latest by default). For tokens, use `get-token-balances`.",
    params: [named("address", address("The account")), named("block", block)],
    required: 2,
    example: [WALLET, "latest"],
  },
  {
    rpc: "eth_getTransactionCount",
    name: "get-transaction-count",
    group: "Accounts",
    summary: "How many transactions an address has sent (its nonce).",
    description:
      "Returns the number of transactions sent from `address` at `block`, as hex.",
    params: [named("address", address("The account")), named("block", block)],
    required: 2,
    example: [WALLET, "latest"],
  },
  {
    rpc: "eth_getCode",
    name: "get-code",
    group: "Accounts",
    summary: "The code of a contract.",
    description:
      "Returns the code at `address`; `0x` is an account that is not a contract.",
    params: [named("address", address("The contract")), named("block", block)],
    required: 2,
    example: [USDC, "latest"],
  },
  {
    rpc: "eth_getStorageAt",
    name: "get-storage-at",
    group: "Accounts",
    summary: "The value in a storage slot of a contract.",
    description:
      "Returns the 32 bytes stored at `position` of the contract `address` at `block`.",
    params: [
      named("address", address("The contract")),
      named("position", quantity("The slot")),
      named("block", block),
    ],
    required: 3,
    example: [USDC, "0x0", "latest"],
  },
  {
    rpc: "eth_call",
    name: "call",
    group: "Contracts",
    summary:
      "Run a read of a contract and get what it returns, without a transaction.",
    description:
      "Executes a call to the contract `to` with `data` (the ABI-encoded function and arguments) against `block`, and returns its output as hex. Nothing is sent to the chain and nothing is changed.",
    params: [
      named("call", {
        type: "object",
        properties: callObject,
        required: ["to"],
      }),
      named("block", block),
    ],
    required: 2,
    example: [{ to: USDC, data: "0x18160ddd" }, "latest"],
  },
  {
    rpc: "eth_estimateGas",
    name: "estimate-gas",
    group: "Contracts",
    summary: "The gas that a transaction would use.",
    description:
      "Returns an estimate, as hex, of the gas that a transaction like this one would use. Nothing is sent.",
    params: [
      named("transaction", { type: "object", properties: callObject }),
      named("block", block),
    ],
    required: 1,
    example: [{ to: WALLET, value: "0x1" }],
  },
  {
    rpc: "eth_getLogs",
    name: "get-logs",
    group: "Contracts",
    summary: "The event logs that match a filter, over a range of blocks.",
    description:
      "Returns the logs of `address` (one contract or a list) with `topics`, from `fromBlock` to `toBlock`, or in one block with `blockHash`. A range that matches too many logs is refused: narrow the blocks or the address.",
    notes: [
      "A range of blocks has a limit on the logs it may return; page by narrower ranges.",
    ],
    params: [named("filter", { type: "object", properties: logFilter })],
    required: 1,
    example: [{ address: USDC, fromBlock: "0x1312d00", toBlock: "0x1312d0a" }],
  },
  {
    rpc: "eth_getBlockByNumber",
    name: "get-block-by-number",
    group: "Blocks",
    summary: "A block, by its number or a tag.",
    description:
      "Returns the block `block` (a number in hex or a tag) with its transactions as hashes, or in full when `fullTransactions` is true.",
    params: [
      named("block", block),
      named("fullTransactions", { type: "boolean" }),
    ],
    required: 2,
    example: ["latest", false],
  },
  {
    rpc: "eth_getBlockByHash",
    name: "get-block-by-hash",
    group: "Blocks",
    summary: "A block, by its hash.",
    description:
      "Returns the block with `hash`, its transactions as hashes or, with `fullTransactions`, in full.",
    params: [
      named("hash", hash("The block")),
      named("fullTransactions", { type: "boolean" }),
    ],
    required: 2,
    example: [
      "0x88e96d4537bea4d9c05d12549907b32561d3bf31f45aae734cdc119f13406cb6",
      false,
    ],
  },
  {
    rpc: "eth_getBlockTransactionCountByNumber",
    name: "get-block-transaction-count",
    group: "Blocks",
    summary: "How many transactions a block has.",
    description:
      "Returns the number of transactions in the block `block`, as hex.",
    params: [named("block", block)],
    required: 1,
    example: ["latest"],
  },
  {
    rpc: "eth_getBlockReceipts",
    name: "get-block-receipts",
    group: "Blocks",
    summary: "The receipts of every transaction in a block.",
    description:
      "Returns the receipt of each transaction of the block `block`, in order.",
    params: [named("block", block)],
    required: 1,
    example: ["latest"],
  },
  {
    rpc: "eth_getTransactionByHash",
    name: "get-transaction",
    group: "Transactions",
    summary: "A transaction, by its hash.",
    description:
      "Returns the transaction with `hash`: its sender, recipient, value, input, gas and, once mined, its block.",
    params: [named("hash", hash("The transaction"))],
    required: 1,
    example: [TX],
  },
  {
    rpc: "eth_getTransactionReceipt",
    name: "get-transaction-receipt",
    group: "Transactions",
    summary: "The receipt of a mined transaction: status, gas used and logs.",
    description:
      "Returns the receipt of the transaction with `hash`: whether it succeeded, the gas it used, its logs and the contract it created. Null for one that is not mined.",
    params: [named("hash", hash("The transaction"))],
    required: 1,
    example: [TX],
  },
  {
    rpc: "alchemy_getTokenBalances",
    name: "get-token-balances",
    group: "Tokens",
    summary: "The ERC-20 token balances of an address.",
    description:
      "Returns the balance of each ERC-20 token that `address` holds (`tokens` is `erc20`, the default, for every token it has held, or `DEFAULT_TOKENS` for the 100 most traded), or of the `contracts` named. For the same across chains, with prices, use `tokens-by-wallet`.",
    params: [
      named("address", address("The wallet")),
      named("tokens", {
        oneOf: [
          { enum: ["erc20", "DEFAULT_TOKENS"] },
          {
            type: "array",
            minItems: 1,
            maxItems: 1500,
            items: address("A token contract"),
          },
        ],
      }),
      named("options", {
        type: "object",
        properties: { pageKey: { type: "string", minLength: 1 } },
      }),
    ],
    required: 1,
    example: [WALLET, "erc20"],
  },
  {
    rpc: "alchemy_getTokenMetadata",
    name: "get-token-metadata",
    group: "Tokens",
    summary: "The name, symbol, decimals and logo of a token.",
    description: "Returns the metadata of the ERC-20 token at `contract`.",
    params: [named("contract", address("The token contract"))],
    required: 1,
    example: [USDC],
  },
  {
    rpc: "alchemy_getTokenAllowance",
    name: "get-token-allowance",
    group: "Tokens",
    summary: "How much of a token an owner has let a spender spend.",
    description:
      "Returns the allowance that `owner` has given `spender` of the token `contract`.",
    params: [
      named("allowance", {
        type: "object",
        properties: {
          contract: address("The token contract"),
          owner: address("The owner"),
          spender: address("The spender"),
        },
        required: ["contract", "owner", "spender"],
      }),
    ],
    required: 1,
    example: [{ contract: USDC, owner: WALLET, spender: USDC }],
  },
  {
    rpc: "alchemy_getAssetTransfers",
    name: "get-asset-transfers",
    group: "Transfers",
    summary:
      "The historical transfers of native coin, tokens and NFTs to or from an address.",
    description:
      "Returns the transfers in the `category` asked for (`external`, `internal`, `erc20`, `erc721`, `erc1155`, `specialnft`) that match `fromAddress`, `toAddress` and `contractAddresses`, between `fromBlock` and `toBlock`, a page at a time (`pageKey`). Give at least `fromAddress` or `toAddress`.",
    params: [
      named("filter", {
        type: "object",
        properties: transferFilter,
        required: ["category"],
      }),
    ],
    required: 1,
    example: [{ category: ["erc20"], fromAddress: WALLET, maxCount: "0x5" }],
  },
  {
    rpc: "alchemy_getTransactionReceipts",
    name: "get-transaction-receipts",
    group: "Transactions",
    summary: "The receipts of every transaction in a block, by number or hash.",
    description:
      "Returns the receipts of the block with `blockNumber` or `blockHash`.",
    params: [
      named("block", {
        type: "object",
        properties: {
          blockNumber: quantity("The block's number"),
          blockHash: hash("The block"),
        },
      }),
    ],
    required: 1,
    example: [{ blockNumber: "0x1312d00" }],
  },
];

function operation(chain: Chain, method: Method): OperationDefinition {
  return {
    name: `${chain.name}-${method.name}`,
    meta: {
      summary: `${method.summary} (${chain.title})`,
      description: method.description,
      ...(method.notes === undefined ? {} : { notes: method.notes }),
      group: `${chain.title}: ${method.group}`,
    },
    examples: [{ input: { body: jsonrpc(method.rpc, [...method.example]) } }],
    effect: "read",
    input: jsonrpcInput(method.rpc, {
      type: "array",
      ...(method.params.length === 0
        ? {}
        : { prefixItems: [...method.params] }),
      minItems: method.required,
      maxItems: method.params.length,
    }),
    request: {
      method: "POST",
      path: "/v2",
      baseUrl: `https://${chain.host}.g.alchemy.com`,
      jsonrpc: { method: method.rpc },
    },
  };
}

export const rpcOperations: OperationDefinition[] = CHAINS.flatMap((chain) =>
  METHODS.map((method) => operation(chain, method)),
);
