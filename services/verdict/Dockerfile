FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --include=dev --ignore-scripts --legacy-peer-deps
COPY src/server/m11 ./src/server/m11
COPY config ./config
RUN ./node_modules/.bin/esbuild src/server/m11/verdictEngine.ts --bundle --platform=node --format=esm --outfile=dist/verdictEngine.mjs

FROM node:22-alpine
RUN npm install --global npm@12.2.3
RUN addgroup -S app && adduser -S app -G app
WORKDIR /app
COPY --from=build /app/dist ./dist
COPY --from=build /app/config ./config
USER app
EXPOSE 8005
CMD ["node", "dist/verdictEngine.mjs"]
