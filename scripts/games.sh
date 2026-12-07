# The real-time games built on the shared game kit (shared/README.md). Each one is its own service pair
# <slug>-backend + <slug>-frontend, namespace <slug>, host <slug>.loki-console.com, secrets infra/secrets/<slug>.env.
# Sourced by scripts/build-push.sh, scripts/deploy.sh, scripts/test-backend.sh and infra/k8s/apply.sh.
# Format: slug:launcher name
GAMEKIT_GAMES=(
  "bounty-hunters:Bounty Hunters"
  "chonk-sticks:Chonk Sticks"
  "castle-squabble:Castle Squabble"
  "bling-my-grunt:Bling My Grunt"
  "ice-shenanigans:Ice Shenanigans"
  "polar-pickup:Polar Pickup"
  "sugar-rush:Shroom World"
)

gamekit_slugs() { local g; for g in "${GAMEKIT_GAMES[@]}"; do echo "${g%%:*}"; done; }

is_gamekit_service() { # service -> 0 if it is <slug>-backend or <slug>-frontend of a gamekit game
  local s
  for s in $(gamekit_slugs); do [[ "$1" == "$s-backend" || "$1" == "$s-frontend" ]] && return 0; done
  return 1
}
