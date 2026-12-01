#!/usr/bin/env bash
# One-time: give the pipeline user nexin-terraform the managed policy nexin-pipeline
# (iam-nexin-terraform-pipeline.json). Run with admin AWS credentials. Safe to re-run.
set -euo pipefail
cd "$(dirname "$0")"
ACCOUNT=698077201572
ARN="arn:aws:iam::$ACCOUNT:policy/nexin-pipeline"
[ "$(aws sts get-caller-identity --query Account --output text)" = "$ACCOUNT" ] || { echo "Wrong AWS account (need $ACCOUNT)"; exit 1; }
if aws iam get-policy --policy-arn "$ARN" >/dev/null 2>&1; then
  # Keep at most 5 versions (AWS limit): drop the oldest non-default first.
  old=$(aws iam list-policy-versions --policy-arn "$ARN" --query 'Versions[?!IsDefaultVersion].VersionId' --output text | awk '{print $NF}')
  [ "$(aws iam list-policy-versions --policy-arn "$ARN" --query 'length(Versions)')" -lt 5 ] || aws iam delete-policy-version --policy-arn "$ARN" --version-id "$old"
  aws iam create-policy-version --policy-arn "$ARN" --policy-document file://iam-nexin-terraform-pipeline.json --set-as-default >/dev/null
else
  aws iam create-policy --policy-name nexin-pipeline --policy-document file://iam-nexin-terraform-pipeline.json >/dev/null
fi
aws iam attach-user-policy --user-name nexin-terraform --policy-arn "$ARN"
echo "DONE: nexin-pipeline attached to nexin-terraform"
