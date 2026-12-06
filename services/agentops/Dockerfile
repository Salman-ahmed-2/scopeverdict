FROM node:22-alpine AS build
WORKDIR /app
COPY package.json ./
RUN npm install --omit=dev --ignore-scripts --legacy-peer-deps && npm install --no-save --ignore-scripts --legacy-peer-deps tsx
COPY src/server ./src/server
COPY migrations ./migrations
COPY config ./config
COPY rubrics ./rubrics
COPY prompts ./prompts
COPY eval ./eval
COPY services/internalAuth.ts ./services/internalAuth.ts
COPY services/agentops/server.ts ./services/agentops/server.ts
COPY prompts ./prompts

FROM node:22-alpine
RUN npm install --global npm@12.2.3
RUN addgroup -S app && adduser -S app -G app
WORKDIR /app
COPY --from=build /app /app
USER app
EXPOSE 8007
CMD ["./node_modules/.bin/tsx", "services/agentops/server.ts"]
