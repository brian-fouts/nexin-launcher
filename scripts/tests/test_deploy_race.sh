#!/usr/bin/env bash
# Concurrent deploys must not roll each other back (feedback 2026-12-08 step 11: a matchmaker-frontend deploy
# re-applied arcade-frontend's old tag from a tree snapshot made before the arcade deploy pushed).
# Runs the real scripts/deploy.sh main() against a throwaway origin with fake build-push, apply, ssh and aws.
# Run: scripts/tests/test_deploy_race.sh
set -u
DIR="$(cd "$(dirname "$0")/.." && pwd)"
fails=0
check() { if [[ "$2" == "$3" ]]; then echo "ok   $1"; else echo "FAIL $1"; echo "  expected: [$2]"; echo "  got:      [$3]"; fails=$((fails+1)); fi; }

T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
export GIT_AUTHOR_NAME=t GIT_AUTHOR_EMAIL=t@t GIT_COMMITTER_NAME=t GIT_COMMITTER_EMAIL=t@t
export LOG="$T/apply.log" SKIP_TESTS=1 DEPLOY_LOCK_POLL=1 SECRETS_DIR="$T/none" TF_DIR="$T/none"
mkdir -p "$T/bin"
printf '#!/bin/sh\nexit 0\n' > "$T/bin/ssh"
printf '#!/bin/sh\necho m\n' > "$T/bin/aws"
chmod +x "$T/bin/"*; export PATH="$T/bin:$PATH"

