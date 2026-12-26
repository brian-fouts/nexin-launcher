# AWS proxy: a plain router. CloudFront -> HAProxy (IPv6, port 80) -> WireGuard -> Traefik on the home workers.
# No public IPv4, no SSH port, no IAM role. See CLAUDE.md "Network design".

locals {
  nodes_file   = var.nodes_file != "" ? var.nodes_file : "${path.module}/../../nodes/nodes.txt"
  pubkeys_file = var.pubkeys_file != "" ? var.pubkeys_file : "${path.module}/../../nodes/wg-pubkeys.txt"

  # Rows of "name lan_ip role wg_ip ssh_user", comments and blank lines dropped.
  node_rows = [for l in split("\n", file(local.nodes_file)) : split(" ", replace(trimspace(l), "/\\s+/", " "))
  if trimspace(l) != "" && !startswith(trimspace(l), "#")]
  key_rows = [for l in split("\n", file(local.pubkeys_file)) : split(" ", replace(trimspace(l), "/\\s+/", " "))
  if trimspace(l) != "" && !startswith(trimspace(l), "#")]
  pubkeys = { for r in local.key_rows : r[0] => r[1] }

  workers     = { for r in local.node_rows : r[0] => { wg_ip = r[3], pubkey = local.pubkeys[r[0]] } if r[2] == "worker" }
  proxy_wg_ip = one([for r in local.node_rows : r[3] if r[2] == "proxy"])

  # Fixed address inside the subnet, so a rebuilt instance keeps the endpoint the home nodes dial.
  proxy_ipv6 = cidrhost(aws_subnet.proxy.ipv6_cidr_block, 256)
}

resource "random_password" "origin_verify" {
  length  = 40
  special = false
}

resource "aws_vpc" "proxy" {
  cidr_block                       = "10.200.0.0/24" # required by AWS; unused (IPv6-only subnet)
  assign_generated_ipv6_cidr_block = true
  enable_dns_support               = true
  enable_dns_hostnames             = true
  tags                             = { Name = "nexin-proxy" }
}

resource "aws_internet_gateway" "proxy" {
  vpc_id = aws_vpc.proxy.id
  tags   = { Name = "nexin-proxy" }
}

resource "aws_subnet" "proxy" {
  vpc_id                                         = aws_vpc.proxy.id
  availability_zone                              = var.availability_zone
  ipv6_native                                    = true
  ipv6_cidr_block                                = cidrsubnet(aws_vpc.proxy.ipv6_cidr_block, 8, 0)
  assign_ipv6_address_on_creation                = true
  map_public_ip_on_launch                        = false
  enable_resource_name_dns_aaaa_record_on_launch = true
  tags                                           = { Name = "nexin-proxy" }
}

resource "aws_route_table" "proxy" {
  vpc_id = aws_vpc.proxy.id
  route {
    ipv6_cidr_block = "::/0"
    gateway_id      = aws_internet_gateway.proxy.id
  }
  tags = { Name = "nexin-proxy" }
}

resource "aws_route_table_association" "proxy" {
  subnet_id      = aws_subnet.proxy.id
  route_table_id = aws_route_table.proxy.id
}

data "aws_ec2_managed_prefix_list" "cloudfront_ipv6" {
  name = "com.amazonaws.global.ipv6.cloudfront.origin-facing"
}

# The whole inbound surface: HTTP from CloudFront, WireGuard from home. Nothing else, no IPv4.
resource "aws_security_group" "proxy" {
  name        = "nexin-proxy"
  description = "CloudFront HTTP and home WireGuard only"
  vpc_id      = aws_vpc.proxy.id

  ingress {
    description     = "HTTP from CloudFront origin-facing servers (IPv6)"
    protocol        = "tcp"
    from_port       = 80
    to_port         = 80
    prefix_list_ids = [data.aws_ec2_managed_prefix_list.cloudfront_ipv6.id]
  }
  ingress {
    description      = "WireGuard from the home network"
    protocol         = "udp"
    from_port        = 51820
    to_port          = 51820
    ipv6_cidr_blocks = [var.home_ipv6_prefix]
  }

  egress {
    description      = "HTTPS for security updates (deb.debian.org, security.debian.org)"
    protocol         = "tcp"
    from_port        = 443
    to_port          = 443
    ipv6_cidr_blocks = ["::/0"]
  }
  egress {
    description      = "WireGuard to the home network"
    protocol         = "udp"
    from_port        = 51820
    to_port          = 51820
    ipv6_cidr_blocks = [var.home_ipv6_prefix]
  }

  tags = { Name = "nexin-proxy" }
}

