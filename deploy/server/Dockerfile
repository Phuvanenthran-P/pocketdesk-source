FROM node:22-alpine AS web-build
WORKDIR /web
COPY apps/web-client/package*.json ./
RUN npm ci
COPY apps/web-client/ ./
ARG VITE_SIGNALING_URL=
RUN npm run build

FROM node:22-alpine AS runtime
ENV NODE_ENV=production HOST=0.0.0.0 PORT=8787
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev
COPY server ./server
COPY shared ./shared
COPY deploy/site ./deploy/site
COPY --from=web-build /web/dist ./apps/web-client/dist
USER node
EXPOSE 8787
CMD ["node", "server/src/index.js"]
