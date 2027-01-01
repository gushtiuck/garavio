SELECT status, count(*) 
FROM ws_0b800a4f72c14c22ba358b921f564c0e.work_orders
WHERE delivered_at IS NULL
GROUP BY status
ORDER BY status;

SELECT name, default_duration_minutes, default_price_cents
FROM ws_0b800a4f72c14c22ba358b921f564c0e.service_catalog
WHERE name ILIKE '%farol%' OR name ILIKE '%alin%'
ORDER BY name;
