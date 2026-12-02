# syntax=docker/dockerfile:1
ARG NODE_IMAGE=node:24-bookworm-slim@sha256:01d566e8d94d8c619591d78652babfccd3c6992a3dffa9ed5ab39e11cf6c70e9

FROM ${NODE_IMAGE} AS dependencies
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts --no-audit --no-fund

FROM dependencies AS build
COPY tsconfig.json tsconfig.build.json ./
COPY src ./src
RUN npm run build

FROM build AS test
COPY tests ./tests
COPY public ./public
COPY vitest.config.ts vitest.integration.config.ts vitest.benchmark.config.ts playwright.config.ts ./
COPY docs/buscaweb-source-snapshot.json ./docs/buscaweb-source-snapshot.json
RUN npm run typecheck && npm test

FROM dependencies AS production-dependencies
RUN npm prune --omit=dev --ignore-scripts --no-audit --no-fund

FROM ${NODE_IMAGE} AS runtime
WORKDIR /app
ENV NODE_ENV=production HOST=0.0.0.0 PORT=3000
COPY --from=production-dependencies --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/dist ./dist
COPY --chown=node:node package.json package-lock.json ./
COPY --chown=node:node public ./public
COPY --chown=node:node docs/buscaweb-source-snapshot.json ./docs/buscaweb-source-snapshot.json
COPY --chown=node:node tests/fixtures/inpi ./tests/fixtures/inpi
RUN mkdir -p /app/artifacts/skill && chown -R node:node /app/artifacts
USER node
EXPOSE 3000
CMD ["node", "dist/local-ui/start-local-ui.js"]
