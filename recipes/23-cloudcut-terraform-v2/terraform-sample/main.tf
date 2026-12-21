# Synthetic AWS + Azure Terraform stack for Recipe 23 (CloudCut v2).
# Exercises: variables, locals, dynamic ingress blocks, count = 0 disabled resources,
# unresolved external variables, attack paths, and in-memory re-scan verified HCL diffs.
# Contains ZERO real secrets or credentials.

locals {
  ingress_rules = [
    { from = 22, to = 22, cidr = var.open_cidr },
    { from = 5432, to = 5432, cidr = var.open_cidr }
  ]

  overbroad_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect   = "Allow"
        Action   = "*"
        Resource = "*"
      }
    ]
  })
}

# ---------------------------------------------------------------------------
# AWS Synthetic Stack
# ---------------------------------------------------------------------------

provider "aws" {
  region = var.aws_region
}

resource "aws_vpc" "main" {
  cidr_block = "10.0.0.0/16"
}

resource "aws_internet_gateway" "gw" {
  vpc_id = aws_vpc.main.id
}

resource "aws_subnet" "public_a" {
  vpc_id                  = aws_vpc.main.id
  cidr_block              = "10.0.1.0/24"
  map_public_ip_on_launch = true
}

resource "aws_security_group" "web_sg" {
  name   = "example-web-sg"
  vpc_id = aws_vpc.main.id

  dynamic "ingress" {
    for_each = local.ingress_rules
    content {
      from_port   = ingress.value.from
      to_port     = ingress.value.to
      protocol    = "tcp"
      cidr_blocks = [ingress.value.cidr]
    }
  }

  # References an external variable without a default -> recorded in unresolved_assumptions
  ingress {
    from_port   = 443
    to_port     = 443
    protocol    = "tcp"
    cidr_blocks = [var.external_vpn_cidr]
  }
}

resource "aws_iam_role" "app_role" {
  name = "example-app-role"
  assume_role_policy = <<-EOF
    {
      "Version": "2012-10-17",
      "Statement": [
        {
          "Effect": "Allow",
          "Principal": "*",
          "Action": "sts:AssumeRole"
        }
      ]
    }
  EOF
}

resource "aws_iam_instance_profile" "app_profile" {
  name = "example-app-profile"
  role = aws_iam_role.app_role.name
}

resource "aws_iam_role_policy" "app_admin" {
  name   = "example-app-admin"
  role   = aws_iam_role.app_role.id
  policy = local.overbroad_policy
}

resource "aws_instance" "app_server" {
  ami                         = "ami-0123456789abcdef0"
  instance_type               = "t4g.small"
  subnet_id                   = aws_subnet.public_a.id
  vpc_security_group_ids      = [aws_security_group.web_sg.id]
  iam_instance_profile        = aws_iam_instance_profile.app_profile.name
  associate_public_ip_address = true
  depends_on                  = [aws_internet_gateway.gw]
}

# Disabled resource via count = 0 (var.enable_legacy_db defaults to false).
# CloudCut v2 suppresses findings on disabled resources to avoid false positives.
resource "aws_db_instance" "disabled_legacy_db" {
  count               = var.enable_legacy_db ? 1 : 0
  engine              = "postgres"
  publicly_accessible = true
  storage_encrypted   = false
}

resource "aws_db_instance" "prod_db" {
  engine                 = "postgres"
  publicly_accessible    = true
  storage_encrypted      = false
  vpc_security_group_ids = [aws_security_group.web_sg.id]
}

resource "aws_s3_bucket" "exports" {
  bucket = "example-cloudcut-exports"
  acl    = "public-read"
}

resource "aws_kms_key" "app_kms" {
  description         = "Synthetic demo KMS key"
  enable_key_rotation = false
}

# ---------------------------------------------------------------------------
# Azure Synthetic Stack
# ---------------------------------------------------------------------------

provider "azurerm" {
  features {}
}

resource "azurerm_network_security_group" "app_nsg" {
  name = "example-app-nsg"

  security_rule {
    name                   = "AllowSSH"
    priority               = 100
    direction              = "Inbound"
    access                 = "Allow"
    protocol               = "Tcp"
    source_address_prefix  = "Internet"
    destination_port_range = "22"
  }
}

resource "azurerm_storage_account" "datalake" {
  name                            = "exampledatalake01"
  allow_nested_items_to_be_public = true
  https_traffic_only_enabled      = false
  min_tls_version                 = "TLS1_0"
}

resource "azurerm_key_vault" "app_kv" {
  name                          = "example-app-kv"
  purge_protection_enabled      = false
  public_network_access_enabled = true
}
