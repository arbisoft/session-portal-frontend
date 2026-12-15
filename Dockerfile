# syntax=docker/dockerfile:1
# Stage 1: Install dependencies
FROM node:22.14.0-alpine AS deps

WORKDIR /app

# Copy only dependency files (better caching)
COPY package.json package-lock.json ./

RUN npm ci --prefer-offline --no-audit --progress=false

# Stage 2: Build the Next.js app
FROM node:22.14.0-alpine AS builder

ARG NEXT_PUBLIC_WATCH_PROGRESS_ENABLED=0
ARG NEXT_PUBLIC_API_ORIGIN
ARG NEXT_PUBLIC_CLIENT_ID
ARG NEXT_PUBLIC_GTM_ID
ARG NEXT_PUBLIC_HOTJAR_ID
ARG NEXT_PUBLIC_IMAGE_HOSTS
ARG NEXT_PUBLIC_SENTRY_DSN
ARG SENTRY_ORG
ARG SENTRY_PROJECT

ENV NEXT_PUBLIC_WATCH_PROGRESS_ENABLED=${NEXT_PUBLIC_WATCH_PROGRESS_ENABLED}
ENV NEXT_PUBLIC_API_ORIGIN=${NEXT_PUBLIC_API_ORIGIN}
ENV NEXT_PUBLIC_CLIENT_ID=${NEXT_PUBLIC_CLIENT_ID}
ENV NEXT_PUBLIC_GTM_ID=${NEXT_PUBLIC_GTM_ID}
ENV NEXT_PUBLIC_HOTJAR_ID=${NEXT_PUBLIC_HOTJAR_ID}
ENV NEXT_PUBLIC_IMAGE_HOSTS=${NEXT_PUBLIC_IMAGE_HOSTS}
ENV NEXT_PUBLIC_SENTRY_DSN=${NEXT_PUBLIC_SENTRY_DSN}
ENV SENTRY_ORG=${SENTRY_ORG}
ENV SENTRY_PROJECT=${SENTRY_PROJECT}

WORKDIR /app

# Reuse cached node_modules
COPY --from=deps /app/node_modules ./node_modules

# Copy application source
COPY . .

RUN --mount=type=secret,id=sentry_auth,required=false \
    SENTRY_AUTH_TOKEN="$(cat /run/secrets/sentry_auth 2>/dev/null || true)" npm run build

# Stage 3: Lightweight runtime image
FROM node:22.14.0-alpine AS runner

ARG UID=1001
ARG GID=1001

RUN addgroup -g $GID app && adduser -u $UID -G app -D -s /bin/false app

WORKDIR /app

ENV NODE_ENV=production \
    PORT=4200 \
    HOSTNAME=0.0.0.0 \
    NEXT_TELEMETRY_DISABLED=1

# Copy standalone output
COPY --from=builder /app/.next/standalone ./
COPY --from=builder /app/.next/static ./.next/static
COPY --from=builder /app/public ./public

RUN chown -R app:app /app
USER app

EXPOSE 4200

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD wget -qO- http://127.0.0.1:4200/api/health || exit 1

CMD ["node", "server.js"]
