# Arcade images (docs/arcade/README.md): one backend + one frontend serve all seven arcade games.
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
