# Hold'em images (docs/holdem-architecture.md). The older loadstone-gaming/* repos were made by hand; new ones live here.
# Same lifecycle policy as the others (infra/ecr/lifecycle-policy.json): keep `stable` + the 20 newest tagged images.
resource "aws_ecr_repository" "holdem" {
  for_each             = toset(["holdem-backend", "holdem-frontend"])
  name                 = "loadstone-gaming/${each.key}"
  image_tag_mutability = "MUTABLE" # deploy.sh moves the `stable` tag
}

resource "aws_ecr_lifecycle_policy" "holdem" {
  for_each   = aws_ecr_repository.holdem
  repository = each.value.name
  policy     = file("${path.module}/../../ecr/lifecycle-policy.json")
}
