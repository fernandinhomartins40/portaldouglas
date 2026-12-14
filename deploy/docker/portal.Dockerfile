# syntax=docker/dockerfile:1
# =============================================================================
# Portal Douglas: site público (Next.js em modo standalone).
#   docker build -f deploy/docker/portal.Dockerfile -t pd-portal .
#
# Contexto de build: RAIZ do monorepo. O que o apps/portal precisa ter (A3):
#   package.json com nome @pd/portal e `build` = `next build`;
#   next.config com output: 'standalone' e
#     outputFileTracingRoot: path.join(__dirname, '../../')   (raiz do monorepo),
#   assim o server.js sai em .next/standalone/apps/portal/server.js;
#   nenhuma página buscando a API durante o build (a API não existe no CI):
#   use ISR/dinâmico (revalidate) em vez de geração estática no build.
# Ignore deste Dockerfile: deploy/docker/portal.Dockerfile.dockerignore
# =============================================================================

ARG NODE_IMAGE=node:22-bookworm-slim

FROM ${NODE_IMAGE} AS base
ENV PNPM_HOME=/pnpm \
    COREPACK_HOME=/opt/corepack \
    COREPACK_ENABLE_DOWNLOAD_PROMPT=0 \
    NEXT_TELEMETRY_DISABLED=1 \
    CI=1
ENV PATH=${PNPM_HOME}:${PATH}
RUN corepack enable && mkdir -p "${COREPACK_HOME}" "${PNPM_HOME}"
WORKDIR /app

# -----------------------------------------------------------------------------
FROM base AS prune
RUN --mount=type=cache,id=npm,target=/root/.npm npm install -g turbo@2
COPY . .
# O painel da redação (Vite, estático) vai junto e é servido pelo portal em /painel/.
RUN turbo prune @pd/portal @pd/painel --docker \
 && for f in .npmrc tsconfig.base.json tsconfig.json vitest.shared.ts; do \
      if [ -f "$f" ]; then cp "$f" out/json/ && cp "$f" out/full/; fi; \
    done

# -----------------------------------------------------------------------------
FROM base AS build
COPY --from=prune /app/out/json/ ./
COPY --from=prune /app/out/pnpm-lock.yaml ./pnpm-lock.yaml
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store \
    pnpm install --frozen-lockfile --store-dir /pnpm/store
COPY --from=prune /app/out/full/ ./
# Endereço público (não é segredo): entra no HTML de SEO/Open Graph no build.
ARG NEXT_PUBLIC_SITE_URL=https://portaldouglas.com
ENV NEXT_PUBLIC_SITE_URL=${NEXT_PUBLIC_SITE_URL}
RUN pnpm turbo run build --filter=@pd/portal... --filter=@pd/painel... \
 && test -f apps/portal/.next/standalone/apps/portal/server.js \
 && test -f apps/painel/dist/index.html \
 && mkdir -p apps/portal/public \
 && rm -rf apps/portal/public/painel && cp -r apps/painel/dist apps/portal/public/painel

# -----------------------------------------------------------------------------
FROM ${NODE_IMAGE} AS runtime
LABEL br.com.portaldouglas.projeto="portaldouglas" \
      org.opencontainers.image.title="portaldouglas-portal"
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    TZ=America/Sao_Paulo \
    HOSTNAME=0.0.0.0 \
    PORT=3001
WORKDIR /app
# O standalone já traz só os node_modules usados em runtime.
COPY --from=build --chown=node:node /app/apps/portal/.next/standalone ./
COPY --from=build --chown=node:node /app/apps/portal/.next/static ./apps/portal/.next/static
COPY --from=build --chown=node:node /app/apps/portal/public ./apps/portal/public
USER node
EXPOSE 3001
ARG APP_VERSION=desenvolvimento
ENV APP_VERSION=${APP_VERSION}
CMD ["node", "apps/portal/server.js"]
