FROM node:22-bookworm-slim

WORKDIR /app

# openssl is required by Prisma; netcat is used to wait for the database.
RUN apt-get update \
  && apt-get install -y --no-install-recommends openssl netcat-openbsd \
  && rm -rf /var/lib/apt/lists/*

# Install dependencies for all workspaces (shared is a workspace dependency).
COPY . .
RUN npm install

# Generate the Prisma client against the schema.
RUN npm run db:generate -w @treasury/backend

ENV NODE_ENV=production
EXPOSE 4000

# Wait for the DB, apply migrations, seed the demo data, then start the API.
CMD ["sh", "docker/backend-entrypoint.sh"]
