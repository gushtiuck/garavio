#!/usr/bin/env bash
set -euo pipefail
cd /home/iurie/garavio

if [[ -f .env ]] && grep -q "SEED_ADMIN_PASSWORD=" .env && ! grep -q "johndoe:randompassword" .env; then
  echo "ENV_EXISTS"
  exit 0
fi

auth_secret="$(openssl rand -base64 48 | tr -d '\n')"
db_password="$(openssl rand -hex 16)"
admin_password="$(openssl rand -base64 18 | tr -d '\n=/+')"

cat > .env <<EOF
DATABASE_URL="postgresql://garavio:${db_password}@localhost:5433/garavio?schema=public"
AUTH_SECRET="${auth_secret}"
AUTH_URL="http://localhost:3000"
MAX_WORKSHOPS="1"
SEED_ADMIN_EMAIL="admin@garavio.local"
SEED_ADMIN_PASSWORD="${admin_password}"
POSTGRES_USER="garavio"
POSTGRES_PASSWORD="${db_password}"
POSTGRES_DB="garavio"
POSTGRES_PORT="5433"
EOF

echo "ENV_CREATED"
