FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY tsconfig.json ./
COPY src ./src
COPY tests ./tests
COPY public ./public
COPY fixtures ./fixtures
RUN npm run build

# Run this target on the intended Linux host before enabling browser rendering.
# It deliberately requires real namespaces; tests never skip an unavailable sandbox.
FROM build AS verification
ENV PLAYWRIGHT_BROWSERS_PATH=/opt/copyproof-browsers
RUN npx playwright install --with-deps chromium \
    && apt-get update && apt-get install -y --no-install-recommends bubblewrap \
    && rm -rf /var/lib/apt/lists/*
RUN chown -R node:node /app
USER node
CMD ["npm","test"]

FROM node:24-bookworm-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production HOST=0.0.0.0 PORT=8787 \
    PLAYWRIGHT_BROWSERS_PATH=/opt/copyproof-browsers COPYPROOF_BROWSER_ENABLED=false
COPY --from=build /app/node_modules ./node_modules
COPY package*.json ./
RUN npm prune --omit=dev \
    && npx playwright install --with-deps chromium \
    && apt-get update && apt-get install -y --no-install-recommends bubblewrap \
    && rm -rf /var/lib/apt/lists/*
COPY --from=build --chown=node:node /app/dist/src ./dist/src
COPY --chown=node:node public ./public
COPY --chown=node:node fixtures ./fixtures
USER node
EXPOSE 8787
CMD ["node","dist/src/server.js"]
