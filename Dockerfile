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

# Parts library: FreeCAD Parts Library (CC-BY 3.0) and KiCad 3D models (CC-BY-SA 4.0) at pinned commits, STEP files only,
# compressed and indexed. Its inputs never change between deploys, so Docker reuses this layer from the build cache.
FROM node:20-bookworm-slim AS parts
RUN apt-get update && apt-get install -y --no-install-recommends git ca-certificates && rm -rf /var/lib/apt/lists/*
ARG PARTS_LIBRARY_COMMIT=abe9eaf5243196137c68b25dda740b30dae6a423
ARG KICAD_3D_COMMIT=b8b3cfdfad88ba66f21002b3de51dc6f7d55ba5a
WORKDIR /src/freecad
RUN git init -q . && git remote add origin https://github.com/FreeCAD/FreeCAD-library.git \
    && git fetch -q --depth 1 --filter=blob:none origin "$PARTS_LIBRARY_COMMIT" \
    && git sparse-checkout set --no-cone '/**/*.step' '/**/*.stp' '/**/*.STEP' '/**/*.STP' '/LICENSE*' \
    && git checkout -q FETCH_HEAD
WORKDIR /src/kicad
RUN git init -q . && git remote add origin https://github.com/KiCad/kicad-packages3D.git \
    && git fetch -q --depth 1 --filter=blob:none origin "$KICAD_3D_COMMIT" \
    && git sparse-checkout set --no-cone '/*.3dshapes/*.step' '/LICENSE.md' '/CREDITS.md' '!/Connector_PinHeader_*/*' '!/Connector_PinSocket_*/*' \
    && git checkout -q FETCH_HEAD
COPY scripts/build-parts-library.mjs /build-parts-library.mjs
RUN node /build-parts-library.mjs /parts --freecad /src/freecad --kicad /src/kicad

# DWG import: GNU LibreDWG (GPL-3.0) dwg2dxf converter, built from the pinned release tarball and run by the
# server as separate programs (lib/dwg-convert.ts). Waits for the parts stage so heavy steps never overlap on the server.
FROM node:20-bookworm-slim AS dwgtools
COPY --from=parts /parts/index.json /tmp/parts-ready.json
RUN apt-get update && apt-get install -y --no-install-recommends build-essential ca-certificates curl xz-utils \
    && rm -rf /var/lib/apt/lists/*
ARG LIBREDWG_VERSION=0.13.3
ARG LIBREDWG_SHA256=83f1f6e78a744777a481ff4520e4cef3f8ac4b2c1c25671077ca12fe81e8816e
WORKDIR /src
RUN curl -fsSL -o libredwg.tar.xz "https://github.com/LibreDWG/libredwg/releases/download/${LIBREDWG_VERSION}/libredwg-${LIBREDWG_VERSION}.tar.xz" \
    && echo "${LIBREDWG_SHA256}  libredwg.tar.xz" | sha256sum -c - \
    && tar xf libredwg.tar.xz && cd "libredwg-${LIBREDWG_VERSION}" \
    && ./configure --disable-bindings --disable-python --disable-shared --enable-static >/dev/null \
    && make -j2 -C src >/dev/null && make -j2 -C programs dwg2dxf >/dev/null \
    && mkdir -p /out && cp programs/dwg2dxf /out/ && strip /out/dwg2dxf \
    && cp COPYING /out/LIBREDWG-COPYING \
    && /out/dwg2dxf --version

FROM base AS builder
COPY --from=deps /app/node_modules ./node_modules
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
# Lint and type checks already run in CI; skipping them here keeps the server build light.
ENV BELORA_SKIP_BUILD_CHECKS=1
RUN npx prisma generate
# Wait for the parts library stage first, so the two heavy steps never run at the same time on the server.
COPY --from=parts /parts/index.json /tmp/parts-ready.json
# ...and for the DWG tools, so their compile never runs at the same time as the Next.js build.
COPY --from=dwgtools /out/LIBREDWG-COPYING /tmp/dwg-ready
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
COPY --from=parts /parts ./public/parts
# Make sure the generated Prisma client and its query engine are present even if file tracing misses them.
COPY --from=builder /app/node_modules/.prisma ./node_modules/.prisma
COPY --from=builder /app/node_modules/@prisma/client ./node_modules/@prisma/client
COPY --from=builder /app/prisma ./prisma
COPY --from=builder /app/scripts/healthcheck.mjs ./scripts/healthcheck.mjs
COPY --from=builder /app/dist-scripts ./dist-scripts
COPY --from=migrator /migrate/node_modules /migrate/node_modules
COPY --from=dwgtools /out/dwg2dxf /usr/local/bin/
COPY --from=dwgtools /out/LIBREDWG-COPYING /usr/local/share/doc/libredwg/COPYING
EXPOSE 3000
CMD ["sh", "-c", "node /migrate/node_modules/prisma/build/index.js migrate deploy --schema prisma/schema.prisma && node server.js"]
