FROM node:22-alpine AS web-build
WORKDIR /app/web
COPY web/package*.json ./
RUN npm ci
COPY web/ ./
RUN npm run build

FROM node:22-alpine AS runtime
WORKDIR /app
COPY server/package*.json ./server/
RUN npm --prefix server ci --omit=dev
COPY server/src ./server/src
COPY --from=web-build /app/web/dist ./web/dist
EXPOSE 3000
CMD ["node", "server/src/index.js"]
