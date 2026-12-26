FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY tsconfig.json ./
COPY scripts ./scripts
COPY web ./web
COPY supabase ./supabase
COPY plugin ./plugin
COPY src ./src
COPY tests ./tests
COPY public ./public
COPY fixtures ./fixtures
RUN npm run build

# HTML-only verification needs no browser, bubblewrap, privileges or namespaces.
FROM build AS verification
RUN chown -R node:node /app
USER node
CMD ["npm","test"]

FROM node:24-bookworm-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production HOST=0.0.0.0 PORT=8787
COPY --from=build /app/node_modules ./node_modules
COPY package*.json ./
RUN npm prune --omit=dev
COPY --from=build --chown=node:node /app/dist/src ./dist/src
COPY --from=build --chown=node:node /app/public ./public
COPY --chown=node:node fixtures ./fixtures
USER node
EXPOSE 8787
CMD ["node","dist/src/server.js"]
