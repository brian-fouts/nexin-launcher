# Run: cd infra/terraform/proxy && terraform test   (no AWS access needed: providers are mocked)

mock_provider "aws" {
  mock_resource "aws_vpc" {
    defaults = { ipv6_cidr_block = "2600:1f18:aaaa:bb00::/56" }
  }
  mock_data "aws_ec2_managed_prefix_list" {
    defaults = { id = "pl-cloudfront-v6" }
  }
}
mock_provider "random" {
  mock_resource "random_password" {
    defaults = { result = "S3CRET" }
  }
}

variables {
  create_instance     = true
  aws_profile         = "test"
  nodes_file          = "tests/fixtures/nodes.txt"
  pubkeys_file        = "tests/fixtures/keys.txt"
  wg_private_key_file = "tests/fixtures/wg.key"
  ssh_public_key_file = "tests/fixtures/ssh.pub"
}

run "inbound_surface_is_cloudfront_http_and_home_wireguard_only" {
  command = plan
  assert {
    condition     = length(aws_security_group.proxy.ingress) == 2
    error_message = "Exactly two inbound rules expected."
  }
  assert {
    condition = alltrue([for r in aws_security_group.proxy.ingress :
      r.protocol == "tcp" ? (
        r.from_port == 80 && r.to_port == 80 &&
        tolist(r.prefix_list_ids == null ? [] : r.prefix_list_ids) == tolist(["pl-cloudfront-v6"]) &&
        length(r.cidr_blocks == null ? [] : r.cidr_blocks) == 0 &&
        length(r.ipv6_cidr_blocks == null ? [] : r.ipv6_cidr_blocks) == 0
        ) : (
        r.protocol == "udp" && r.from_port == 51820 && r.to_port == 51820 &&
        tolist(r.ipv6_cidr_blocks == null ? [] : r.ipv6_cidr_blocks) == tolist(["2a02:a473:98a0::/64"]) &&
        length(r.cidr_blocks == null ? [] : r.cidr_blocks) == 0 &&
        length(r.prefix_list_ids == null ? [] : r.prefix_list_ids) == 0
      )
    ])
    error_message = "Inbound must be TCP 80 from the CloudFront prefix list and UDP 51820 from the home prefix only."
  }
  assert {
    condition     = alltrue([for r in aws_security_group.proxy.ingress : !(r.from_port <= 22 && r.to_port >= 22)])
    error_message = "SSH must not be open."
  }
  assert {
    condition     = alltrue([for r in aws_security_group.proxy.egress : length(r.cidr_blocks == null ? [] : r.cidr_blocks) == 0 && contains(["tcp", "udp"], r.protocol) && r.from_port == r.to_port && contains([443, 51820], r.from_port)])
    error_message = "Egress must be HTTPS and WireGuard only, IPv6 only."
  }
}

run "no_public_ipv4_and_hardened_instance" {
  command = plan
  assert {
    condition     = aws_instance.proxy[0].associate_public_ip_address == false && aws_subnet.proxy.ipv6_native && aws_subnet.proxy.map_public_ip_on_launch == false
    error_message = "Proxy must be IPv6-only with no public IPv4."
  }
  assert {
    condition     = aws_instance.proxy[0].metadata_options[0].http_tokens == "required" && aws_instance.proxy[0].metadata_options[0].http_put_response_hop_limit == 1
    error_message = "IMDSv2 must be required."
  }
  assert {
    condition     = aws_instance.proxy[0].credit_specification[0].cpu_credits == "standard"
    error_message = "T4g unlimited mode can add charges; use standard credits."
  }
  assert {
    condition     = aws_instance.proxy[0].instance_type == "t4g.nano" && aws_instance.proxy[0].root_block_device[0].volume_size == 8 && aws_instance.proxy[0].root_block_device[0].encrypted
    error_message = "Budget sizing: t4g.nano with an encrypted 8 GB disk."
  }
}

