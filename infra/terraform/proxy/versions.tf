terraform {
  required_version = ">= 1.7.0"
  required_providers {
    aws    = { source = "hashicorp/aws", version = "~> 6.0" }
    random = { source = "hashicorp/random", version = "~> 3.6" }
  }
  # Local state for now (gitignored). Move to the S3 backend from CLAUDE.md "Repo layout" later.
}

provider "aws" {
  region              = "us-east-1"
  profile             = var.aws_profile
  allowed_account_ids = ["698077201572"] # refuse to run against any other account
  default_tags {
    tags = { project = "nexin-launcher", managed-by = "terraform", component = "proxy" }
  }
}
