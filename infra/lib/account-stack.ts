import * as cdk from 'aws-cdk-lib';
import * as budgets from 'aws-cdk-lib/aws-budgets';
import * as iam from 'aws-cdk-lib/aws-iam';
import type { Construct } from 'constructs';

export interface AccountStackProps extends cdk.StackProps {
  /** GitHub repository allowed to deploy, e.g. "your-org/lambdalith". */
  readonly githubRepo: string;
  /** Branch allowed to deploy. Default "main". */
  readonly deployBranch?: string;
  /**
   * ARN of an existing GitHub OIDC provider, if the account already has one.
   * An account can only have one provider for token.actions.githubusercontent.com.
   */
  readonly existingGithubOidcProviderArn?: string;
  /** Monthly budget alert. Emails when actual spend passes 80% or forecast spend passes 100%. */
  readonly budget?: { monthlyUsd: number; emails: string[] };
}

/**
 * One-time account setup, deployed by an admin from a laptop (not from CI):
 *  - A GitHub Actions OIDC role, so CI deploys without stored AWS access keys.
 *  - A monthly cost budget with email alerts.
 */
export class AccountStack extends cdk.Stack {
  constructor(scope: Construct, id: string, props: AccountStackProps) {
    super(scope, id, props);

    const providerArn =
      props.existingGithubOidcProviderArn ??
      new iam.OidcProviderNative(this, 'GithubOidcProvider', {
        url: 'https://token.actions.githubusercontent.com',
        clientIds: ['sts.amazonaws.com'],
      }).oidcProviderArn;

    const branch = props.deployBranch ?? 'main';
    const deployRole = new iam.Role(this, 'GithubDeployRole', {
      roleName: 'lambdalith-github-deploy',
      description: `Assumed by GitHub Actions in ${props.githubRepo} (${branch}) to run cdk deploy`,
      maxSessionDuration: cdk.Duration.hours(1),
      assumedBy: new iam.WebIdentityPrincipal(providerArn, {
        StringEquals: {
          'token.actions.githubusercontent.com:aud': 'sts.amazonaws.com',
          // Only workflows on this branch of this repo. Forks and PR branches can't deploy.
          'token.actions.githubusercontent.com:sub': `repo:${props.githubRepo}:ref:refs/heads/${branch}`,
        },
      }),
    });

    // cdk deploy works by assuming the roles that `cdk bootstrap` created.
    // This role only needs permission to assume those roles.
    deployRole.addToPolicy(
      new iam.PolicyStatement({
        actions: ['sts:AssumeRole'],
        resources: [`arn:aws:iam::${this.account}:role/cdk-*`],
      }),
    );

    // The deploy workflow reads the database URLs from SSM to run `prisma migrate deploy`.
    // This keeps database credentials out of GitHub secrets.
    deployRole.addToPolicy(
      new iam.PolicyStatement({
        actions: ['ssm:GetParameter'],
        resources: [`arn:aws:ssm:${this.region}:${this.account}:parameter/lambdalith/*`],
      }),
    );

    if (props.budget && props.budget.emails.length > 0) {
      const subscribers = props.budget.emails.map((address) => ({
        subscriptionType: 'EMAIL',
        address,
      }));
      new budgets.CfnBudget(this, 'MonthlyBudget', {
        budget: {
          budgetName: 'lambdalith-monthly',
          budgetType: 'COST',
          timeUnit: 'MONTHLY',
          budgetLimit: { amount: props.budget.monthlyUsd, unit: 'USD' },
        },
        notificationsWithSubscribers: [
          {
            notification: {
              notificationType: 'ACTUAL',
              comparisonOperator: 'GREATER_THAN',
              threshold: 80,
              thresholdType: 'PERCENTAGE',
            },
            subscribers,
          },
          {
            notification: {
              notificationType: 'FORECASTED',
              comparisonOperator: 'GREATER_THAN',
              threshold: 100,
              thresholdType: 'PERCENTAGE',
            },
            subscribers,
          },
        ],
      });
    }

    new cdk.CfnOutput(this, 'GithubDeployRoleArn', {
      value: deployRole.roleArn,
      description: 'Set this as the AWS_DEPLOY_ROLE_ARN variable in the GitHub repo',
    });
  }
}
