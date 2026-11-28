# Prepare a Raspberry Pi 5 worker for k3s + WireGuard. Safe to run again.
# Run on all nodes with: infra/nodes/run.sh prepare   (needs passwordless sudo for pi)
#
# Does: enable the memory cgroup in cmdline.txt (k3s needs it; takes effect after reboot),
#       install wireguard-tools + iptables, create this node's WireGuard key (the private key
#       never leaves the node; only the public key is printed).
# Does NOT: configure wg0 or join k3s. That needs the proxy endpoint and the control plane
#       (see "Network design" in CLAUDE.md).
#
# Everything is inside functions so `bash -s` reads the whole script before running any of it
# (otherwise apt/sudo could swallow the rest of the script from stdin).

CGROUP_ARGS=(cgroup_memory=1 cgroup_enable=memory)

# Append the cgroup args to the single line of a cmdline.txt. Prints "changed" or "unchanged".
add_cgroup_args() {
  local file=$1 sudo=${2:-} line orig arg
  orig=$(head -n 1 "$file")
  line=$orig
  for arg in "${CGROUP_ARGS[@]}"; do
    [[ " $line " == *" $arg "* ]] || line="$line $arg"
  done
  if [[ "$line" == "$orig" ]]; then
    echo unchanged
    return 0
  fi
  [[ -e "$file.bak-k3s" ]] || $sudo cp -p "$file" "$file.bak-k3s"
  printf '%s\n' "$line" | $sudo tee "$file" > /dev/null
  echo changed
}

memory_cgroup_active() {
  grep -qw memory "${CGROUP_CONTROLLERS:-/sys/fs/cgroup/cgroup.controllers}"
}

main() {
  set -euo pipefail
  local sudo="sudo -n" cmdline=/boot/firmware/cmdline.txt key=/etc/wireguard/wg0.key
  local reboot_needed=no

  $sudo true < /dev/null || { echo "ERROR: passwordless sudo is not set up for $(id -un)"; exit 1; }

  echo "hostname: $(hostname)"

  if memory_cgroup_active; then
    echo "memory cgroup: active"
  else
    echo "memory cgroup: inactive, cmdline.txt $(add_cgroup_args "$cmdline" "$sudo")"
    reboot_needed=yes
  fi

  if ! command -v wg > /dev/null || ! command -v iptables > /dev/null; then
    $sudo env DEBIAN_FRONTEND=noninteractive apt-get update -qq < /dev/null
    $sudo env DEBIAN_FRONTEND=noninteractive apt-get install -y -qq wireguard-tools iptables < /dev/null > /dev/null
  fi
  echo "packages: wireguard-tools $(dpkg-query -W -f='${Version}' wireguard-tools), iptables $(dpkg-query -W -f='${Version}' iptables)"

  if ! $sudo test -s "$key"; then
    $sudo install -d -m 700 /etc/wireguard
    wg genkey | $sudo tee "$key" > /dev/null
    $sudo chmod 600 "$key"
    echo "wireguard key: created"
  fi
  echo "wireguard public key: $($sudo cat "$key" | wg pubkey)"

  echo "reboot needed: $reboot_needed"
}

[[ "${PREPARE_LIB_ONLY:-0}" == 1 ]] || main
