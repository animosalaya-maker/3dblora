# syntax=docker/dockerfile:1
# Slim production image: Next.js standalone output + a minimal Prisma CLI for migrations.

FROM node:20-bookworm-slim AS base
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates \
    && rm -rf /var/lib/apt/lists/*

FROM base AS deps
RUN apt-get update && apt-get install -y --no-install-recommends python3 make g++ \
    && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json ./
COPY prisma ./prisma
RUN npm ci

FROM base AS builder
COPY --from=deps /app/node_modules ./node_modules
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
RUN npx prisma generate
RUN npm run build
# Bundle the first-admin script so it runs with plain Node in production (no tsx needed).
RUN npx esbuild scripts/promote-admin.ts --bundle --platform=node --target=node20 \
    --external:@prisma/client --external:.prisma --outfile=dist-scripts/promote-admin.cjs

# Minimal, pinned Prisma CLI used only for `prisma migrate deploy` at container start.
FROM base AS migrator
WORKDIR /migrate
COPY package.json /tmp/app-package.json
COPY --from=deps /app/node_modules/prisma/package.json /tmp/prisma-package.json
RUN node -e "const app=require('/tmp/app-package.json');const v=require('/tmp/prisma-package.json').version;require('fs').writeFileSync('package.json',JSON.stringify({name:'belora-migrate',private:true,dependencies:{prisma:v},overrides:app.overrides||{}}))" \
    && npm install --omit=dev --no-audit --no-fund \
    && npm cache clean --force

FROM base AS runner
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV PORT=3000
ENV HOSTNAME=0.0.0.0
COPY --from=builder /app/.next/standalone ./
COPY --from=builder /app/.next/static ./.next/static
COPY --from=builder /app/public/fonts ./public/fonts
# Make sure the generated Prisma client and its query engine are present even if file tracing misses them.
COPY --from=builder /app/node_modules/.prisma ./node_modules/.prisma
COPY --from=builder /app/node_modules/@prisma/client ./node_modules/@prisma/client
COPY --from=builder /app/prisma ./prisma
COPY --from=builder /app/scripts/healthcheck.mjs ./scripts/healthcheck.mjs
COPY --from=builder /app/dist-scripts ./dist-scripts
COPY --from=migrator /migrate/node_modules /migrate/node_modules
EXPOSE 3000
CMD ["sh", "-c", "node /migrate/node_modules/prisma/build/index.js migrate deploy --schema prisma/schema.prisma && node server.js"]
