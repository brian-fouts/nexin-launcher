#!/usr/bin/env bash
# Pack a folder of private art (licensed files that must not be in this public repo: docs/art/README.md) into a
# FROM-scratch image in the private ECR repo loadstone-gaming/art-private, and pin it in <service>/art.lock.
#
# Usage: scripts/art-image.sh <service> <folder>
#   <folder>'s contents land in /art of the image; the service's Dockerfile copies them (COPY --from=art /art ...).
#   Tag = <service>-<hash of the files>: the same files always make the same tag (the repo's tags are immutable).
#   NEXIN_AWS_PROFILE: as for build-push.sh (default nexin-terraform). DRY_RUN=1 prints instead of pushing.
#   First, always (DRY_RUN too): scripts/art-check.mjs, the asset gate (clips, triangle/joint/texture/file budgets,
#   decoders). If it fails, nothing is hashed, built or pushed and art.lock is left as it was.
#   Every image written into an art.lock also gets a second tag pin-<tag>: the repo's lifecycle policy
#   (infra/ecr/art-lifecycle-policy.json) never expires pin-* images, so a pinned digest can't vanish (2026-12-11:
#   the old keep-20 rule expired TD's pinned image and broke its build). The pin then MOVES: the service's older
#   pin-<service>-* tags are removed (the image keeps its <service>- tag), except on the digest origin/main's art.lock
#   pins (still deployed until the new art.lock is committed). Unpinned images expire 2 days after push (owner
#   2026-12-11: "we should only keep the latest").
#
#        scripts/art-image.sh --pin-locks
#   Checks every <service>/art.lock digest in ECR: pins any that lack a pin-* tag and moves the service's pin to it
#   (same rule as above), lists the missing ones (exit 1).
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
REGISTRY="${REGISTRY:-698077201572.dkr.ecr.us-east-1.amazonaws.com}"
REGION="${AWS_REGION:-us-east-1}"
REPO=loadstone-gaming/art-private
PIN=pin-

ecr() { aws ecr "$@" --region "$REGION" --profile "${NEXIN_AWS_PROFILE:-nexin-terraform}" --repository-name "$REPO"; }

# digest pinned by <service>/art.lock (the first non-comment line, after the @)
lock_digest() { [[ -f "$1" ]] || return 1; local ref; ref=$(grep -v '^#' "$1" | grep -m1 .) || return 1; [[ "$ref" == *@sha256:* ]] || return 1; echo "${ref#*@}"; }

# Give the image <digest> the tag pin-<tag> (same manifest, same digest), unless it already has a pin-* tag.
# <tag> defaults to the image's <service>- tag, else <service>-<digest prefix>. Prints the pin tag.
pin_digest() { # service digest [tag]
  local svc=$1 digest=$2 tag=${3:-} tags t f
  tags=$(ecr describe-images --image-ids imageDigest="$digest" --query 'imageDetails[0].imageTags' --output text) || return 1
  for t in $tags; do [[ "$t" == "$PIN"* ]] && { echo "$t"; return 0; }; done
  if [[ -z "$tag" ]]; then for t in $tags; do [[ "$t" == "$svc"-* ]] && { tag=$t; break; }; done; fi
  [[ -n "$tag" ]] || tag="$svc-${digest:7:12}"
  f=$(mktemp)
  # the manifest bytes must be exact (put-image checks them against --image-digest): write the raw JSON string
  ecr batch-get-image --image-ids imageDigest="$digest" \
      --accepted-media-types application/vnd.oci.image.index.v1+json application/vnd.oci.image.manifest.v1+json \
        application/vnd.docker.distribution.manifest.list.v2+json application/vnd.docker.distribution.manifest.v2+json \
      --query 'images[0].[imageManifestMediaType,imageManifest]' --output json |
    python3 -c 'import json,sys; m=json.load(sys.stdin); open(sys.argv[1],"w").write(m[1]); print(m[0])' "$f" > "$f.type" || { rm -f "$f" "$f.type"; return 1; }
  ecr put-image --image-tag "$PIN$tag" --image-digest "$digest" --image-manifest "file://$f" \
    --image-manifest-media-type "$(cat "$f.type")" > /dev/null || { rm -f "$f" "$f.type"; return 1; }
  rm -f "$f" "$f.type"
  echo "$PIN$tag"
}

