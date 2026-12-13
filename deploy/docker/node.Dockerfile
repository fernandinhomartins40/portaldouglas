# syntax=docker/dockerfile:1
# =============================================================================
# Portal Douglas: imagem da API e do worker (mesmo Dockerfile, ARG APP).
#   docker build -f deploy/docker/node.Dockerfile --build-arg APP=api    -t pd-api .
#   docker build -f deploy/docker/node.Dockerfile --build-arg APP=worker -t pd-worker .
# A imagem da api também roda as migrações Drizzle (serviço `migrate` do compose).
#
# Contexto de build: RAIZ do monorepo. O que precisa existir na raiz (A1):
#   package.json com "packageManager": "pnpm@10.x", pnpm-lock.yaml,
#   pnpm-workspace.yaml, turbo.json (tarefa `build`), tsconfig.base.json;
#   apps/<APP>/package.json com nome @pd/<APP> e `build` gerando dist/index.js;
#   packages/db com o script `migrate` (Drizzle) e o que a api/worker importam
#   já compilado pelo `build` do turbo.
# Ignore deste Dockerfile: deploy/docker/node.Dockerfile.dockerignore
#
# Estágios: base (Node 22 + pnpm via corepack) -> prune (turbo prune --docker)
#           -> build (install congelado + turbo build) -> runtime (usuário node)
# =============================================================================

ARG NODE_IMAGE=node:22-bookworm-slim

FROM ${NODE_IMAGE} AS base
ENV PNPM_HOME=/pnpm \
    COREPACK_HOME=/opt/corepack \
    COREPACK_ENABLE_DOWNLOAD_PROMPT=0 \
    TZ=America/Sao_Paulo \
    CI=1
ENV PATH=${PNPM_HOME}:${PATH}
RUN corepack enable \
 && mkdir -p "${COREPACK_HOME}" "${PNPM_HOME}" \
 && chmod 0777 "${COREPACK_HOME}"
WORKDIR /app

# -----------------------------------------------------------------------------
FROM base AS prune
ARG APP=api
RUN --mount=type=cache,id=npm,target=/root/.npm npm install -g turbo@2
COPY . .
# Sempre leva o @pd/db junto: a imagem da api roda as migrações.
RUN turbo prune "@pd/${APP}" @pd/db --docker \
 && for f in .npmrc tsconfig.base.json tsconfig.json; do \
      if [ -f "$f" ]; then cp "$f" out/json/ && cp "$f" out/full/; fi; \
    done

# -----------------------------------------------------------------------------
FROM base AS build
ARG APP=api
COPY --from=prune /app/out/json/ ./
COPY --from=prune /app/out/pnpm-lock.yaml ./pnpm-lock.yaml
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store \
    pnpm install --frozen-lockfile --store-dir /pnpm/store
COPY --from=prune /app/out/full/ ./
RUN pnpm turbo run build --filter="@pd/${APP}..." --filter="@pd/db..." \
 && test -f "apps/${APP}/dist/index.js"

# -----------------------------------------------------------------------------
FROM base AS runtime
ARG APP=api
LABEL br.com.portaldouglas.projeto="portaldouglas" \
      org.opencontainers.image.title="portaldouglas-${APP}"
RUN apt-get update \
 && apt-get install -y --no-install-recommends ca-certificates tzdata \
 && rm -rf /var/lib/apt/lists/*
ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=3000 \
    APP_ENTRY=apps/${APP}/dist/index.js
# Workspace podado inteiro (com devDependencies): o `migrate` usa o drizzle-kit
# e o pnpm. shortcut: imagem maior que um `pnpm deploy --prod`; trocar se o tamanho pesar no pull.
COPY --from=build --chown=node:node /app /app
# Aquece o corepack: o pnpm funciona sem rede em runtime.
RUN pnpm --version >/dev/null && chown -R node:node "${COREPACK_HOME}"
USER node
WORKDIR /app
EXPOSE 3000
# No fim para não invalidar o cache das camadas acima a cada commit.
ARG APP_VERSION=desenvolvimento
ENV APP_VERSION=${APP_VERSION}
CMD ["sh", "-c", "exec node \"$APP_ENTRY\""]
