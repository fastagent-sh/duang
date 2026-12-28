# Build from the repository root:
#   docker build -f apps/host/Dockerfile -t duang .

FROM node:26-slim AS build
RUN npm install --global bun@1.4.4
WORKDIR /repo
COPY . .
RUN bun install --frozen-lockfile
RUN bun run --cwd apps/host build

# The bundle holds the API and MCP server plus its migrations; the web SSR app runs in its own container.
FROM node:26-slim
WORKDIR /app
COPY --from=build /repo/apps/host/dist ./
RUN mkdir /data && chown node:node /data
USER node
ENV DATA_DIR=/data PORT=3000
VOLUME /data
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:' + process.env.PORT + '/healthz').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
CMD ["node", "--enable-source-maps", "host.mjs"]
