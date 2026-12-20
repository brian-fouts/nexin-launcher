#!/usr/bin/env bash
# Review player feedback in the live matchmaker (docs/feedback-workflow.md, docs/matchmaker-spec.md §12).
# Usage: scripts/feedback.sh list [--status S] [--kind platform|game|pitch|art] [--page menagerie|crowd|terrain|stronghold|effects|sounds]
#        | show <id> | accept <id> --headline "..." [--target Nexin|<game>] | decline <id> [--note "..."]
#        | ship <id> [--date YYYY-MM-DD] | hide <id>
#        | approvals [--all] | approval-done <id> | staff-list | staff-add <identity_id> [--note "..."] | staff-remove <identity_id>
# Uses the Mac's kubeconfig. Arguments go to `manage.py feedback` as argv, unchanged: kubectl exec runs the command
# without a shell, and nothing here is evaluated or interpolated (docs/tech/player-feedback.md F11).
set -euo pipefail
exec kubectl exec -n matchmaker deploy/matchmaker-backend -- python manage.py feedback "$@"
