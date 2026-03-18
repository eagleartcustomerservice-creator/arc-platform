# ─────────────────────────────────────────────────────────────
# ARC-Core Platform — Multi-stage Dockerfile
#
# Build:  docker build -t arc-core .
# Run:    docker run -p 3000:3000 arc-core
#
# For frontend portals, see web/ directory —
# each portal is a separate Next.js app with its own build.
# ─────────────────────────────────────────────────────────────

# ---- Stage 1: Build ----
FROM node:22-slim AS builder

WORKDIR /app

# Install build dependencies
RUN apt-get update && apt-get install -y --no-install-recommends \
    python3 \
    make \
    g++ \
    && rm -rf /var/lib/apt/lists/*

# Copy package files first for layer caching
COPY package.json package-lock.json* ./

# Install all dependencies (including devDependencies for build)
RUN npm ci

# Copy source
COPY tsconfig.app.json ./
COPY src/ ./src/
COPY db/ ./db/
COPY scripts/ ./scripts/

# Build TypeScript
RUN npm run build:app

# ---- Stage 2: Production ----
FROM node:22-slim AS production

WORKDIR /app

# Create non-root user
RUN groupadd -g 1001 arc && useradd -u 1001 -g arc -m arc

# Install runtime tools required by backup scripts (sqlite3 CLI)
RUN apt-get update && apt-get install -y --no-install-recommends \
    sqlite3 \
    wget \
    && rm -rf /var/lib/apt/lists/*

# Install production dependencies only
COPY package.json package-lock.json* ./
RUN npm ci --omit=dev && npm cache clean --force

# Copy built output
COPY --from=builder /app/dist-app/ ./dist-app/

# Copy migrations
COPY db/migrations/ ./db/migrations/

# Copy scripts
COPY scripts/ ./scripts/

# Create data directories
RUN mkdir -p public data/lake data/media && chown -R arc:arc /app

# Switch to non-root user
USER arc

# Environment defaults
ENV NODE_ENV=production \
    PORT=3000 \
    HOST=0.0.0.0 \
    MEDIA_STORAGE_ROOT=./data/media \
    MEDIA_STORAGE_PROVIDER=filesystem \
    QUEUE_PROVIDER=local \
    DATABASE_PROVIDER=sqlite \
    LOG_LEVEL=info

# Health check
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget --no-verbose --tries=1 --spider http://127.0.0.1:3000/health/live || exit 1

EXPOSE 3000

CMD ["node", "dist-app/server.js"]
