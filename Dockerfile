# Tapestry in one container (spec/deployment.md): the gateway, serving the built page from the same origin.
# Built from the repository's root, so the workspaces resolve as one install.

# Build the page to call the gateway over HTTP.
FROM node:22-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY packages/core/package.json packages/core/
COPY packs/patternfly/package.json packs/patternfly/
COPY apps/app/package.json apps/app/
COPY adapters/anthropic/package.json adapters/anthropic/
COPY templates/life-sciences/package.json templates/life-sciences/
COPY apps/server/package.json apps/server/
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run build:web -w @tapestry/app

# Run the gateway with production dependencies only.
FROM node:22-slim
ENV NODE_ENV=production \
    LSH_STATIC_DIR=/app/apps/app/dist \
    LSH_GATEWAY_JOURNAL=/tmp/lsh/journal.jsonl
WORKDIR /app
COPY package.json package-lock.json ./
COPY packages/core/package.json packages/core/
COPY packs/patternfly/package.json packs/patternfly/
COPY apps/app/package.json apps/app/
COPY adapters/anthropic/package.json adapters/anthropic/
COPY templates/life-sciences/package.json templates/life-sciences/
COPY apps/server/package.json apps/server/
RUN npm ci --omit=dev -w @tapestry/server --no-audit --no-fund && npm cache clean --force
COPY packages/core/src packages/core/src
COPY packages/core/ontology packages/core/ontology
COPY adapters/anthropic/src adapters/anthropic/src
COPY templates/life-sciences/index.ts templates/life-sciences/
COPY templates/life-sciences/ontology templates/life-sciences/ontology
COPY templates/life-sciences/data templates/life-sciences/data
COPY apps/server/main.ts apps/server/
COPY --from=build /app/apps/app/dist apps/app/dist
RUN mkdir -p /tmp/lsh && chown -R node:node /tmp/lsh
USER node
WORKDIR /app/apps/server
EXPOSE 8080
CMD ["npx", "tsx", "main.ts"]
