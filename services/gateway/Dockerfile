FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json* ./
RUN if [ -f package-lock.json ]; then npm ci --legacy-peer-deps --ignore-scripts; else npm install --legacy-peer-deps --ignore-scripts; fi
COPY . .
RUN npm run build

FROM node:22-alpine
ENV NODE_ENV=production
RUN npm install --global npm@12.2.3
RUN addgroup -S app && adduser -S app -G app
WORKDIR /app
COPY --from=build /app/package.json ./package.json
COPY --from=build /app/package-lock.json ./package-lock.json
RUN npm ci --omit=dev --legacy-peer-deps --ignore-scripts \
  && rm -rf /usr/local/lib/node_modules/npm /usr/local/bin/npm /usr/local/bin/npx
COPY --from=build /app/dist ./dist
COPY --from=build /app/server.ts ./server.ts
COPY --from=build /app/src/server ./src/server
COPY --from=build /app/config ./config
COPY --from=build /app/rubrics ./rubrics
COPY --from=build /app/prompts ./prompts
COPY --from=build /app/migrations ./migrations
COPY --from=build /app/eval ./eval
COPY --from=build /app/docs ./docs
RUN mkdir -p /app/data /app/traces && chown -R app:app /app/data /app/traces
USER app
EXPOSE 3000
HEALTHCHECK --interval=15s --timeout=5s --start-period=15s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3000/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["./node_modules/.bin/tsx", "server.ts"]
