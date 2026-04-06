# ─────────────────────────────────────────────────────────────────
# ARC Docs Portal
#
# Must be built from the repo root so both web/docs and docs/manual
# are in the build context:
#
#   docker build -f web/docs/Dockerfile -t arc-docs .
# ─────────────────────────────────────────────────────────────────

# ── Stage 1: Build ───────────────────────────────────────────────
FROM node:22-alpine AS builder

WORKDIR /app

# Web workspace root (deps + shared)
COPY web/package.json web/package-lock.json* ./
COPY web/tsconfig.base.json ./
COPY web/shared/ ./shared/

# Docs portal source
COPY web/docs/ ./docs/

# Manual content — placed alongside the portal so DOCS_MANUAL_DIR
# can resolve it as a sibling directory inside the image
COPY docs/manual/ ./manual/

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
