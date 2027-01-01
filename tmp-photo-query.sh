#!/bin/bash
set -euo pipefail
cd /home/iurie/garavio
docker compose exec -T db psql -U garavio -d garavio -c "SELECT id, plate FROM ws_0b800a4f72c14c22ba358b921f564c0e.vehicles WHERE plate IN ('00-72-TH','AZ-85-NI');"
docker compose exec -T db psql -U garavio -d garavio -c "SELECT id, kind, mime_type, purged_at IS NOT NULL AS purged FROM ws_0b800a4f72c14c22ba358b921f564c0e.vehicle_photos WHERE vehicle_id = '1cd0ade6-60a1-43c5-8f59-884b31fda24f' ORDER BY created_at;"
