# Lambdalith

[![CI](https://github.com/Domadelfin/Lambdalith/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/Domadelfin/Lambdalith/actions/workflows/ci.yml)

A full-stack web app template that costs **about $1 a month** to run. The whole NestJS backend runs in **one AWS Lambda function** (a "Lambdalith") behind API Gateway, the Next.js frontend runs on Vercel, and Postgres runs on Neon. All AWS resources are defined in **AWS CDK**, and GitHub Actions deploys through **OIDC**, so no AWS keys are stored anywhere.

Built for student organizations: little traffic, no budget, and a new tech lead every year. It costs close to nothing when idle, is secure by default, comes with a handover checklist, and can be split into separate services later if it grows.

**Highlights:** no Lambda-specific code (the AWS Lambda Web Adapter runs Nest as a normal HTTP server, so the same Docker image runs locally) · no VPC, so no NAT Gateway bill · secrets in SSM Parameter Store · Trivy scans for dependencies, secrets, IaC and the container image · $5/month budget alert.

```
app.yourorg.com ──► Next.js (Vercel / Amplify)                         apps/web
api.yourorg.com ──► API Gateway HTTP API ──► Lambda (NestJS, container) apps/api
                                               │  no VPC → no NAT Gateway bill
                                               ▼
                                     Postgres on Neon (pooled)
DNS: Route 53 · Infrastructure: AWS CDK (TypeScript)                    infra/
CI/CD: GitHub Actions + Trivy, deploys through OIDC (no stored AWS keys) .github/workflows/
```

| Folder | What | Key tech |
|---|---|---|
| [apps/api](apps/api) | Backend API | NestJS 12 (ESM), Prisma 7 + `@prisma/adapter-pg`, Lambda Web Adapter |
| [apps/web](apps/web) | Frontend | Next.js 16, Tailwind |
| [infra](infra) | AWS resources | CDK: `Lambdalith-Api-<stage>` (app) and `Lambdalith-Account` (one-time setup) |

---

## Local development

**Requirements:** Node 24 (see `.nvmrc`) and Docker Desktop.

> **Use npm 11.** Node 22 ships npm 10.9, which crashes (`Cannot read properties of null (reading 'edgesOut')`)
> on this project's Vite/Vitest dependencies. Install Node 24, or run `npx npm@11 install`.

```bash
# 1. Database (Postgres on localhost:5433)
docker compose up -d

# 2. API → http://localhost:4000
cd apps/api
cp .env.example .env
npm install
npx prisma migrate dev        # applies migrations + generates the client
npm run start:dev

# 3. Frontend → http://localhost:3000
cd apps/web
cp .env.example .env.local
npm install
npm run dev
```

If the events list loads and you can add an event, the whole stack works.

**Changing the database schema:** edit `apps/api/prisma/schema.prisma`, run `npx prisma migrate dev --name <what-changed>`, and commit the new folder in `prisma/migrations/`. CI applies it in production.

### How the API runs on Lambda

The [Dockerfile](apps/api/Dockerfile) adds the [AWS Lambda Web Adapter](https://github.com/awslabs/aws-lambda-web-adapter) as a Lambda extension. Nest runs as a normal HTTP server on port 8080, and the adapter forwards each Lambda invocation to it. **No Lambda-specific code**: what you run locally is what runs in AWS.

Things to know:
- **Cold starts.** After about 10–15 minutes idle, the first request takes roughly 2–3 s while Nest boots. After that, responses are fast.
- **`GET /health` must not touch the database.** The adapter polls it during startup.
- **One DB connection per Lambda instance** (`max: 1` in [prisma.service.ts](apps/api/src/prisma/prisma.service.ts)). Neon's pooler handles bursts. In production, always use the **pooled** URL for `DATABASE_URL`.
- **No local files.** Lambda's disk is temporary. Put uploads in S3.
- **29-second request limit** (API Gateway). Long jobs need a queue or Step Functions.

---

## First deploy (one time)

Do this with an **org-owned** AWS account and an org email address, not a personal one.

### 1. AWS account basics
- Enable MFA on the root user. Store the root credentials in the org's password manager, and don't use root day to day.
- Create your own admin user through **IAM Identity Center**, then sign in from the CLI (`aws configure sso`, or `aws login`).

### 2. Database (Neon)
First pick the AWS region you'll deploy to (the `region` key in [infra/cdk.json](infra/cdk.json), for example `ap-southeast-1` for Singapore). Use that same region for everything below.

Create a free project at neon.tech in a Neon region on **AWS that matches your AWS region**, or the nearest one Neon offers. A Neon database far from the Lambda still works, but every query pays the round trip. Copy two connection strings: the **pooled** one (host contains `-pooler`) and the **direct** one.

Store them in SSM Parameter Store. This is free; Secrets Manager costs $0.40 per secret per month.
```bash
export AWS_REGION=ap-southeast-1       # your deploy region
aws ssm put-parameter --region "$AWS_REGION" --type SecureString \
  --name /lambdalith/prod/DATABASE_URL --value 'postgresql://...-pooler.../neondb?sslmode=require'
aws ssm put-parameter --region "$AWS_REGION" --type SecureString \
  --name /lambdalith/prod/DIRECT_URL   --value 'postgresql://.../neondb?sslmode=require'
```
The parameters must be in the deploy region: the Lambda can't read SSM parameters from another region. The Lambda reads `DATABASE_URL` at cold start, and CI reads `DIRECT_URL` to run migrations. Neither value ever goes into GitHub or the CloudFormation template.

### 3. Configure and bootstrap CDK
Edit [infra/cdk.json](infra/cdk.json) → `context`:

| Key | Example |
|---|---|
| `region` | `ap-southeast-1` (your deploy region; must match the Neon and SSM region from step 2) |
| `githubRepo` | `your-org/lambdalith` |
| `budgetEmails` | `techlead@yourorg.com,treasurer@yourorg.com` |
| `corsOrigins` | `https://app.yourorg.com,http://localhost:3000` |
| `apiDomainName` / `hostedZoneName` | `api.yourorg.com` / `yourorg.com` (leave empty until DNS is set up) |

```bash
cd infra
npm install
npx cdk bootstrap                     # once per account/region
npx cdk deploy Lambdalith-Account     # GitHub deploy role + $5/month budget alert
```
Copy the `GithubDeployRoleArn` output.
> If the account already has a GitHub OIDC provider, set `existingGithubOidcProviderArn` to its ARN.

### 4. Turn on CI/CD
In GitHub, go to repo → Settings → Secrets and variables → Actions → **Variables**:
- `AWS_DEPLOY_ROLE_ARN` = the ARN from step 3
- `AWS_REGION` = your deploy region, if it differs from the workflow's default in [deploy.yml](.github/workflows/deploy.yml)

From then on, every push to `main` runs **CI** (lint, tests, migration check, Trivy scans, Docker build). If CI passes, **Deploy** runs: migrations → `cdk deploy` → a smoke test of `/health`. The deploy log prints the `ApiUrl`.

You can also deploy from a laptop with Docker running: `cd infra && npx cdk deploy Lambdalith-Api-prod`.

### 5. Frontend
**Vercel:** import the repo, set **Root Directory** to `apps/web`, and add the env var `NEXT_PUBLIC_API_URL` = the `ApiUrl`. Then add the Vercel URL to `corsOrigins` and redeploy.
> Vercel's Hobby plan is for non-commercial use. A student org is generally fine, but check the current terms. **AWS Amplify Hosting** (root `apps/web`) works the same way and keeps everything in AWS.

### 6. Domain (Namecheap → Route 53)
1. Buy the domain on Namecheap.
2. `aws route53 create-hosted-zone --name yourorg.com --caller-reference $(date +%s)` (this costs $0.50 a month).
3. On Namecheap, go to Domain → Nameservers → **Custom DNS** and enter the 4 `NS` values from the hosted zone.
4. Set `apiDomainName` and `hostedZoneName` in `cdk.json`, then deploy. CDK creates the free TLS certificate and the `api.` record. Run `npx cdk synth` once locally and commit the generated `cdk.context.json`.
5. For the frontend, add `app.yourorg.com` in Vercel/Amplify and create the CNAME it asks for in Route 53.

---

## What it costs

| Item | Monthly |
|---|---|
| Lambda, API Gateway HTTP API | $0 at org traffic (Lambda's free tier is 1M requests/month; HTTP API is $1 per million after its free tier) |
| Neon Postgres (free plan) | $0 |
| Route 53 hosted zone | $0.50 |
| ECR image storage, CloudWatch Logs (2-week retention) | a few cents |
| **Total** | **≈ $0.50–1** + the domain (~$10–15/year) |

What would raise the bill, and what's in place to prevent it:
- **NAT Gateway (~$32/month):** the Lambda isn't in a VPC. Keep it that way.
- **RDS instead of Neon (~$15+/month):** only switch when you really need to. Prisma code doesn't change, only `DATABASE_URL`.
- **Traffic floods:** the API is throttled to 50 requests/second (burst 100) in [api-stack.ts](infra/lib/api-stack.ts).
- **Old container images:** every deploy pushes a new image. Run `npx cdk gc --unstable=gc` now and then to delete unused ones.
- **Surprises:** the budget emails go out at 80% of actual spend and 100% of forecast spend.

---

## Security

- **CI scans every PR:** Trivy checks dependencies, committed secrets, and Dockerfile/IaC misconfigurations, then scans the built image. Snyk and Aikido can be added (commented-out step in [ci.yml](.github/workflows/ci.yml)).
- **No long-lived AWS keys.** GitHub Actions uses OIDC, and the role only trusts `main` of this repo.
- **Secrets** live only in SSM Parameter Store (SecureString).
- **GitHub Actions are pinned to commit SHAs.** Dependabot or Renovate can keep them updated.
- **CORS** only allows `corsOrigins`.

---

## Handover checklist (for outgoing tech leads)

The system belongs to the org, not to a person. Before you graduate:
- [ ] The AWS root user, Neon, Namecheap, Vercel and GitHub org use **org emails**, with credentials in the shared password manager
- [ ] The next tech lead has their own IAM Identity Center admin user, and has deployed at least once themselves
- [ ] `budgetEmails` points to people who are still in the org
- [ ] They've run local dev from this README on a fresh machine, and fixed anything that was out of date
- [ ] Domain auto-renew is on, and someone owns the renewal payment

**Splitting the Lambdalith later:** when one module gets heavy (e.g. reports or file processing), move just that module into its own Lambda and add a more specific route (e.g. `/reports/*`) on the same HTTP API. Everything else stays where it is.

## Troubleshooting

| Symptom | Fix |
|---|---|
| `npm install` → `reading 'edgesOut'` | Use npm 11 (Node 24, or `npx npm@11 install`) |
| Docker pulls fail with `httpReadSeeker ... EOF` / connection reset | Your network breaks IPv6 to CloudFront (used by Docker Hub and ECR Public). Disable IPv6 for Docker Desktop or the network adapter, or use another network. CI isn't affected. |
| Local API can't log in to Postgres | Something else is on 5432. The compose DB uses **5433**. |
| 502 from the API right after deploy | Check the logs: `aws logs tail /aws/lambda/<FunctionName> --follow`. This is usually a missing SSM parameter or a wrong `DATABASE_URL`. |
| Browser CORS error | Add the frontend's exact origin to `corsOrigins` and redeploy |