# digest origin/main's <service>/art.lock pins (empty if none): its pin is kept until a new art.lock is committed
main_digest() { local f; f=$(mktemp); git -C "$ROOT" show "origin/main:$1/art.lock" > "$f" 2> /dev/null && lock_digest "$f"; rm -f "$f"; }

# Move <service>'s pin to <digest>: remove pin-<service>-* tags from every other digest except <keep> (origin/main's
# lock digest). Removing a tag only untags (the image keeps its <service>- tag); an image whose only tag is the pin
# is left alone (deleting its last tag would delete it). Prints the removed tags.
unpin_others() { # service digest [keep]
  local svc=$1 digest=$2 keep=${3:-} d tags t other
  ecr describe-images --query 'imageDetails[].[imageDigest, join(`,`, imageTags || `[]`)]' --output text |
  while read -r d tags; do
    [[ "$d" == "$digest" || ( -n "$keep" && "$d" == "$keep" ) ]] && continue
    other=0; for t in ${tags//,/ }; do [[ "$t" =~ ^$PIN$svc-[0-9a-f]{12}$ ]] || other=1; done
    [[ $other == 1 ]] || continue
    for t in ${tags//,/ }; do
      [[ "$t" =~ ^$PIN$svc-[0-9a-f]{12}$ ]] || continue
      ecr batch-delete-image --image-ids imageTag="$t" > /dev/null && echo "$t"
    done
  done
}

# every <service>/art.lock: pinned (ok), pinned now, or missing from ECR. Exit 1 if any is missing or unreadable.
pin_locks() {
  local lock svc digest bad=0 pin
  for lock in "$ROOT"/*/art.lock; do
    [[ -f "$lock" ]] || continue
    svc=$(basename "$(dirname "$lock")")
    if ! digest=$(lock_digest "$lock"); then echo "BAD     $svc: no image@sha256 reference in art.lock"; bad=1; continue; fi
    if ! ecr describe-images --image-ids imageDigest="$digest" > /dev/null 2>&1; then
      echo "MISSING $svc $digest (not in $REPO: rebuild it with scripts/art-image.sh $svc <folder>)"; bad=1; continue
    fi
    if pin=$(pin_digest "$svc" "$digest"); then echo "ok      $svc $digest $pin"
      for t in $(unpin_others "$svc" "$digest" "$(main_digest "$svc")"); do echo "unpin   $svc $t"; done
    else echo "FAILED  $svc $digest (could not add the pin tag)"; bad=1; fi
  done
  return $bad
}

# sha256 of every file, path-sorted: "hash  relative/path" lines
art_files() { (cd "$1" && find . -type f ! -name '.DS_Store' | sed 's#^\./##' | LC_ALL=C sort | while IFS= read -r f; do
  printf '%s  %s\n' "$(shasum -a 256 "$f" | cut -c1-64)" "$f"; done) ; }
# ART_FORMAT is part of the tag: bump it when the image's layout changes without the files changing (format 2,
# 2026-12-17: art_context makes files 0644/dirs 0755; format 1 images kept the source's 0700 modes and the tag reuse
# made the fixed script re-pin the broken image).
ART_FORMAT=2
art_tag() { echo "$1-$({ echo "format $ART_FORMAT"; art_files "$2"; } | shasum -a 256 | cut -c1-12)"; }

# the asset gate (plan 2026-12-08 step 15b): needs node (any version >= 16), no npm packages, no network
art_check() {
  command -v node > /dev/null || { echo "art-check needs node on PATH" >&2; return 1; }
  node "$ROOT/scripts/art-check.mjs" "$1" || return 1
  # the clip pose rules (scripts/art-pose.mjs POSE, e.g. the Gunner's strafe hem, 89006b01) on every model the folder has
  node "$ROOT/scripts/art-check.mjs" --clip-pose --all "$1"
}

# review frame strips that must never ship (W7): *strip*.png anywhere in the folder
strip_files() { find "$1" -type f -iname '*strip*.png' | LC_ALL=C sort; }

# Build context <ctx>/art from <folder>: files world-readable, dirs traversable, whatever the source's modes were.
# 2026-12-17: files copied as -rwx------ root made nginx answer 403 for every private art file (rolled back by hand).
art_context() { # folder ctx
  mkdir -p "$2/art" && cp -R "$1"/. "$2/art/" || return 1
  find "$2/art" -type d -exec chmod 0755 {} + && find "$2/art" -type f -exec chmod 0644 {} + || return 1
  local bad; bad=$(find "$2/art" \( -type f ! -perm -0444 \) -o \( -type d ! -perm -0555 \))
  [[ -z "$bad" ]] || { echo "not world-readable after chmod (nginx would answer 403):" >&2; echo "$bad" >&2; return 1; }
}

lock_text() { # service ref listing
  echo "# Private art for $1, built by scripts/art-image.sh from these files (sha256  path under /art):"
  sed 's/^/#   /' <<< "$3"
  echo "$2"
}

main() {
  local svc=${1:?service} src=${2:?folder} tag listing digest ref
  [[ -d "$ROOT/$svc" ]] || { echo "no service folder $svc" >&2; exit 1; }
  [[ -d "$src" ]] || { echo "no folder $src" >&2; exit 1; }
  # frame strips (scripts/art-frames.mjs) are review images, never shipped (CTO W7: this folder goes into the image)
  if [[ -n "$(strip_files "$src")" ]]; then echo "frame strips in $src (move them out, e.g. ~/nexin-art-work/strips/):" >&2; strip_files "$src" >&2; exit 1; fi
  art_check "$src" >&2 || { echo "art-check failed: nothing built, $svc/art.lock unchanged" >&2; exit 1; }
  listing=$(art_files "$src")
  [[ -n "$listing" ]] || { echo "$src is empty" >&2; exit 1; }
  tag=$(art_tag "$svc" "$src")
  if [[ "${DRY_RUN:-0}" == 1 ]]; then
    lock_text "$svc" "$REGISTRY/$REPO@sha256:DRYRUN" "$listing"; return
  fi
  aws ecr get-login-password --region "$REGION" --profile "${NEXIN_AWS_PROFILE:-nexin-terraform}" |
    docker login --username AWS --password-stdin "$REGISTRY" > /dev/null
  local ctx; ctx=$(mktemp -d); trap 'rm -rf "$ctx"' RETURN
  art_context "$src" "$ctx" || { echo "could not build the art context: nothing built, $svc/art.lock unchanged" >&2; exit 1; }
  printf 'FROM scratch\nCOPY art /art\n' > "$ctx/Dockerfile"
  if ! aws ecr describe-images --region "$REGION" --profile "${NEXIN_AWS_PROFILE:-nexin-terraform}" \
      --repository-name "$REPO" --image-ids imageTag="$tag" > /dev/null 2>&1; then
    docker buildx build --platform linux/arm64 -t "$REGISTRY/$REPO:$tag" --push "$ctx" > /dev/null
  fi
  digest=$(aws ecr describe-images --region "$REGION" --profile "${NEXIN_AWS_PROFILE:-nexin-terraform}" \
    --repository-name "$REPO" --image-ids imageTag="$tag" --query 'imageDetails[0].imageDigest' --output text)
  ref="$REGISTRY/$REPO@$digest"
  pin_digest "$svc" "$digest" "$tag" > /dev/null || { echo "could not pin $tag ($digest): $svc/art.lock unchanged" >&2; exit 1; }
  # only the latest stays: the older pins of this service go (the lifecycle expires them 2 days after their push)
  for t in $(unpin_others "$svc" "$digest" "$(main_digest "$svc")"); do echo "unpinned $t" >&2; done
  lock_text "$svc" "$ref" "$listing" > "$ROOT/$svc/art.lock"
  echo "$svc/art.lock -> $ref ($tag)"
}

if [[ "${ART_IMAGE_LIB_ONLY:-0}" != 1 ]]; then
  [[ -n "${NEXIN_QUEUE_HELD:-}" || "${NEXIN_QUEUE:-on}" == off ]] || exec "$ROOT/scripts/queue.sh" run --name "art-image $*" -- "$0" "$@"  # one Docker job at a time (scripts/queue.sh)
  if [[ "${1:-}" == --pin-locks ]]; then pin_locks; else main "$@"; fi
fi
