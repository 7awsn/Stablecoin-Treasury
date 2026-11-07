#!/bin/sh
set -e

echo "⏳ Waiting for PostgreSQL at db:5432 ..."
until nc -z db 5432; do
  sleep 1
done
echo "✅ Database is up."

echo "📜 Applying migrations..."
npx prisma migrate deploy --schema packages/backend/prisma/schema.prisma

echo "🌱 Seeding demo data..."
npm run db:seed -w @treasury/backend

echo "🚀 Starting API..."
npm run start -w @treasury/backend
