#!/usr/bin/env bash
# Levanta CONECTA completo con el centro de demostración, para las pruebas de pantallas
# (apps/web/e2e). Lo usa GitHub Actions (.github/workflows/ci.yml) y sirve igual en una computadora.
#
# Antes de correrlo:
#   - Postgres en DB_HOST:DB_PORT (localhost:5432) con el usuario escolar / escolar.
#   - Todo compilado: pnpm build.
#   - SEED_DEMO_PASSWORD y SEED_SUPERADMIN_PASSWORD en el ambiente (10 caracteres, una mayúscula y un
#     número). Las pruebas entran con ellas. Nunca se imprimen.
#
#   bash scripts/pantallas/levantar.sh      → identity :3001, academic :3002, web :3000
#   bash scripts/pantallas/detener.sh       → apaga lo que levantó
#
# Los registros de cada servicio quedan en .pantallas/ (o en LOGS_DIR).
set -euo pipefail

ROOT=$(cd "$(dirname "$0")/../.." && pwd)
LOGS=${LOGS_DIR:-$ROOT/.pantallas}
DB_HOST=${DB_HOST:-localhost}
DB_PORT=${DB_PORT:-5432}
WEB_PORT=${WEB_PORT:-3000}
: "${SEED_DEMO_PASSWORD:?Falta SEED_DEMO_PASSWORD}"
: "${SEED_SUPERADMIN_PASSWORD:?Falta SEED_SUPERADMIN_PASSWORD}"
mkdir -p "$LOGS"
cd "$ROOT"

db_url() { echo "postgres://escolar:escolar@$DB_HOST:$DB_PORT/$1"; }

# Espera a que una dirección responda (o se rinde y muestra el final del registro del servicio).
esperar() {
  local url=$1 nombre=$2
  for _ in $(seq 1 90); do
    if curl -fs -o /dev/null "$url"; then
      echo "Listo: $nombre"
      return 0
    fi
    sleep 1
  done
  echo "::error::$nombre no respondió en $url"
  tail -n 80 "$LOGS/$nombre.log" || true
  exit 1
}

# Llaves para firmar las sesiones (nuevas cada vez: solo valen para esta prueba).
(cd services/identity && node --import tsx src/scripts/generate-keys.ts) > "$LOGS/llaves.env"

# Comunes a los dos servicios: sin verificación en dos pasos (el superadmin también entra en la
# prueba) y con más intentos de inicio de sesión por minuto (la carga entra con cada maestro).
export REQUIRE_MFA=false
export LOGIN_RATE_LIMIT_PER_MINUTE=300
export SEED_SUPERADMIN_EMAIL=${SEED_SUPERADMIN_EMAIL:-superadmin@escolar.local}
# Llave entre servicios, la misma en los dos y nueva cada vez: academic la usa para los recordatorios
# de pago y para las cuentas que entregan los maestros.
INTERNAL_API_KEY=${INTERNAL_API_KEY:-$(node -e "process.stdout.write(require('node:crypto').randomBytes(24).toString('hex'))")}
export INTERNAL_API_KEY

(
  set -a
  # shellcheck disable=SC1091
  . "$LOGS/llaves.env"
  set +a
  cd services/identity
  DATABASE_URL=$(db_url escolar_identity) PORT=3001 FILES_DIR="$LOGS/adjuntos" \
    nohup node dist/index.js > "$LOGS/identity.log" 2>&1 &
  echo $! > "$LOGS/identity.pid"
)
esperar "http://localhost:3001/health" identity

(
  cd services/academic
  DATABASE_URL=$(db_url escolar_academic) PORT=3002 IDENTITY_URL=http://localhost:3001 \
    FILES_DIR="$LOGS/biblioteca" nohup node dist/index.js > "$LOGS/academic.log" 2>&1 &
  echo $! > "$LOGS/academic.pid"
)
esperar "http://localhost:3002/health" academic

echo "Cargando el centro de demostración…"
(
  cd services/identity
  DATABASE_URL=$(db_url escolar_identity) SEED_DEMO=false SEED_CENTRO_DEMO=true \
    node --import tsx src/scripts/seed.ts
) > "$LOGS/carga.log" 2>&1 || { tail -n 60 "$LOGS/carga.log"; exit 1; }
(
  cd services/academic
  IDENTITY_URL=http://localhost:3001 ACADEMIC_URL=http://localhost:3002 \
    node --import tsx src/scripts/seed-centro-demo.ts
) >> "$LOGS/carga.log" 2>&1 || { tail -n 60 "$LOGS/carga.log"; exit 1; }
echo "Centro de demostración listo"

(
  cd apps/web
  IDENTITY_URL=http://localhost:3001 ACADEMIC_URL=http://localhost:3002 COOKIE_SECURE=false \
    nohup ./node_modules/.bin/next start --port "$WEB_PORT" > "$LOGS/web.log" 2>&1 &
  echo $! > "$LOGS/web.pid"
)
esperar "http://localhost:$WEB_PORT/api/health" web
