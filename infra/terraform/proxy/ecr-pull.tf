# Pull-only credentials for the home cluster (used by the ecr-refresh CronJob in infra/k8s/ecr-refresh).
# Can read images from loadstone-gaming/* and nexin/* and nothing else. The secret key lands in the (local, gitignored) state;
# infra/k8s/apply.sh copies it into the cluster without printing it.
resource "aws_iam_user" "ecr_pull" {
  name = "nexin-ecr-pull"
}

resource "aws_iam_user_policy" "ecr_pull" {
  name = "ecr-pull-only"
  user = aws_iam_user.ecr_pull.name
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      { Sid = "Token", Effect = "Allow", Action = ["ecr:GetAuthorizationToken"], Resource = "*" },
      {
        Sid      = "Pull"
        Effect   = "Allow"
        Action   = ["ecr:BatchGetImage", "ecr:GetDownloadUrlForLayer", "ecr:BatchCheckLayerAvailability"]
        Resource = ["arn:aws:ecr:us-east-1:698077201572:repository/loadstone-gaming/*", "arn:aws:ecr:us-east-1:698077201572:repository/nexin/*"]
      },
    ]
  })
}

resource "aws_iam_access_key" "ecr_pull" {
  user = aws_iam_user.ecr_pull.name
}

output "ecr_pull_access_key_id" {
  value = aws_iam_access_key.ecr_pull.id
}

output "ecr_pull_secret_access_key" {
  value     = aws_iam_access_key.ecr_pull.secret
  sensitive = true
}
