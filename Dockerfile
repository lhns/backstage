# Multi-stage build, see https://backstage.io/docs/deployment/docker
# Build context is the repository root. Config files app-config*.yaml are
# baked in; a deployment adds its own with an extra `--config <path>` argument.

# Stage 1: package.json skeleton, so the dependency layer only depends on manifests.
FROM node:24-trixie-slim@sha256:dba4ec110a0d6a2f5c030319586a231e634325e344b80577e25f9cbf303aa6f7 AS packages

WORKDIR /app
COPY package.json yarn.lock backstage.json .yarnrc.yml ./
COPY .yarn ./.yarn
COPY packages packages
COPY plugins plugins

RUN find packages \! -name "package.json" -mindepth 2 -maxdepth 2 -exec rm -rf {} \+

# Stage 2: install, type-check and build the backend bundle.
FROM node:24-trixie-slim@sha256:dba4ec110a0d6a2f5c030319586a231e634325e344b80577e25f9cbf303aa6f7 AS build

# Toolchain for native modules that have no prebuilt binary.
RUN apt-get update && \
    apt-get install -y --no-install-recommends python3 g++ make && \
    rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY --from=packages /app .
RUN yarn install --immutable

COPY . .
RUN yarn tsc
RUN yarn build:backend

# Stage 3: runtime with production dependencies of the backend only.
FROM node:24-trixie-slim@sha256:dba4ec110a0d6a2f5c030319586a231e634325e344b80577e25f9cbf303aa6f7

ENV NODE_ENV=production

# mkdocs for TechDocs' local generator, installed from the hash-locked requirements.
# Trixie's Python is externally managed, hence the venv.
RUN apt-get update && \
    apt-get install -y --no-install-recommends python3 python3-venv && \
    rm -rf /var/lib/apt/lists/*
COPY techdocs/requirements.txt /opt/techdocs/requirements.txt
RUN python3 -m venv /opt/techdocs/venv && \
    /opt/techdocs/venv/bin/pip install --no-cache-dir --require-hashes -r /opt/techdocs/requirements.txt
ENV PATH=/opt/techdocs/venv/bin:$PATH

WORKDIR /app
RUN chown node:node /app
USER node

COPY --from=build --chown=node:node /app/.yarn ./.yarn
COPY --from=build --chown=node:node /app/.yarnrc.yml /app/backstage.json ./
COPY --from=build --chown=node:node /app/yarn.lock /app/package.json /app/packages/backend/dist/skeleton.tar.gz ./
RUN tar xzf skeleton.tar.gz && rm skeleton.tar.gz

RUN yarn workspaces focus --all --production && rm -rf "$(yarn cache clean)"

COPY --from=build --chown=node:node /app/packages/backend/dist/bundle.tar.gz ./
RUN tar xzf bundle.tar.gz && rm bundle.tar.gz
COPY --chown=node:node app-config*.yaml ./

EXPOSE 7007
CMD ["node", "packages/backend", "--config", "app-config.yaml", "--config", "app-config.production.yaml"]