run "fixed_ipv6_endpoint_and_origin_record" {
  # apply against the mocked provider (no AWS calls) so the VPC IPv6 block is known
  command = apply
  # Only what the asserts need: the mocked CloudFront distribution has prevent_destroy, so it must not be created here.
  plan_options {
    target = [aws_route53_record.origin, aws_instance.proxy]
  }
  assert {
    condition     = local.proxy_ipv6 == "2600:1f18:aaaa:bb00::100"
    error_message = "Proxy IPv6 must be a fixed host in the subnet so rebuilds keep the endpoint."
  }
  assert {
    condition     = aws_route53_record.origin.type == "AAAA" && aws_route53_record.origin.records == toset(["2600:1f18:aaaa:bb00::100"])
    error_message = "Origin record must be an AAAA to the proxy."
  }
}

run "cloud_init_routes_only_to_active_workers" {
  command = plan
  assert {
    condition     = strcontains(aws_instance.proxy[0].user_data, "MTU = 1420")
    error_message = "wg0 needs MTU 1420: AWS jumbo frames would make wg-quick pick 8921."
  }
  assert {
    condition     = strcontains(aws_instance.proxy[0].user_data, "server w1 10.100.0.11:30080") && strcontains(aws_instance.proxy[0].user_data, "server w3 10.100.0.13:30080")
    error_message = "HAProxy must target every worker's Traefik NodePort."
  }
  assert {
    condition     = !strcontains(aws_instance.proxy[0].user_data, "10.100.0.12") && !strcontains(aws_instance.proxy[0].user_data, "10.100.0.1:") && !strcontains(aws_instance.proxy[0].user_data, "SRVKEY=")
    error_message = "Standby nodes and the control plane must not be peers or backends."
  }
  assert {
    condition     = strcontains(aws_instance.proxy[0].user_data, "PublicKey = W1KEY=") && strcontains(aws_instance.proxy[0].user_data, "AllowedIPs = 10.100.0.13/32")
    error_message = "WireGuard peers missing."
  }
  assert {
    condition     = !strcontains(aws_instance.proxy[0].user_data, "Endpoint =")
    error_message = "The proxy must not store any home endpoint."
  }
  assert {
    condition     = strcontains(aws_instance.proxy[0].user_data, "ListenAddress 10.100.0.2") && strcontains(aws_instance.proxy[0].user_data, "Address = 10.100.0.2/24")
    error_message = "sshd must listen on the WireGuard address only."
  }
  assert {
    condition     = strcontains(aws_instance.proxy[0].user_data, "unless { req.hdr(x-origin-verify) -m str S3CRET }") && strcontains(aws_instance.proxy[0].user_data, "http-response del-header Server")
    error_message = "HAProxy must require the origin secret and strip identifying headers."
  }
}

run "instance_toggle_off_creates_nothing" {
  command = plan
  variables {
    create_instance = false
  }
  assert {
    condition     = length(aws_instance.proxy) == 0
    error_message = "create_instance = false must create no instance."
  }
}

run "ecr_pull_user_is_pull_only" {
  command = plan
  assert {
    condition = alltrue([
      for s in jsondecode(aws_iam_user_policy.ecr_pull.policy).Statement :
      alltrue([for a in s.Action : contains(["ecr:GetAuthorizationToken", "ecr:BatchGetImage", "ecr:GetDownloadUrlForLayer", "ecr:BatchCheckLayerAvailability"], a)])
    ])
    error_message = "nexin-ecr-pull may only get tokens and pull images"
  }
  assert {
    condition = alltrue([
      for s in jsondecode(aws_iam_user_policy.ecr_pull.policy).Statement :
      s.Resource == "*" ? s.Action == ["ecr:GetAuthorizationToken"] : alltrue([for r in s.Resource : can(regex("repository/(loadstone-gaming|nexin)/\\*$", r))])
    ])
    error_message = "only GetAuthorizationToken may use Resource *"
  }
}

run "proxy_is_one_t4g_nano" {
  command = plan
  assert {
    condition     = length(aws_instance.proxy) == 1 && aws_instance.proxy[0].instance_type == "t4g.nano"
    error_message = "Exactly one t4g.nano proxy."
  }
}

