# RETIRED: the old arcade (one backend + one frontend for all seven games), replaced by one pair per game
# (ecr-games.tf). Kept until the cutover is done; removing these resources deletes the repos and their images.
# Same lifecycle policy as the others (infra/ecr/lifecycle-policy.json): keep `stable` + the 20 newest tagged images.
resource "aws_ecr_repository" "arcade" {
  for_each             = toset(["arcade-backend", "arcade-frontend"])
  name                 = "loadstone-gaming/${each.key}"
  image_tag_mutability = "MUTABLE" # deploy.sh moves the `stable` tag
}

resource "aws_ecr_lifecycle_policy" "arcade" {
  for_each   = aws_ecr_repository.arcade
  repository = each.value.name
  policy     = file("${path.module}/../../ecr/lifecycle-policy.json")
}
