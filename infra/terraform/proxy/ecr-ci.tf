# CircleCI deploys (docs/deploys.md, owner 2026-12-19). One IAM user for the whole pipeline: the cloud build jobs push
# images (CircleCI project env AWS_ACCESS_KEY_ID/SECRET), the in-cluster deploy job reads tags and moves `stable`
# (circleci.env, copied into the cluster by infra/k8s/apply.sh). Images only: no delete, no repository changes, no
# other AWS service. The secret key lands in the (local, gitignored) state and is never printed.
resource "aws_iam_user" "ecr_ci" {
  name = "nexin-ecr-ci"
}

resource "aws_iam_user_policy" "ecr_ci" {
  name = "ecr-push-and-tag"
  user = aws_iam_user.ecr_ci.name
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      { Sid = "Token", Effect = "Allow", Action = ["ecr:GetAuthorizationToken"], Resource = "*" },
      {
        Sid    = "PushPullTag"
        Effect = "Allow"
        Action = [
          "ecr:BatchGetImage", "ecr:GetDownloadUrlForLayer", "ecr:BatchCheckLayerAvailability", "ecr:DescribeImages",
          "ecr:InitiateLayerUpload", "ecr:UploadLayerPart", "ecr:CompleteLayerUpload", "ecr:PutImage",
        ]
        Resource = ["arn:aws:ecr:us-east-1:698077201572:repository/loadstone-gaming/*", "arn:aws:ecr:us-east-1:698077201572:repository/nexin/*"]
      },
    ]
  })
}

resource "aws_iam_access_key" "ecr_ci" {
  user = aws_iam_user.ecr_ci.name
}

output "ecr_ci_access_key_id" {
  value = aws_iam_access_key.ecr_ci.id
}

output "ecr_ci_secret_access_key" {
  value     = aws_iam_access_key.ecr_ci.secret
  sensitive = true
}

# Epidemic Sound files (licensed, not for a public repo) for the CircleCI frontend builds: a FROM-scratch image per
# content hash (scripts/private-sfx.sh push); private-sfx.lock in git names the one builds use. Tiny (<1 MB each).
resource "aws_ecr_repository" "private_sfx" {
  name                 = "nexin/private-sfx"
  image_tag_mutability = "IMMUTABLE"
}

resource "aws_ecr_lifecycle_policy" "private_sfx" {
  repository = aws_ecr_repository.private_sfx.name
  policy = jsonencode({
    rules = [{
      rulePriority = 1
      description  = "Keep the 10 newest sfx images (the lock names the newest; older ones let a revert still build)"
      selection    = { tagStatus = "tagged", tagPatternList = ["*"], countType = "imageCountMoreThan", countNumber = 10 }
      action       = { type = "expire" }
    }]
  })
}