run "cloudfront_origin_is_the_ipv6_proxy" {
  command = plan
  assert {
    condition = alltrue([
      for o in aws_cloudfront_distribution.main.origin :
      o.domain_name == aws_route53_record.origin.fqdn && one(o.custom_origin_config).http_port == 80 && one(o.custom_origin_config).origin_protocol_policy == "http-only" && one(o.custom_origin_config).ip_address_type == "ipv6"
    ])
    error_message = "CloudFront must reach the proxy via origin.loki-console.com on port 80 (HAProxy)."
  }
  assert {
    condition     = alltrue([for o in aws_cloudfront_distribution.main.origin : contains([for h in o.custom_header : h.name], "X-Origin-Verify")])
    error_message = "CloudFront must send X-Origin-Verify (HAProxy returns 403 without it)."
  }
}

run "towerdefense_served_by_the_apps_distribution" {
  command = plan
  assert {
    condition     = contains(aws_cloudfront_distribution.main.aliases, "towerdefense.loki-console.com")
    error_message = "towerdefense.loki-console.com must be an alias of the apps distribution"
  }
  assert {
    condition     = aws_route53_record.towerdefense.type == "CNAME" && aws_route53_record.towerdefense.allow_overwrite
    error_message = "towerdefense record must be a CNAME that takes over the existing record"
  }
}

run "checkers_has_its_own_host" {
  command = plan
  assert {
    condition     = contains(aws_cloudfront_distribution.main.aliases, "checkers.loki-console.com") && aws_route53_record.checkers.type == "CNAME"
    error_message = "checkers.loki-console.com must be a CNAME + alias of the apps distribution"
  }

  assert {
    condition     = contains(aws_cloudfront_distribution.main.aliases, "holdem.loki-console.com") && aws_route53_record.holdem.type == "CNAME"
    error_message = "holdem.loki-console.com must be a CNAME + alias of the apps distribution"
  }
}


run "holdem_has_its_own_ecr_repos_with_the_shared_lifecycle_policy" {
  command = plan
  assert {
    condition = alltrue([for k in ["holdem-backend", "holdem-frontend"] :
    aws_ecr_repository.holdem[k].name == "loadstone-gaming/${k}" && aws_ecr_repository.holdem[k].image_tag_mutability == "MUTABLE"])
    error_message = "Hold'em repos must be loadstone-gaming/holdem-{backend,frontend} and mutable (the stable tag moves)"
  }
  assert {
    condition     = jsondecode(aws_ecr_lifecycle_policy.holdem["holdem-backend"].policy).rules[0].selection.tagPatternList[0] == "stable"
    error_message = "Hold'em repos must protect the stable tag like the other repos"
  }
}

run "arcade_has_its_host_and_ecr_repos" {
  command = plan
  assert {
    condition     = contains(aws_cloudfront_distribution.main.aliases, "arcade.loki-console.com") && aws_route53_record.arcade.type == "CNAME"
    error_message = "arcade.loki-console.com must be a CNAME + alias of the apps distribution"
  }
  assert {
    condition = alltrue([for k in ["arcade-backend", "arcade-frontend"] :
    aws_ecr_repository.arcade[k].name == "loadstone-gaming/${k}" && aws_ecr_repository.arcade[k].image_tag_mutability == "MUTABLE"])
    error_message = "Arcade repos must be loadstone-gaming/arcade-{backend,frontend} and mutable (the stable tag moves)"
  }
}

run "grafana_has_its_host" {
  command = plan
  assert {
    condition     = contains(aws_cloudfront_distribution.main.aliases, "grafana.loki-console.com") && aws_route53_record.grafana.records == toset(["d2jajvd16pq1p2.cloudfront.net"])
    error_message = "grafana.loki-console.com must be a CNAME to + alias of the apps distribution"
  }
}

run "ecr_pull_user_can_pull_nexin_repos_too" {
  command = plan
  assert {
    condition = anytrue([
      for s in jsondecode(aws_iam_user_policy.ecr_pull.policy).Statement :
      contains(flatten([s.Resource]), "arn:aws:ecr:us-east-1:698077201572:repository/nexin/*")
    ])
    error_message = "the cluster must be able to pull from nexin/* (future repos)"
  }
}


