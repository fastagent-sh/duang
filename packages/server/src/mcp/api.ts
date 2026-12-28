import { Hono } from "hono";
import type { McpEndpoint } from "./endpoint";
import {
  type ResourceMetadata,
  resourceMetadataPath,
} from "./resource-metadata";

/**
 * `/mcp` is the MCP server: the tools are the discovery and call endpoints of the API, asked for as
 * the credential that connected. Every method and every path under it is the endpoint's to answer.
 * Beside it is the document a client without access reads to learn whom to ask for it.
 */
export function mcpRoutes(
  endpoint: McpEndpoint,
  metadata: ResourceMetadata,
): Hono {
  const app = new Hono();
  app.all("/mcp", (context) => endpoint.fetch(context.req.raw));
  app.get(resourceMetadataPath(metadata.resource), (context) =>
    context.json(metadata),
  );
  return app;
}
