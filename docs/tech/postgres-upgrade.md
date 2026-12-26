# Moving to a new Postgres major version

Done 2026-12-26 for 17 -> 19 with `scripts/postgres-move.sh` (owner OK is needed each time: every game stops for about
two minutes). A patch release (19.0 -> 19.1) needs none of this: change the image in `db.yaml` and `db-backup.yaml`.

1. Give the new version its own volume claim in `infra/k8s/matchmaker/db.yaml` (`postgres-<major>`), its image there and
   in `db-backup.yaml`, and `PGDATA=/var/lib/postgresql/<major>/docker`. Keep the old claim. Don't push yet.
2. Rehearse: a throwaway pod with the new image and the live backend images side by side, a copy of the data, each
   backend's tests against it.
3. Nobody playing, no build or deploy running: `scripts/postgres-move.sh`. It stops the backends, dumps everything to
   `/var/backups/k3s` on the Orange Pi, loads the new volume, compares every table (rows and checksum), and only then
   switches. Any difference: it starts the old version again and nothing has changed.
4. Push the commit at once: until then another session's deploy would put the old version back.

**Way back:** the old volume still holds the data as it was at the move. Revert the commit and push. Anything written
after the move is only in the new version.
