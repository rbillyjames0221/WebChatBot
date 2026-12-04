# syntax=docker/dockerfile:1
FROM node:22-bookworm-slim AS build
WORKDIR /srv
COPY package.json ./
COPY apps/server/package.json apps/server/package.json
COPY apps/web/package.json apps/web/package.json
RUN npm install --no-audit --no-fund
COPY apps/server apps/server
COPY apps/web apps/web
RUN npm run build

FROM node:22-bookworm-slim
ENV NODE_ENV=production
WORKDIR /srv
RUN useradd --system --uid 10001 --home-dir /srv webchatbot
COPY --from=build --chown=10001:10001 /srv/node_modules /srv/node_modules
COPY --from=build --chown=10001:10001 /srv/package.json /srv/package.json
COPY --from=build --chown=10001:10001 /srv/apps/server/package.json /srv/apps/server/package.json
COPY --from=build --chown=10001:10001 /srv/apps/server/schema.sql /srv/apps/server/schema.sql
COPY --from=build --chown=10001:10001 /srv/apps/server/dist /srv/apps/server/dist
COPY --from=build --chown=10001:10001 /srv/apps/web/package.json /srv/apps/web/package.json
COPY --from=build --chown=10001:10001 /srv/apps/web/dist /srv/apps/web/dist
USER webchatbot
EXPOSE 4001
CMD ["node", "apps/server/dist/main.js"]
