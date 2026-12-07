FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts --legacy-peer-deps
COPY services/verdict/server.ts ./services/verdict/server.ts
COPY src/server/m11 ./src/server/m11
COPY src/server/schemas ./src/server/schemas
COPY config/verdict-rules.json ./config/verdict-rules.json

FROM node:22-alpine
RUN npm install --global npm@12.2.3
RUN addgroup -S app && adduser -S app -G app
WORKDIR /app
COPY --from=build /app/package.json ./package.json
COPY --from=build /app/package-lock.json ./package-lock.json
RUN npm ci --omit=dev --ignore-scripts --legacy-peer-deps \
  && rm -rf /usr/local/lib/node_modules/npm /usr/local/bin/npm /usr/local/bin/npx
COPY --from=build /app/services ./services
COPY --from=build /app/src/server/m11 ./src/server/m11
COPY --from=build /app/src/server/schemas ./src/server/schemas
COPY --from=build /app/config ./config
USER app
EXPOSE 8006
CMD ["./node_modules/.bin/tsx", "services/verdict/server.ts"]