resource "aws_instance" "proxy" {
  count = var.create_instance ? 1 : 0

  ami                         = var.ami_id
  instance_type               = var.instance_type
  subnet_id                   = aws_subnet.proxy.id
  vpc_security_group_ids      = [aws_security_group.proxy.id]
  associate_public_ip_address = false
  ipv6_addresses              = [local.proxy_ipv6]
  monitoring                  = false

  user_data = templatefile("${path.module}/cloud-init.yaml.tftpl", {
    wg_address     = local.proxy_wg_ip
    wg_private_key = trimspace(file(pathexpand(var.wg_private_key_file)))
    workers        = local.workers
    node_port      = var.traefik_node_port
    origin_secret  = random_password.origin_verify.result
    ssh_public_key = trimspace(file(pathexpand(var.ssh_public_key_file)))
  })
  user_data_replace_on_change = true

  credit_specification {
    cpu_credits = "standard" # no surprise charges from sustained CPU
  }

  metadata_options {
    http_endpoint               = "enabled"
    http_protocol_ipv6          = "enabled"
    http_tokens                 = "required"
    http_put_response_hop_limit = 1
    instance_metadata_tags      = "disabled"
  }

  root_block_device {
    volume_type = "gp3"
    volume_size = 8
    encrypted   = true
  }

  private_dns_name_options {
    hostname_type                        = "resource-name"
    enable_resource_name_dns_aaaa_record = true
    enable_resource_name_dns_a_record    = false
  }

  tags = { Name = "nexin-proxy" }
}

resource "aws_route53_record" "origin" {
  zone_id = var.hosted_zone_id
  name    = var.origin_record_name
  type    = "AAAA"
  ttl     = 300
  records = [local.proxy_ipv6]
}

# Tower Defense on the cluster (matchmaker v2 build step 6): same distribution as the other app hosts. The record
# existed before (pointing at the play. distribution, which doesn't serve it), so Terraform takes it over.
resource "aws_route53_record" "towerdefense" {
  zone_id = var.hosted_zone_id
  name    = "towerdefense.loki-console.com"
  type    = "CNAME"
  ttl     = 300
  # Literal, not a reference: CloudFront only accepts the alias once DNS already points at it, so this record has to be
  # applied before the distribution (a reference would make the distribution a dependency).
  records         = ["d2jajvd16pq1p2.cloudfront.net"]
  allow_overwrite = true
}

# Checkers' own host (replaces game.loki-console.com, which made sense when there was only one game).
resource "aws_route53_record" "checkers" {
  zone_id = var.hosted_zone_id
  name    = "checkers.loki-console.com"
  type    = "CNAME"
  ttl     = 300
  # Literal for the same reason as towerdefense: DNS must point at the distribution before it accepts the alias.
  records = ["d2jajvd16pq1p2.cloudfront.net"]
}

# Texas Hold'em (docs/holdem-architecture.md §5): same distribution as the other app hosts.
resource "aws_route53_record" "holdem" {
  zone_id = var.hosted_zone_id
  name    = "holdem.loki-console.com"
  type    = "CNAME"
  ttl     = 300
  # Literal for the same reason as towerdefense: DNS must point at the distribution before it accepts the alias.
  records = ["d2jajvd16pq1p2.cloudfront.net"]
}


# Nexin Arcade (docs/arcade/README.md): seven games on one host, same distribution as the other app hosts.
resource "aws_route53_record" "arcade" {
  zone_id = var.hosted_zone_id
  name    = "arcade.loki-console.com"
  type    = "CNAME"
  ttl     = 300
  # Literal for the same reason as towerdefense: DNS must point at the distribution before it accepts the alias.
  records = ["d2jajvd16pq1p2.cloudfront.net"]
}

# Grafana (docs/monitoring.md): cluster load dashboards, login required. Same distribution as the app hosts.
resource "aws_route53_record" "grafana" {
  zone_id = var.hosted_zone_id
  name    = "grafana.loki-console.com"
  type    = "CNAME"
  ttl     = 300
  # Literal for the same reason as towerdefense: DNS must point at the distribution before it accepts the alias.
  records = ["d2jajvd16pq1p2.cloudfront.net"]
}

# Venue, the owner's concert agenda (its own project, ~/repos/Venue; not a game): same distribution as the other app hosts.
resource "aws_route53_record" "venue" {
  zone_id = var.hosted_zone_id
  name    = "venue.loki-console.com"
  type    = "CNAME"
  ttl     = 300
  # Literal for the same reason as towerdefense: DNS must point at the distribution before it accepts the alias.
  records = ["d2jajvd16pq1p2.cloudfront.net"]
}