setup() { # fresh origin with arcade + matchmaker kustomizations, fake build-push/apply, and a source clone
  rm -rf "$T/origin.git" "$T/src" "$T/seed" "$LOG"; : > "$LOG"
  git init -q --bare -b main "$T/origin.git"
  git init -q -b main "$T/seed"
  mkdir -p "$T/seed/infra/k8s/arcade" "$T/seed/infra/k8s/matchmaker" "$T/seed/scripts"
  for ns in arcade matchmaker; do
    printf 'images:\n  - name: %s-backend\n    newTag: "000000000000"\n  - name: %s-frontend\n    newTag: "000000000000"\n' \
      "$ns" "$ns" > "$T/seed/infra/k8s/$ns/kustomization.yaml"
  done
  cat > "$T/seed/scripts/build-push.sh" <<'B'
#!/usr/bin/env bash
# fake: "build" each service at HEAD, optionally run a hook (another deploy pushing meanwhile)
tag=$(git rev-parse --short=12 HEAD)
[[ -z "${FAKE_DURING_BUILD:-}" ]] || bash -c "$FAKE_DURING_BUILD"
[[ -z "${FAKE_BUILD_SLEEP:-}" ]] || sleep "$FAKE_BUILD_SLEEP"
for s in "$@"; do echo "$s x/loadstone-gaming/$s:$tag" >> "$TAGS_FILE"; done
B
  cat > "$T/seed/infra/k8s/apply.sh" <<'A'
#!/usr/bin/env bash
# fake: record every tag the cluster would get
cd "$(dirname "$0")"
echo "apply arcade-frontend=$(awk '/name: arcade-frontend/{h=1} h&&/newTag/{gsub(/"/,"",$2);print $2;exit}' arcade/kustomization.yaml) matchmaker-frontend=$(awk '/name: matchmaker-frontend/{h=1} h&&/newTag/{gsub(/"/,"",$2);print $2;exit}' matchmaker/kustomization.yaml)" >> "$LOG"
A
  cp "$DIR/deploy.sh" "$T/seed/scripts/deploy.sh"
  chmod +x "$T/seed/scripts/"*.sh "$T/seed/infra/k8s/apply.sh"
  git -C "$T/seed" add -A && git -C "$T/seed" commit -q -m init
  git -C "$T/seed" remote add origin "$T/origin.git" && git -C "$T/seed" push -q origin main
  git clone -q "$T/origin.git" "$T/src"
}
origin_tag() { git -C "$T/origin.git" show "main:infra/k8s/$1/kustomization.yaml" | awk -v s="$2" '$0 == "  - name: " s {h=1} h&&/newTag/{gsub(/"/,"",$2);print $2;exit}'; }
deploy() { (cd "$T/src" && scripts/deploy.sh "$@"); }
# another session: commit something, then "deploy" arcade-frontend at that commit (push a pin)
OTHER_DEPLOY='set -e; d=$(mktemp -d); git clone -q "'"$T"'/origin.git" "$d/o"; cd "$d/o"
  git commit -q --allow-empty -m "arcade fix"; t=$(git rev-parse --short=12 HEAD)
  sed -i.bak "/name: arcade-frontend/{n;s/newTag: .*/newTag: \"$t\"/;}" infra/k8s/arcade/kustomization.yaml; rm -f infra/k8s/arcade/*.bak
  git commit -q -am "Deploy arcade-frontend $t"; git push -q origin HEAD:main; echo "$t" > "'"$T"'/other.tag"'

# 1. The reported race: the arcade deploy pushes while matchmaker-frontend is building from an older snapshot.
setup
FAKE_DURING_BUILD="$OTHER_DEPLOY" deploy matchmaker-frontend > "$T/out" 2>&1; check "race: deploy succeeds" 0 $?
arc=$(cat "$T/other.tag"); mm=$(git -C "$T/origin.git" rev-list --max-parents=0 main | cut -c1-12)  # we built the initial commit
check "race: applied tree keeps the other deploy's arcade tag" "apply arcade-frontend=$arc matchmaker-frontend=$mm" "$(tail -1 "$LOG")"
check "race: origin/main keeps the other deploy's arcade tag" "$arc" "$(origin_tag arcade arcade-frontend)"
check "race: origin/main has our matchmaker tag" "$mm" "$(origin_tag matchmaker matchmaker-frontend)"
check "race: our deploy commit is on top" "Deploy matchmaker-frontend $mm" "$(git -C "$T/origin.git" log -1 --format=%s main)"

# 2. Never downgrade: origin/main already pins a newer arcade-frontend build than ours.
setup
FAKE_DURING_BUILD="$OTHER_DEPLOY" deploy arcade-frontend > "$T/out" 2>&1; check "older: deploy succeeds" 0 $?
arc=$(cat "$T/other.tag")
check "older: newer tag on origin/main kept" "$arc" "$(origin_tag arcade arcade-frontend)"
check "older: applied tree has the newer tag" "apply arcade-frontend=$arc matchmaker-frontend=000000000000" "$(tail -1 "$LOG")"
check "older: says it skipped" 1 "$(grep -c 'skip arcade-frontend: origin/main already pins a newer build' "$T/out")"
check "older: no stale Deploy commit pushed" "Deploy arcade-frontend $arc" "$(git -C "$T/origin.git" log -1 --format=%s main)"
grep -q 'stable' "$T/out"; check "older: stable not moved to the older image" 1 $?

# 3. Two real deploys at once (lock + queue): the later one applies both tags, origin/main has both.
setup
git -C "$T/src" commit -q --allow-empty -m "work" && git -C "$T/src" push -q origin HEAD:main
FAKE_BUILD_SLEEP=2 deploy arcade-frontend > "$T/out1" 2>&1 & p1=$!
sleep 0.5
FAKE_BUILD_SLEEP=1 deploy matchmaker-frontend > "$T/out2" 2>&1 & p2=$!
wait $p1; r1=$?; wait $p2; r2=$?
check "concurrent: both deploys succeed" "0 0" "$r1 $r2"
a=$(origin_tag arcade arcade-frontend); m=$(origin_tag matchmaker matchmaker-frontend)
check "concurrent: both tags pinned on origin/main" "yes yes" "$([[ $a != 000000000000 ]] && echo yes) $([[ $m != 000000000000 ]] && echo yes)"
check "concurrent: last apply has both tags" "apply arcade-frontend=$a matchmaker-frontend=$m" "$(tail -1 "$LOG")"
check "concurrent: the second deploy waited for the lock" 1 "$(grep -c 'waiting for the deploy lock' "$T/out2")"

# Lock: a live holder whose pid can't be signalled (sandbox EPERM) is still alive, not stale
DEPLOY_LIB_ONLY=1 . "$DIR/deploy.sh"; set +e +o pipefail
kill() { return 1; }  # simulate EPERM
sleep 5 & holder=$!
pid_alive "$holder"; check "lock: live pid seen via ps when kill -0 is denied" 0 $?
unset -f kill; command kill "$holder" 2> /dev/null; wait "$holder" 2> /dev/null
pid_alive "$holder"; check "lock: dead pid not alive" 1 $?

# current_tag / tag_is_older
printf 'images:\n  - name: a\n    newTag: "111"\n  - name: b\n    newTag: 222\n' > "$T/k.yaml"
check "current_tag: quoted" 111 "$(current_tag "$T/k.yaml" a)"
check "current_tag: unquoted" 222 "$(current_tag "$T/k.yaml" b)"
cd "$T/src"
old=$(git rev-parse --short=12 main~1); new=$(git rev-parse --short=12 main)
tag_is_older "$old" "$new"; check "older: ancestor is older" 0 $?
tag_is_older "$new" "$old"; check "older: descendant is not older" 1 $?
tag_is_older "$new" "$new"; check "older: same tag is not older" 1 $?
tag_is_older "$new" "pin-zzz"; check "older: unknown tag is not newer" 1 $?
tag_is_older "$new" ""; check "older: missing tag is not newer" 1 $?

(( fails == 0 )) && echo "all ok" || { echo "$fails failed"; exit 1; }
