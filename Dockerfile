# Tapestry in one container (spec/deployment.md): the gateway, serving the built page from the same origin.
# Built from the repository's root, so the workspaces resolve as one install.

# Build the page to call the gateway over HTTP.
FROM node:22-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY packages/platform/package.json packages/platform/
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run build:web -w @tapestry/platform

# Run the gateway with production dependencies only.
FROM node:22-slim
ENV NODE_ENV=production \
    LSH_STATIC_DIR=/app/packages/platform/dist \
    LSH_GATEWAY_JOURNAL=/tmp/lsh/journal.jsonl
WORKDIR /app
COPY package.json package-lock.json ./
COPY packages/platform/package.json packages/platform/
RUN npm ci --omit=dev -w @tapestry/platform --no-audit --no-fund && npm cache clean --force
COPY packages/platform/tsconfig.json packages/platform/
COPY packages/platform/src packages/platform/src
COPY packages/platform/ontology packages/platform/ontology
COPY packages/platform/data packages/platform/data
COPY --from=build /app/packages/platform/dist packages/platform/dist
RUN mkdir -p /tmp/lsh && chown -R node:node /tmp/lsh
USER node
WORKDIR /app/packages/platform
EXPOSE 8080
CMD ["npx", "tsx", "src/gateway/main.ts"]
