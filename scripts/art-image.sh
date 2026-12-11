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
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
REGISTRY="${REGISTRY:-698077201572.dkr.ecr.us-east-1.amazonaws.com}"
REGION="${AWS_REGION:-us-east-1}"
REPO=loadstone-gaming/art-private

# sha256 of every file, path-sorted: "hash  relative/path" lines
art_files() { (cd "$1" && find . -type f ! -name '.DS_Store' | sed 's#^\./##' | LC_ALL=C sort | while IFS= read -r f; do
  printf '%s  %s\n' "$(shasum -a 256 "$f" | cut -c1-64)" "$f"; done) ; }
art_tag() { echo "$1-$(art_files "$2" | shasum -a 256 | cut -c1-12)"; }

# the asset gate (plan 2026-12-08 step 15b): needs node (any version >= 16), no npm packages, no network
art_check() {
  command -v node > /dev/null || { echo "art-check needs node on PATH" >&2; return 1; }
  node "$ROOT/scripts/art-check.mjs" "$1"
}

# review frame strips that must never ship (W7): *strip*.png anywhere in the folder
strip_files() { find "$1" -type f -iname '*strip*.png' | LC_ALL=C sort; }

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
  mkdir -p "$ctx/art" && cp -R "$src"/. "$ctx/art/"
  printf 'FROM scratch\nCOPY art /art\n' > "$ctx/Dockerfile"
  if ! aws ecr describe-images --region "$REGION" --profile "${NEXIN_AWS_PROFILE:-nexin-terraform}" \
      --repository-name "$REPO" --image-ids imageTag="$tag" > /dev/null 2>&1; then
    docker buildx build --platform linux/arm64 -t "$REGISTRY/$REPO:$tag" --push "$ctx" > /dev/null
  fi
  digest=$(aws ecr describe-images --region "$REGION" --profile "${NEXIN_AWS_PROFILE:-nexin-terraform}" \
    --repository-name "$REPO" --image-ids imageTag="$tag" --query 'imageDetails[0].imageDigest' --output text)
  ref="$REGISTRY/$REPO@$digest"
  lock_text "$svc" "$ref" "$listing" > "$ROOT/$svc/art.lock"
  echo "$svc/art.lock -> $ref ($tag)"
}

[[ "${ART_IMAGE_LIB_ONLY:-0}" == 1 ]] || main "$@"
