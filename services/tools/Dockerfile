FROM node:22-alpine AS build
WORKDIR /app
COPY package.json ./
RUN npm install --omit=dev --ignore-scripts --legacy-peer-deps && npm install --no-save --ignore-scripts --legacy-peer-deps tsx
COPY src/server/m5 ./src/server/m5
COPY src/server/cache ./src/server/cache

FROM node:22-alpine
RUN npm install --global npm@12.2.3
RUN addgroup -S app && adduser -S app -G app
WORKDIR /app
COPY --from=build /app /app
USER app
EXPOSE 8002
CMD ["./node_modules/.bin/tsx", "src/server/m5/toolLayer.ts"]
