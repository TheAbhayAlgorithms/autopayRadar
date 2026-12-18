# AutoPayRadar Terraform Skeleton (India Data Residency: ap-south-1)
terraform {
  required_version = ">= 1.6.0"
  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 5.0"
    }
  }
}

provider "aws" {
  region = var.aws_region
}

variable "aws_region" {
  description = "India data residency region for financial data"
  type        = string
  default     = "ap-south-1"
}

variable "environment" {
  type    = string
  default = "staging"
}

resource "aws_kms_key" "autopayradar_envelope" {
  description             = "AutoPayRadar envelope encryption key for PII and tokens"
  deletion_window_in_days = 30
  enable_key_rotation     = true
  tags = {
    Project     = "autopayradar"
    Environment = var.environment
    Compliance  = "DPDP-2023"
  }
}

output "kms_key_arn" {
  value = aws_kms_key.autopayradar_envelope.arn
}
