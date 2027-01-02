#!/bin/bash
set -euo pipefail
cd /home/iurie/garavio
docker compose exec -T db psql -U garavio -d garavio -c "SELECT number, status, billing_validated_at IS NOT NULL AS validated FROM ws_0b800a4f72c14c22ba358b921f564c0e.work_orders WHERE number IN ('FO-00243','FO-00248');"
docker compose exec -T db psql -U garavio -d garavio -c "SELECT d.status, d.provider, d.error, d.invoice_number, w.number FROM ws_0b800a4f72c14c22ba358b921f564c0e.billing_documents d JOIN ws_0b800a4f72c14c22ba358b921f564c0e.work_orders w ON w.id = d.work_order_id WHERE w.number = 'FO-00243';"
docker compose exec -T db psql -U garavio -d garavio -c "SELECT nif FROM ws_0b800a4f72c14c22ba358b921f564c0e.customers c JOIN ws_0b800a4f72c14c22ba358b921f564c0e.work_orders w ON w.customer_id = c.id WHERE w.number = 'FO-00243';"
