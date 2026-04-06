# ─────────────────────────────────────────────────────────────────
# ARC Docs Portal
#
# Build context: web/  (same as Dockerfile.portal)
# Manual content injected via a named BuildKit context:
#
#   docker build \
#     -f web/docs/Dockerfile \
#     --build-context manual=docs/manual \
#     web/
# ─────────────────────────────────────────────────────────────────

# ── Stage 1: Build ───────────────────────────────────────────────
FROM node:22-alpine AS builder

WORKDIR /app

# Web workspace root (same layout as Dockerfile.portal)
COPY package.json package-lock.json* ./
COPY tsconfig.base.json ./
COPY shared/ ./shared/
COPY docs/ ./docs/

# Manual content from named build context (docs/manual/)
COPY --from=manual . ./manual/

RUN npm ci

WORKDIR /app/docs

ENV DOCS_MANUAL_DIR=/app/manual
RUN npx next build

# ── Stage 2: Production ──────────────────────────────────────────
FROM node:22-alpine AS production

WORKDIR /app

RUN addgroup -g 1001 arc && adduser -u 1001 -G arc -D arc

COPY --from=builder /app/docs/.next/standalone ./
COPY --from=builder /app/docs/.next/static ./docs/.next/static
COPY --from=builder /app/manual/ ./manual/

RUN chown -R arc:arc /app

USER arc

WORKDIR /app/docs

ENV NODE_ENV=production \
    PORT=4500 \
    HOSTNAME=0.0.0.0 \
    DOCS_MANUAL_DIR=/app/manual

EXPOSE 4500

CMD ["node", "server.js"]
