FROM node:22-alpine@sha256:4e5e4d771c83a7427bf92fa7706b43a3bb0e0374ff2583319a4af2e46e05e694 AS base
WORKDIR /app

FROM base AS dependencies
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund

FROM base
RUN mkdir /data && chown node:node /data && chmod 700 /data && echo '{"type":"module"}' > package.json
COPY --from=dependencies /app/node_modules/zod ./node_modules/zod
COPY src/pool-server.js src/community-pool.js src/community-protocol.js src/repository-url.js ./src/
COPY public/pool.html public/pool.js public/community-list.js public/community-checks.js public/community.css public/style.css ./public/
COPY public/install.html public/install.js public/home.css ./public/
COPY dist/workbench/ ./downloads/
USER node
ENV POOL_HOME=/data POOL_HOST=0.0.0.0 POOL_RELEASE_DIR=/app/downloads
CMD ["node", "src/pool-server.js"]
