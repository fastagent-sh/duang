# Build from the repository root:
#   docker build -f apps/web/Dockerfile -t duang-web .

FROM node:26-slim AS build
RUN npm install --global bun@1.4.4
WORKDIR /repo
COPY . .
RUN bun install --frozen-lockfile
RUN bun run --cwd apps/web build

FROM node:26-slim
WORKDIR /app/apps/web
COPY --from=build /repo/node_modules /app/node_modules
COPY --from=build /repo/apps/web/node_modules ./node_modules
COPY --from=build /repo/apps/web/package.json ./package.json
COPY --from=build /repo/apps/web/dist ./dist
COPY --from=build /repo/apps/web/scripts/serve.mjs ./scripts/serve.mjs
USER node
ENV PORT=3001
EXPOSE 3001
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:' + process.env.PORT + '/healthz').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
CMD ["node", "scripts/serve.mjs"]
