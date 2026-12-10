# The NestJS app packaged as a Lambda container image.
#
# The AWS Lambda Web Adapter (https://github.com/awslabs/aws-lambda-web-adapter)
# runs as a Lambda extension. It converts Lambda/API Gateway events into plain
# HTTP requests to localhost:$PORT. Nest runs as a normal HTTP server: no
# Lambda handler and no code changes. The same image also runs locally with
# `docker run -p 8080:8080`.
#
# Node 24 ships npm 11. npm 10.9 (bundled with Node 22) crashes resolving this
# project's Vite/Vitest peer dependencies.

ARG NODE_IMAGE=public.ecr.aws/docker/library/node:24-slim

# ---------- build ----------
FROM ${NODE_IMAGE} AS build
WORKDIR /app

COPY package.json package-lock.json ./
# --ignore-scripts: the only install scripts are Prisma's migration engine
# download, and this image doesn't run migrations (CI does).
RUN npm ci --ignore-scripts

COPY . .
RUN npx prisma generate \
 && npm run build \
 && npm prune --omit=dev --ignore-scripts

# ---------- runtime ----------
FROM ${NODE_IMAGE}

# Install Debian security fixes the base image doesn't have yet, and remove
# npm/corepack: the runtime only needs `node`, and npm's bundled packages
# (e.g. tar) are a common source of CVEs.
RUN apt-get update \
 && apt-get upgrade -y --no-install-recommends \
 && rm -rf /var/lib/apt/lists/* \
 && rm -rf /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/corepack \
           /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack

# Lambda Web Adapter as a Lambda extension. Pin the version so builds are reproducible.
COPY --from=public.ecr.aws/awsguru/aws-lambda-adapter:1.1.0 /lambda-adapter /opt/extensions/lambda-adapter

WORKDIR /app
ENV NODE_ENV=production \
    PORT=8080 \
    AWS_LWA_PORT=8080 \
    AWS_LWA_READINESS_CHECK_PATH=/health

COPY --from=build /app/package.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist

# Lambda runs the container as a non-root user anyway; run as non-root locally too.
USER node
EXPOSE 8080
CMD ["node", "dist/main.js"]
