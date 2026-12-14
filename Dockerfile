# syntax=docker/dockerfile:1

# Both stages use node:22-bookworm-slim pinned by digest; Dependabot proposes updates to both.
FROM node:22-bookworm-slim@sha256:be979e5523c76fa4d5ca4ebd3099078f220aa47ec39c48ad5b5df9314debd6eb AS build
WORKDIR /src
RUN npm install --global pnpm@12.21.0
COPY . .
RUN pnpm install --frozen-lockfile \
 && pnpm build \
 && pnpm --filter @clonaar/server deploy --prod /app \
 && cd /app/node_modules/.pnpm/better-sqlite3@*/node_modules/better-sqlite3 \
 && rm -rf deps src \
 && find prebuilds -mindepth 1 -maxdepth 1 ! -name 'linux-*' ! -name 'linuxmusl-*' -exec rm -rf {} +

FROM node:22-bookworm-slim@sha256:be979e5523c76fa4d5ca4ebd3099078f220aa47ec39c48ad5b5df9314debd6eb
LABEL org.opencontainers.image.title="Clonaar Memory" \
      org.opencontainers.image.description="Lets people's AI assistants ask about each other and hear only what each person chose to share." \
      org.opencontainers.image.source="https://github.com/sowmithreddy-th/clonaar-memory" \
      org.opencontainers.image.licenses="AGPL-3.0-only"
ENV NODE_ENV=production \
    CLONAAR_HOST=0.0.0.0 \
    CLONAAR_PORT=8080 \
    CLONAAR_DATABASE=/data/clonaar-memory.db
WORKDIR /app
COPY --from=build --chown=node:node /app ./
RUN mkdir /data && chown node:node /data
USER node
VOLUME ["/data"]
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:'+process.env.CLONAAR_PORT+'/healthz').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"]
ENTRYPOINT ["node", "dist/main.js"]
