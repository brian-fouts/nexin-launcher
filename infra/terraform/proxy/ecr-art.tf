# Private art (docs/art/README.md): licensed assets that may ship inside our games but must not be published as
# loose files (Mixamo characters), so they can't live in this public repository. They travel as a FROM-scratch image
# in this private ECR repo, tagged by content hash; <service>/art.lock (in git) pins the digest a build copies from
# (scripts/art-image.sh builds and pushes one; build-push.sh passes it to the build).
resource "aws_ecr_repository" "art" {
  name                 = "loadstone-gaming/art-private"
  image_tag_mutability = "IMMUTABLE"
}

resource "aws_ecr_lifecycle_policy" "art" {
  repository = aws_ecr_repository.art.name
  # its own policy: pin-* images (any art.lock ever pinned, scripts/art-image.sh) never expire (2026-12-11)
  policy = file("${path.module}/../../ecr/art-lifecycle-policy.json")
}
