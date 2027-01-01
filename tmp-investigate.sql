\pset pager off
SELECT nspname FROM pg_namespace WHERE nspname LIKE 'ws_%';

-- AZ-85-NI vehicle and current visit
SELECT id, plate FROM ws_0b800a4f72c14c22ba358b921f564c0e.vehicles WHERE plate ILIKE '%AZ-85-NI%' OR plate_normalized ILIKE '%AZ85NI%';

SELECT w.id, w.number, w.status, w.mechanic_id, w.appointment_id, w.received_at, w.completed_at, w.delivered_at, w.total_cents
FROM ws_0b800a4f72c14c22ba358b921f564c0e.work_orders w
JOIN ws_0b800a4f72c14c22ba358b921f564c0e.vehicles v ON v.id = w.vehicle_id
WHERE v.plate ILIKE '%AZ-85-NI%'
ORDER BY w.created_at;

SELECT a.id, a.status, a.appointment_date, a.preferred_mechanic_id, a.estimated_minutes, a.updated_at
FROM ws_0b800a4f72c14c22ba358b921f564c0e.appointments a
JOIN ws_0b800a4f72c14c22ba358b921f564c0e.vehicles v ON v.id = a.vehicle_id
WHERE v.plate ILIKE '%AZ-85-NI%'
ORDER BY a.appointment_date, a.updated_at;

SELECT s.id, s.work_order_id, s.description, s.status, s.mechanic_id, s.estimated_minutes, s.total_cents
FROM ws_0b800a4f72c14c22ba358b921f564c0e.work_order_services s
JOIN ws_0b800a4f72c14c22ba358b921f564c0e.work_orders w ON w.id = s.work_order_id
JOIN ws_0b800a4f72c14c22ba358b921f564c0e.vehicles v ON v.id = w.vehicle_id
WHERE v.plate ILIKE '%AZ-85-NI%'
ORDER BY s.sort_order;

SELECT f.id, f.appointment_id, f.description, f.resolved_at, f.created_at, f.mechanic_id
FROM ws_0b800a4f72c14c22ba358b921f564c0e.mechanic_findings f
ORDER BY f.created_at DESC
LIMIT 20;

SELECT p.id, p.work_order_id, p.description, p.quantity, p.total_cents
FROM ws_0b800a4f72c14c22ba358b921f564c0e.work_order_parts p
JOIN ws_0b800a4f72c14c22ba358b921f564c0e.work_orders w ON w.id = p.work_order_id
JOIN ws_0b800a4f72c14c22ba358b921f564c0e.vehicles v ON v.id = w.vehicle_id
WHERE v.plate ILIKE '%AZ-85-NI%';

SELECT column_name FROM information_schema.columns
WHERE table_schema = 'ws_0b800a4f72c14c22ba358b921f564c0e' AND table_name = 'mechanic_findings'
ORDER BY ordinal_position;
