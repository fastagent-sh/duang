// What an MCP client's metadata document is fetched with: a name resolved once, to a public
// address only, with that address used and no redirect followed.
export { fetchClientMetadataResource } from "@better-auth/cimd/node";
export { clientAddress } from "./client-address";
export {
  type Connections,
  databaseAnswers,
  type MigrationSpec,
  openConnections,
} from "./database";
export {
  isPrivateAddress,
  PrivateDestinationError,
  publicFetch,
} from "./outbound";
export { directoryResults } from "./results";
export { isServerPath, webProxy } from "./web-proxy";
