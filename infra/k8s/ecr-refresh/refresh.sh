#!/bin/sh
# Write a fresh ECR pull token into Secret "ecr-registry" in every namespace in $NAMESPACES.
# Needs: AWS credentials in env, AWS_REGION, REGISTRY. Uses the in-cluster API (no kubectl). Prints no secrets.
set -eu
API=${API:-https://kubernetes.default.svc}
SA=${SA_DIR:-/var/run/secrets/kubernetes.io/serviceaccount}
TMP=${TMPDIR:-/tmp}
SA_TOKEN=$(cat "$SA/token")

PASSWORD=$(aws ecr get-login-password --region "$AWS_REGION")
AUTH=$(printf 'AWS:%s' "$PASSWORD" | base64 | tr -d '\n')
CONFIG=$(printf '{"auths":{"%s":{"auth":"%s"}}}' "$REGISTRY" "$AUTH" | base64 | tr -d '\n')

api() { # METHOD PATH; request body on stdin; prints the HTTP status
  curl -sS -o "$TMP/resp" -w '%{http_code}' --cacert "$SA/ca.crt" -H "Authorization: Bearer $SA_TOKEN" \
    -H 'Content-Type: application/json' -X "$1" --data-binary @- "$API$2"
}

for ns in $NAMESPACES; do
  body=$(printf '{"apiVersion":"v1","kind":"Secret","metadata":{"name":"ecr-registry","namespace":"%s"},"type":"kubernetes.io/dockerconfigjson","data":{".dockerconfigjson":"%s"}}' "$ns" "$CONFIG")
  code=$(printf '%s' "$body" | api PUT "/api/v1/namespaces/$ns/secrets/ecr-registry")
  [ "$code" = 404 ] && code=$(printf '%s' "$body" | api POST "/api/v1/namespaces/$ns/secrets")
  case "$code" in
    2??) echo "$ns: ecr-registry refreshed" ;;
    *) echo "$ns: HTTP $code" >&2; head -c 500 "$TMP/resp" >&2; exit 1 ;;
  esac
done
