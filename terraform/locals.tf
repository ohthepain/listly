locals {
  name_prefix = "${var.project_name}-${var.environment}"
  is_prod     = var.environment == "production"

  better_auth_url = local.is_prod ? "https://listly.live" : "https://staging.listly.live"

  database_url = "postgresql://${var.db_username}:${random_password.db.result}@${aws_db_instance.main.address}:5432/${var.db_name}?sslmode=require"
}

check "workspace_matches_environment" {
  assert {
    condition     = terraform.workspace == var.environment
    error_message = "Terraform workspace (${terraform.workspace}) must match var.environment (${var.environment}). Use: terraform workspace select ${var.environment}"
  }
}

check "google_auth_configured" {
  assert {
    condition = !var.google_auth_enabled || (
      var.google_client_id_secret_arn != "" && var.google_client_secret_secret_arn != ""
    )
    error_message = "google_auth_enabled is true but google_client_id_secret_arn and google_client_secret_secret_arn are unset. Add ARNs to environments/${var.environment}/terraform.tfvars, or run scripts/set-google-oauth-secrets.sh ${var.environment} after deploy."
  }
}

data "terraform_remote_state" "network" {
  backend   = "s3"
  workspace = "default"

  config = {
    bucket = var.network_state_bucket
    key    = var.network_state_key
    region = var.aws_region
  }
}

data "aws_caller_identity" "current" {}

data "aws_region" "current" {}
