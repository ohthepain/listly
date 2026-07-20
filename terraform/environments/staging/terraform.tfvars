environment = "staging"

# Must match the S3 bucket from: terraform -chdir=bootstrap output -raw state_bucket
network_state_bucket = "listly-tf-state-320205321328"

# ACM certificate for staging.listly.live in eu-central-1
alb_certificate_arn = "arn:aws:acm:eu-central-1:ACCOUNT_ID:certificate/CERT_ID"

ecs_desired_count = 1
# Playwright + Chromium needs more memory than a typical SSR app.
ecs_cpu           = 512
ecs_memory        = 4096

db_instance_class            = "db.t4g.micro"
db_backup_retention_days     = 1
db_multi_az                  = false
db_skip_final_snapshot       = true
db_deletion_protection       = false

ses_from_email = "no-reply@staging.listly.live"

# Optional: existing Secrets Manager ARNs for third-party credentials
# google_client_id_secret_arn     = "arn:aws:secretsmanager:eu-central-1:ACCOUNT_ID:secret:..."
# google_client_secret_secret_arn = "arn:aws:secretsmanager:eu-central-1:ACCOUNT_ID:secret:..."
# maptiler_api_key_secret_arn     = "arn:aws:secretsmanager:eu-central-1:ACCOUNT_ID:secret:..."
# airbnb_cookie_secret_arn          = "arn:aws:secretsmanager:eu-central-1:ACCOUNT_ID:secret:..."
