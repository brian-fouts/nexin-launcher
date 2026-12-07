# The existing CloudFront distribution for matchmaker./game./discord-bot.loki-console.com, brought under
# Terraform (imported, see cloudfront_generated.tf) so the origin secret goes from Terraform state straight to
# CloudFront without being copied by hand.
# Imported 2026-11-28 (import block removed afterwards; it breaks `terraform test` with mocked providers).

# Imported 2026-11-28 with `terraform plan -generate-config-out` and reviewed. Origin: the t4g.nano proxy (origin.loki-console.com, AAAA, HAProxy on port 80); was the t2.micro on 8008.
resource "aws_cloudfront_distribution" "main" {
  lifecycle {
    prevent_destroy = true
  }
  aliases                         = ["discord-bot.loki-console.com", "game-api.loki-console.com", "game.loki-console.com", "matchmaker-api.loki-console.com", "matchmaker.loki-console.com", "towerdefense.loki-console.com", "checkers.loki-console.com", "holdem.loki-console.com", "arcade.loki-console.com", "bounty-hunters.loki-console.com", "chonk-sticks.loki-console.com", "castle-squabble.loki-console.com", "bling-my-grunt.loki-console.com", "ice-shenanigans.loki-console.com", "polar-pickup.loki-console.com", "sugar-rush.loki-console.com"]
  anycast_ip_list_id              = null
  comment                         = null
  continuous_deployment_policy_id = null
  default_root_object             = null
  enabled                         = true
  http_version                    = "http2"
  is_ipv6_enabled                 = true
  price_class                     = "PriceClass_All"
  retain_on_delete                = false
  staging                         = false
  tags = {
    Name = "nexin-launcher"
  }
  wait_for_deployment = true
  web_acl_id          = "arn:aws:wafv2:us-east-1:698077201572:global/webacl/CreatedByCloudFront-459ffd05/635b979d-00e8-4881-8aa0-46d47910c1ff"
  default_cache_behavior {
    allowed_methods            = ["DELETE", "GET", "HEAD", "OPTIONS", "PATCH", "POST", "PUT"]
    cache_policy_id            = "83da9c7e-98b4-4e11-a168-04f0df8e2c65"
    cached_methods             = ["GET", "HEAD"]
    compress                   = true
    default_ttl                = 0
    field_level_encryption_id  = null
    max_ttl                    = 0
    min_ttl                    = 0
    origin_request_policy_id   = "216adef6-5c7f-47e4-b989-5492eafa07d3"
    realtime_log_config_arn    = null
    response_headers_policy_id = null
    smooth_streaming           = false
    target_origin_id           = "nexin-proxy"
    trusted_key_groups         = []
    trusted_signers            = []
    viewer_protocol_policy     = "redirect-to-https"
    grpc_config {
      enabled = false
    }
  }
  origin {
    connection_attempts         = 3
    connection_timeout          = 10
    domain_name                 = aws_route53_record.origin.fqdn # AAAA -> the t4g.nano (IPv6-only)
    origin_access_control_id    = null
    origin_id                   = "nexin-proxy"
    origin_path                 = null
    response_completion_timeout = 0
    # Only this distribution knows the value; HAProxy on the proxy refuses requests without it.
    custom_header {
      name  = "X-Origin-Verify"
      value = random_password.origin_verify.result
    }
    custom_origin_config {
      http_port                = 80
      https_port               = 443
      ip_address_type          = "ipv6" # the proxy has only an AAAA record (no public IPv4)
      origin_keepalive_timeout = 5
      origin_protocol_policy   = "http-only"
      origin_read_timeout      = 30
      origin_ssl_protocols     = ["SSLv3", "TLSv1", "TLSv1.1", "TLSv1.2"]
    }
  }
  restrictions {
    geo_restriction {
      locations        = []
      restriction_type = "none"
    }
  }
  viewer_certificate {
    acm_certificate_arn            = "arn:aws:acm:us-east-1:698077201572:certificate/1f0a75d0-bf19-4ff0-b45f-f35952f581c4"
    cloudfront_default_certificate = false
    iam_certificate_id             = null
    minimum_protocol_version       = "TLSv1.2_2021"
    ssl_support_method             = "sni-only"
  }
}
