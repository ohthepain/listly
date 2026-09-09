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

For a **temporary** shutdown (keep Terraform state and data, stop compute), use the parking scripts above — do **not** run `terraform destroy`.

## Destroying infrastructure

This removes AWS resources managed by Terraform. **RDS data, secrets, and DNS are not automatically cleaned up everywhere** — read the full section before running destroy on production.

Destroy in **reverse order** of creation: **app environments → network → bootstrap (optional)**.

### Before you start

1. **Pause CI** — disable GitHub Actions deploy workflows or block pushes to `dev` / `main` so nothing recreates resources mid-destroy.
2. **Back up anything you need** — RDS is configured with `db_skip_final_snapshot = true` (no final snapshot on destroy).
3. **AWS credentials** — use an IAM user/role with permission to delete these resources in **eu-central-1**.
4. **Backend config** — `terraform/backend.hcl` and `terraform/network/backend.hcl` must still point at the live state bucket (same as apply).

### 1. App stack (`staging` and/or `production`)

**`environments/{env}/terraform.tfvars` is not a workspace.** The tfvars file is just variable values. A workspace is created the first time you run `./scripts/tf-apply.sh staging` (or `production`). If staging was never applied, there is no `staging` workspace — skip it.

List workspaces that actually exist:

```bash
cd terraform
terraform init -backend-config=backend.hcl
terraform workspace list
```

Destroy **each workspace that appears** (except `default`) before touching the network stack. For this project, only `production` may exist if staging was never deployed.

From the repo root (requires `./scripts/tf-init.sh` once):

```bash
cd terraform
terraform init -backend-config=backend.hcl

# Only if `terraform workspace list` shows staging:
terraform workspace select staging
terraform destroy -var-file=environments/staging/terraform.tfvars

# Production (if that workspace exists):
terraform workspace select production
terraform destroy -var-file=environments/production/terraform.tfvars
```

If destroy fails because ECS tasks or RDS are still running, scale down first:

```bash
./scripts/staging-down.sh   # staging only

aws ecs update-service --cluster listly-production-cluster \
  --service listly-production-service --desired-count 0 --region eu-central-1
aws rds stop-db-instance --db-instance-identifier listly-production-db --region eu-central-1
# wait until stopped, then re-run terraform destroy
```

### 2. Network stack (shared VPC + ECR)

Only after **all** app workspaces are destroyed (nothing should reference the VPC or ECR).

The ECR repository is configured with `force_delete = true` (images are removed with the repo).

```bash
cd terraform/network
terraform init -backend-config=backend.hcl
terraform destroy
```

### 3. Bootstrap (optional — removes Terraform state)

Destroy bootstrap **only** if you are leaving AWS entirely and no longer need remote state or locks.

The state S3 bucket must be **empty** before it can be deleted (it is versioned). If `terraform destroy` fails with *BucketNotEmpty*, force-empty it:

```bash
BUCKET="$(terraform -chdir=terraform/bootstrap output -raw state_bucket)"
aws s3 rb "s3://${BUCKET}" --force
```

Then re-run:

```bash
cd terraform/bootstrap
terraform destroy
```

### After destroy

- **DNS** — remove or repoint CNAMEs for `listly.live` and `staging.listly.live` (they will otherwise point at deleted load balancers).
- **GitHub** — remove environment secrets (`AWS_ROLE_ARN_DEPLOY`, etc.) if the project is retired.
- **ACM** — certificates in ACM are not managed by this stack; delete manually if unused.
- **SES** — if you created domain identities outside Terraform, remove them separately.

### Cost note

`terraform destroy` removes billable app resources (ECS, RDS, ALB, etc.).

## DNS

After `terraform apply`, point CNAME records at the ALB DNS name from `terraform output alb_dns_name`:

- `staging.listly.live` → staging ALB
- `listly.live` → production ALB
