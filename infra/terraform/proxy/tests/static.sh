#!/usr/bin/env bash
# Static checks for things a plan can't show. Run: infra/terraform/proxy/tests/static.sh
set -u
cd "$(dirname "$0")/.."
fails=0
no() { if grep -nE "$2" ./*.tf > /dev/null; then echo "FAIL $1"; grep -nE "$2" ./*.tf; fails=$((fails+1)); else echo "ok   $1"; fi; }
no "no EC2 key pair"            '^\s*key_name\s*='
no "no IAM instance profile"    '^\s*iam_instance_profile\s*='
no "no public IPv4 address"     'associate_public_ip_address\s*=\s*true|aws_eip"'
no "no IPv4 rules in the SG"    '^\s*cidr_blocks\s*='
no "no SSH port"                'from_port\s*=\s*22\b'
grep -A4 'variable "create_instance"' variables.tf | grep -q "default *= *true" && echo "ok   the t4g.nano proxy is on by default" || { echo "FAIL create_instance default must be true"; fails=$((fails+1)); }
terraform fmt -check -recursive > /dev/null && echo "ok   terraform fmt" || { echo "FAIL terraform fmt"; fails=$((fails+1)); }
[[ $fails == 0 ]] && echo "all passed" || { echo "$fails failed"; exit 1; }
