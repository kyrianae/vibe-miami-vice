#!/bin/bash
# Réinitialise la DB dev avec les schémas + objets de démo (model/*.json).
# Usage : ./scripts/reinit-demo-db.sh
# Prérequis : stack docker compose déjà up (db + backend + keycloak).
set -euo pipefail
cd "$(dirname "$0")/.."

TOKEN=$(curl -s -X POST http://localhost:8080/realms/miami-vice/protocol/openid-connect/token \
  -d "client_id=miami-vice-direct" -d "grant_type=password" \
  -d "username=testuser" -d "password=testuser123" \
  | python3 -c "import sys,json; print(json.load(sys.stdin).get('access_token',''))")

if [ -z "$TOKEN" ]; then
  echo "Échec d'authentification (testuser/testuser123 via Keycloak) — la stack est-elle up ?" >&2
  exit 1
fi

echo "=== /api/init (chargement des schémas model/*.json) ==="
curl -s -X POST -H "Authorization: Bearer $TOKEN" http://localhost:8000/api/init | python3 -m json.tool

for m in demo_vin demo_kafka demo_gemologie; do
  echo "=== seed_demo/$m ==="
  curl -s -X POST -H "Authorization: Bearer $TOKEN" "http://localhost:8000/api/admin/seed_demo/$m" | python3 -m json.tool
done
