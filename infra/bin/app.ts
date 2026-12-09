import * as cdk from 'aws-cdk-lib';
import { AccountStack } from '../lib/account-stack.js';
import { ApiStack } from '../lib/api-stack.js';

/**
 * All settings live in cdk.json under "context". Override any of them on the
 * command line, e.g.: npx cdk deploy -c stage=staging
 */
const app = new cdk.App();

const ctx = <T>(key: string, fallback: T): T =>
  (app.node.tryGetContext(key) as T | undefined) ?? fallback;
const list = (value: string | string[]): string[] =>
  (Array.isArray(value) ? value : value.split(','))
    .map((v) => v.trim())
    .filter(Boolean);

const env: cdk.Environment = {
  account: process.env.CDK_DEFAULT_ACCOUNT,
  region: ctx('region', 'ap-southeast-1'),
};

const stage = ctx('stage', 'prod');
const apiDomainName = ctx('apiDomainName', '');
const hostedZoneName = ctx('hostedZoneName', '');

new ApiStack(app, `Lambdalith-Api-${stage}`, {
  env,
  stage,
  corsOrigins: list(ctx<string | string[]>('corsOrigins', 'http://localhost:3000')),
  apiDomain:
    apiDomainName && hostedZoneName
      ? { domainName: apiDomainName, hostedZoneName }
      : undefined,
});

const githubRepo = ctx('githubRepo', '');
if (githubRepo) {
  new AccountStack(app, 'Lambdalith-Account', {
    env,
    githubRepo,
    deployBranch: ctx('deployBranch', 'main'),
    existingGithubOidcProviderArn: ctx('existingGithubOidcProviderArn', '') || undefined,
    budget: {
      monthlyUsd: Number(ctx('budgetMonthlyUsd', 5)),
      emails: list(ctx<string | string[]>('budgetEmails', '')),
    },
  });
}

cdk.Tags.of(app).add('project', 'lambdalith');
