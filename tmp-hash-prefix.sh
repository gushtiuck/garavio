#!/bin/bash
docker exec garavio-db-1 psql -U garavio -d garavio -Atc "SELECT left(password_hash, 20), length(password_hash) FROM public.users WHERE email = 'iurie@smartdigit.pt';"
ls -l /tmp/garavio-mech-hash /tmp/garavio-mech-pass 2>/dev/null || true
