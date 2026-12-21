# Synthetic multi-cloud Terraform variables for Recipe 23 (CloudCut v2)
# Contains ZERO real secrets or credentials.

variable "aws_region" {
  type        = string
  description = "Target AWS region for synthetic demo resources."
  default     = "eu-north-1"
}

variable "open_cidr" {
  type        = string
  description = "Intentional wide CIDR demonstrating variable resolution into dynamic ingress blocks."
  default     = "0.0.0.0/0"
}

variable "enable_legacy_db" {
  type        = bool
  description = "Controls count = 0 disabled resource suppression (must produce zero findings when false)."
  default     = false
}

# Intentionally has NO default value so CloudCut v2 records it explicitly
# in `unresolved_assumptions` instead of silently guessing runtime values.
variable "external_vpn_cidr" {
  type        = string
  description = "Externally supplied corporate VPN CIDR (unresolved at static scan time)."
}
