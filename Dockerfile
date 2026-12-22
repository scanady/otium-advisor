# Kumiren in a container: builds the app, then serves it with `vite preview` and the plan store.
# The plan lives in /app/data (mount it); see "Run it with Docker" in the README.

FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM node:24-bookworm-slim
WORKDIR /app
ENV PLAN_FILE=data/plan.json
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY package.json vite.config.ts ./
# The config loads the plugins, and the assistant plugin runs the same engine as the page, so both folders ship.
COPY server ./server
COPY src ./src
COPY docker/entrypoint.sh /usr/local/bin/kumiren-entrypoint
# Vite writes its compiled config to node_modules/.vite-temp at start (writable by whichever uid serves);
# data/ holds the plan and its backups.
RUN mkdir -p node_modules/.vite-temp data && chmod 1777 node_modules/.vite-temp && chown node:node data
VOLUME /app/data
# Starts as root, takes a mounted data/ Docker created as root, then drops to the folder's owner.
ENTRYPOINT ["kumiren-entrypoint"]
EXPOSE 5317
# Listens on every interface inside the container so the published port reaches it. The plan store still
# answers only requests addressed to localhost or a Tailscale name, so publish the port on 127.0.0.1 (compose.yaml does).
CMD ["node_modules/.bin/vite", "preview", "--host", "0.0.0.0"]
