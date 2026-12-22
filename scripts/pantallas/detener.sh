#!/usr/bin/env bash
# Apaga lo que levantó scripts/pantallas/levantar.sh.
set -uo pipefail
ROOT=$(cd "$(dirname "$0")/../.." && pwd)
LOGS=${LOGS_DIR:-$ROOT/.pantallas}
for servicio in web academic identity; do
  if [ -f "$LOGS/$servicio.pid" ]; then
    kill "$(cat "$LOGS/$servicio.pid")" 2>/dev/null && echo "Apagado: $servicio"
    rm -f "$LOGS/$servicio.pid"
  fi
done
