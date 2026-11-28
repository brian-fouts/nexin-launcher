variable "aws_profile" {
  description = "Local AWS CLI profile for account 698077201572."
  type        = string
}

variable "home_ipv6_prefix" {
  description = "Home LAN IPv6 prefix. The only source allowed to reach WireGuard (UDP 51820). Update it if the ISP renumbers."
  type        = string
  default     = "2a02:a473:98a0::/64"
  validation {
    condition     = can(cidrhost(var.home_ipv6_prefix, 0)) && strcontains(var.home_ipv6_prefix, ":")
    error_message = "home_ipv6_prefix must be an IPv6 CIDR."
  }
}

variable "ami_id" {
  description = "Debian 13 arm64 (owner 136693071363). Pinned so a new image never replaces the instance by itself; unattended-upgrades keeps it patched."
  type        = string
  default     = "ami-069529ef0bf4146f9" # debian-13-arm64-20261123-2671
}

variable "instance_type" {
  type    = string
  default = "t4g.nano"
}

variable "availability_zone" {
  type    = string
  default = "us-east-1a"
}

variable "hosted_zone_id" {
  description = "loki-console.com"
  type        = string
  default     = "Z10265473P519EB25BXZP"
}

variable "origin_record_name" {
  description = "AAAA record CloudFront uses to reach the proxy (CloudFront IPv6 origins need a hostname)."
  type        = string
  default     = "origin.loki-console.com"
}

variable "ssh_public_key_file" {
  description = "Key allowed to log in as admin. sshd only listens on the WireGuard address."
  type        = string
  default     = "~/.ssh/id_ed25519.pub"
}

variable "wg_private_key_file" {
  description = "Proxy WireGuard private key (gitignored). Kept outside the instance so a rebuild keeps the same key."
  type        = string
  default     = "../../secrets/proxy-wg.key"
}

variable "nodes_file" {
  description = "Node table. Empty = infra/nodes/nodes.txt."
  type        = string
  default     = ""
}

variable "pubkeys_file" {
  description = "WireGuard public keys. Empty = infra/nodes/wg-pubkeys.txt."
  type        = string
  default     = ""
}

variable "traefik_node_port" {
  description = "NodePort of Traefik's web entrypoint on the workers."
  type        = number
  default     = 30080
}

variable "create_instance" {
  description = "Create the new t4g.nano proxy. Off: today the existing t2.micro i-058219032ffdc2b2b is the proxy (configured by infra/nodes/proxy.sh). Turning this on is the cost-reduction action item in CLAUDE.md; then switch CloudFront to origin_record_name and retire the t2.micro."
  type        = bool
  default     = false
}
