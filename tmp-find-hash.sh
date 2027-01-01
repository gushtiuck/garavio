#!/bin/bash
ls -la /tmp/garavio-mech-* 2>/dev/null || true
find /tmp /home/iurie/garavio -name '*mech-hash*' -o -name '*garavio-mech*' 2>/dev/null | head
