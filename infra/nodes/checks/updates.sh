# Security updates install themselves on a home node from now on, and everything waiting is installed now. Safe to rerun.
# Run with: infra/nodes/run.sh updates [role...]      (docs/vulnerabilities.md; owner rule 2026-12-26)
# Never reboots: it says when one is needed. Workers: one at a time, drained first. Orange Pi: ask the owner.
# The AWS proxy has the same setup from its cloud-init.
main() {
  export DEBIAN_FRONTEND=noninteractive
  local apt="sudo -E apt-get -y -q -o Dpkg::Options::=--force-confold -o DPkg::Lock::Timeout=120"
  $apt update > /dev/null || return 1
  $apt install unattended-upgrades > /dev/null || return 1
  # Debian's own default installs security updates daily; make sure it is on, and never reboots by itself
  printf 'APT::Periodic::Update-Package-Lists "1";\nAPT::Periodic::Unattended-Upgrade "1";\n' |
    sudo tee /etc/apt/apt.conf.d/20auto-upgrades > /dev/null
  printf 'Unattended-Upgrade::Automatic-Reboot "false";\n' | sudo tee /etc/apt/apt.conf.d/52nexin > /dev/null
  $apt dist-upgrade 2>&1 | grep -E '^[0-9]+ upgraded|^E:'
  echo "auto updates: $(systemctl is-enabled unattended-upgrades) waiting: $(apt list --upgradable 2> /dev/null | grep -c upgradable)"
  local new; new=$(ls -1t /lib/modules | grep -F "$(uname -r | sed 's/^[0-9.]*//')" | sort -V | tail -1)
  # an Orange Pi kernel keeps its name between builds: only the package's own note tells (new is empty there)
  [[ -e /var/run/reboot-required || ( -n "$new" && "$new" != "$(uname -r)" ) ]] && echo "reboot needed: runs $(uname -r), newest ${new:-the installed one}"
  return 0
}
main < /dev/null
