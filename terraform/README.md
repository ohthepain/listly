# AWS infrastructure (Terraform)

Layout:

1. **`bootstrap/`** — run once locally with the **local** backend. Creates versioned S3 state bucket (`{project}-tf-state-{account_id}`) and DynamoDB table `{project}-terraform-locks`.
2. **`network/`** — shared VPC (2 public AZs, IGW, no NAT), plus a **shared** ECR repository `listly-app`. Remote state in S3 key `network/terraform.tfstate`.
3. **`/` (this directory)** — application stack per **workspace** `staging` and `production`. Single S3 key `app/terraform.tfstate` with workspace isolation. Reads VPC + ECR from the network state.

Region: **eu-central-1**. Compute: **ECS Fargate ARM64 (Graviton)**. App listens on port **3000**.

Public URLs:

| Environment | Domain |
|-------------|--------|
| staging | https://staging.listly.live |
| production | https://listly.live |

## Order of operations

1. **Bootstrap** (once per AWS account):

   ```bash
   ./scripts/bootstrap-apply.sh
   ```

   Note the outputs `state_bucket` and `lock_table`.

2. **Network backend config** — copy `terraform/network/backend.hcl.example` → `terraform/network/backend.hcl` and set `bucket` / `dynamodb_table` from bootstrap outputs.

3. **Network stack**:

   ```bash
   ./scripts/network-init.sh
   cd terraform/network && terraform apply
   ```

4. **Environment tfvars** — edit `terraform/environments/staging/terraform.tfvars` and `production/terraform.tfvars`:
   - Set `network_state_bucket` to the bootstrap `state_bucket` value.
   - Set `alb_certificate_arn` to an ACM certificate in **eu-central-1** for each hostname (`staging.listly.live`, `listly.live`).
   - Optionally set `google_client_*_secret_arn`, `maptiler_api_key_secret_arn`, and `airbnb_cookie_secret_arn`.

5. **App backend config** — copy `terraform/backend.hcl.example` → `terraform/backend.hcl` with the same bucket and lock table.

6. **App stack** (per environment):

   ```bash
   ./scripts/tf-init.sh
   ./scripts/tf-plan.sh staging
   ./scripts/tf-apply.sh staging
   ./scripts/tf-plan.sh production
   ./scripts/tf-apply.sh production
   ```

The selected workspace **must** match `environment` in the tfvars file (enforced by a `check` block).

## GitHub secrets

Configure these on GitHub environments **`staging`** and **`production`**:

| Secret | Purpose |
|--------|---------|
| `AWS_ROLE_ARN_DEPLOY` | IAM role ARN (OIDC trust to `sts.amazonaws.com`). |
| `AWS_TF_STATE_BUCKET` | Same value as bootstrap `state_bucket` output. |
| `AWS_TF_LOCK_TABLE` | Same value as bootstrap `lock_table` output (e.g. `listly-terraform-locks`). |
| `MAPTILER_API_KEY` | MapTiler API key baked into the client bundle at Docker build time. |

## Deploy flow

```
dev branch push  → CI build/test → build ARM64 image → ECR:staging → ECS force-new-deploy
main branch push → CI build/test → build ARM64 image → ECR:production → ECS force-new-deploy
```

Create a **`dev`** branch for staging deploys (mirrors the logmaster workflow).

**First deploy:** run `terraform apply` for each environment before the first CI deploy so ECS service, RDS, secrets, and ALB exist.

## Container image

- Root **Dockerfile**: multi-stage build, **linux/arm64**, Node 22, pnpm 9.15.4, Playwright Chromium.
- Single container runs web server + pg-boss worker.
- ALB health check: **`/api/health`** (HTTP 200).

Recommended Fargate sizing: **512 CPU / 4096 MiB** (staging), **1024 CPU / 4096 MiB** (production) — Chromium is memory-heavy.

## Database migrations

Each ECS task runs **`prisma migrate deploy`** on startup (`scripts/docker-entrypoint.sh`) before starting the app.

## Application secrets (Secrets Manager)

| Secret | Keys |
|--------|------|
| `listly-{env}-database` | `DATABASE_URL` |
| `listly-{env}-app` | `BETTER_AUTH_SECRET`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `AWS_SES_FROM_EMAIL`, `MAPTILER_API_KEY`, `AIRBNB_COOKIE` |

Google redirect URIs:

- `https://staging.listly.live/api/auth/callback/google`
- `https://listly.live/api/auth/callback/google`

## Staging parking

Save cost when staging is idle:

```bash
./scripts/staging-down.sh   # ECS desired count 0 + stop RDS
./scripts/staging-up.sh     # start RDS, wait, scale ECS to 1, force-new-deploy
```

GitHub Actions:

- **Staging down** — manual + scheduled (cron `0 19,22 * * *` UTC).
- **Staging up** — manual only.

## DNS

After `terraform apply`, point CNAME records at the ALB DNS name from `terraform output alb_dns_name`:

- `staging.listly.live` → staging ALB
- `listly.live` → production ALB
