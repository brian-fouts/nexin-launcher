# The real-time games built on shared/ (shared/README.md, scripts/games.sh): each game is its own backend + frontend,
# so each has its own two image repos and its own host. Keep this list in step with scripts/games.sh.
locals {
  gamekit_games = ["bounty-hunters", "chonk-sticks", "castle-squabble", "bling-my-grunt", "ice-shenanigans",
  "polar-pickup", "sugar-rush"]
  gamekit_repos = flatten([for g in local.gamekit_games : ["${g}-backend", "${g}-frontend"]])
}

# Same lifecycle policy as the others (infra/ecr/lifecycle-policy.json): keep `stable` + the 20 newest tagged images.
resource "aws_ecr_repository" "games" {
  for_each             = toset(local.gamekit_repos)
  name                 = "loadstone-gaming/${each.key}"
  image_tag_mutability = "MUTABLE" # deploy.sh moves the `stable` tag
}

resource "aws_ecr_lifecycle_policy" "games" {
  for_each   = aws_ecr_repository.games
  repository = each.value.name
  policy     = file("${path.module}/../../ecr/lifecycle-policy.json")
}

# <slug>.loki-console.com for every game: same distribution as the other app hosts (aliases in cloudfront.tf).
resource "aws_route53_record" "games" {
  for_each = toset(local.gamekit_games)
  zone_id  = var.hosted_zone_id
  name     = "${each.key}.loki-console.com"
  type     = "CNAME"
  ttl      = 300
  # Literal for the same reason as towerdefense: DNS must point at the distribution before it accepts the alias.
  records = ["d2jajvd16pq1p2.cloudfront.net"]
}
