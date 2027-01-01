#!/bin/bash
set -euo pipefail
if [ -f /tmp/garavio-mech-hash ]; then
  bash /home/iurie/garavio/tmp-mech-pass.sh restore
else
  echo no-backup
fi
