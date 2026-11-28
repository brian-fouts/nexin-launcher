output "proxy_ipv6" {
  description = "Put in nodes.txt as the proxy's lan_ip, in [brackets]."
  value       = local.proxy_ipv6
}

output "origin_hostname" {
  value = aws_route53_record.origin.fqdn
}

output "origin_verify_header" {
  description = "CloudFront must send X-Origin-Verify with this value; HAProxy refuses anything else."
  value       = random_password.origin_verify.result
  sensitive   = true
}

output "instance_id" {
  value = one(aws_instance.proxy[*].id)
}
