#!/bin/sh
set -e

echo "[entrypoint] prisma migrate deploy…"
cd /app
npx prisma migrate deploy

echo "[entrypoint] starting pg-boss worker"
node --import tsx ./src/worker.ts &

echo "[entrypoint] starting web server"
exec node server-production.mjs
