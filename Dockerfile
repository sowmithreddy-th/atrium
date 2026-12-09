# syntax=docker/dockerfile:1

# Both stages use node:22-bookworm-slim pinned by digest; Dependabot proposes updates to both.
FROM node:26-bookworm-slim@sha256:c54438ba7af5c051f986abcbd084d07111a0c442343f3c27941806a4dddcb57c AS build
WORKDIR /src
RUN npm install --global pnpm@12.21.0
COPY . .
RUN pnpm install --frozen-lockfile \
 && pnpm build \
 && pnpm --filter @atrium-ai/server deploy --prod /app \
 && cd /app/node_modules/.pnpm/better-sqlite3@*/node_modules/better-sqlite3 \
 && rm -rf deps src \
 && find prebuilds -mindepth 1 -maxdepth 1 ! -name 'linux-*' ! -name 'linuxmusl-*' -exec rm -rf {} +

FROM node:26-bookworm-slim@sha256:c54438ba7af5c051f986abcbd084d07111a0c442343f3c27941806a4dddcb57c
LABEL org.opencontainers.image.title="Atrium" \
      org.opencontainers.image.description="Lets people's AI assistants ask about each other and hear only what each person chose to share." \
      org.opencontainers.image.source="https://github.com/sowmithreddy-th/atrium" \
      org.opencontainers.image.licenses="AGPL-3.0-only"
ENV NODE_ENV=production \
    ATRIUM_HOST=0.0.0.0 \
    ATRIUM_PORT=8080 \
    ATRIUM_DATABASE=/data/atrium.db
WORKDIR /app
COPY --from=build --chown=node:node /app ./
RUN mkdir /data && chown node:node /data
USER node
VOLUME ["/data"]
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:'+process.env.ATRIUM_PORT+'/healthz').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"]
ENTRYPOINT ["node", "dist/main.js"]
