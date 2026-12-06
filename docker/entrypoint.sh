#!/bin/sh
# Runs as root only long enough to make the plan folder writable, then serves as the folder's owner,
# so the plan and its backups on the host belong to whoever owns the folder.
set -eu
data=/app/data
if [ "$(id -u)" = 0 ]; then
  # A folder Docker created for the mount belongs to root: hand it to the image's node user.
  if [ "$(stat -c %u "$data")" = 0 ]; then chown -R node:node "$data"; fi
  exec setpriv --reuid="$(stat -c %u "$data")" --regid="$(stat -c %g "$data")" --clear-groups -- "$@"
fi
# Started with `user:`/`--user`: already who it should be.
exec "$@"