run "private_art_lives_in_its_own_private_ecr_repo" {
  command = plan
  assert {
    condition     = aws_ecr_repository.art.name == "loadstone-gaming/art-private"
    error_message = "licensed art (Mixamo) ships in a private ECR image, never in the public git repo"
  }
  assert {
    condition     = aws_ecr_repository.art.image_tag_mutability == "IMMUTABLE"
    error_message = "art images are content-addressed: a tag must never be moved"
  }
  assert {
    condition = (
      jsondecode(aws_ecr_lifecycle_policy.art.policy).rules[0].selection.tagPatternList == ["pin-*"] &&
      jsondecode(aws_ecr_lifecycle_policy.art.policy).rules[0].selection.countNumber >= 100000
    )
    error_message = "pinned art (pin-*, every digest an art.lock pins) must never expire: rule 1 shields it from rule 2"
  }
  assert {
    condition = (
      jsondecode(aws_ecr_lifecycle_policy.art.policy).rules[1].rulePriority > jsondecode(aws_ecr_lifecycle_policy.art.policy).rules[0].rulePriority &&
      jsondecode(aws_ecr_lifecycle_policy.art.policy).rules[1].selection.tagStatus == "any" &&
      jsondecode(aws_ecr_lifecycle_policy.art.policy).rules[1].selection.countType == "sinceImagePushed" &&
      jsondecode(aws_ecr_lifecycle_policy.art.policy).rules[1].selection.countUnit == "days" &&
      jsondecode(aws_ecr_lifecycle_policy.art.policy).rules[1].selection.countNumber >= 1 &&
      jsondecode(aws_ecr_lifecycle_policy.art.policy).rules[1].selection.countNumber <= 3
    )
    error_message = "only the latest art stays: every unpinned image expires 1-3 days after its push (grace for an uncommitted art.lock)"
  }
}

run "ecr_ci_user_pushes_and_tags_images_only" {
  command = plan
  assert {
    condition = alltrue([
      for s in jsondecode(aws_iam_user_policy.ecr_ci.policy).Statement :
      alltrue([for a in s.Action : contains(["ecr:GetAuthorizationToken", "ecr:BatchGetImage", "ecr:GetDownloadUrlForLayer",
        "ecr:BatchCheckLayerAvailability", "ecr:DescribeImages", "ecr:InitiateLayerUpload", "ecr:UploadLayerPart",
      "ecr:CompleteLayerUpload", "ecr:PutImage"], a)])
    ])
    error_message = "nexin-ecr-ci may only push, read and tag images (no deletes, no repository changes)"
  }
  assert {
    condition = alltrue([
      for s in jsondecode(aws_iam_user_policy.ecr_ci.policy).Statement :
      s.Resource == "*" ? s.Action == ["ecr:GetAuthorizationToken"] : alltrue([for r in s.Resource : can(regex("repository/(loadstone-gaming|nexin)/\\*$", r))])
    ])
    error_message = "only GetAuthorizationToken may use Resource *"
  }
}

run "private_sfx_repo_is_immutable_and_trimmed" {
  command = plan
  assert {
    condition     = aws_ecr_repository.private_sfx.name == "nexin/private-sfx" && aws_ecr_repository.private_sfx.image_tag_mutability == "IMMUTABLE"
    error_message = "nexin/private-sfx: tags are content hashes, so immutable"
  }
  assert {
    condition     = jsondecode(aws_ecr_lifecycle_policy.private_sfx.policy).rules[0].selection.countNumber == 10
    error_message = "keep the 10 newest sfx images"
  }
}

run "venue_has_its_host" {
  command = plan
  assert {
    condition     = contains(aws_cloudfront_distribution.main.aliases, "venue.loki-console.com") && aws_route53_record.venue.type == "CNAME"
    error_message = "venue.loki-console.com must be a CNAME + alias of the apps distribution"
  }
}
