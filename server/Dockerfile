# App server (Fastify + PostgreSQL). Migrations run at each start; they are safe to run again.
FROM node:24-slim
WORKDIR /app
COPY package.json package-lock.json ./
# tsx runs the TypeScript sources (it is a dev dependency): install the full, locked list.
RUN npm ci --ignore-scripts
COPY tsconfig.json ./
COPY src ./src
COPY migrations ./migrations
ENV NODE_ENV=production
USER node
EXPOSE 3000
# exec: the server (not sh) gets SIGTERM from Docker and finishes the batch it is sending before stopping.
CMD ["sh", "-c", "npx tsx src/migrate.ts && exec npx tsx src/index.ts"]
