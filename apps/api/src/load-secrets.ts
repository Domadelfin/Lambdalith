/**
 * In production, DATABASE_URL lives in SSM Parameter Store as a SecureString
 * (free, unlike Secrets Manager). It isn't put in the Lambda's environment, so
 * it never appears in the CloudFormation template. The CDK stack sets
 * DATABASE_URL_PARAM, and this file fetches the value once per cold start.
 *
 * Locally, DATABASE_URL comes from .env and this file does nothing.
 */
export async function loadSecrets(): Promise<void> {
  const paramName = process.env.DATABASE_URL_PARAM;
  if (!paramName || process.env.DATABASE_URL) return;

  const { SSMClient, GetParameterCommand } = await import('@aws-sdk/client-ssm');
  const ssm = new SSMClient({});
  const { Parameter } = await ssm.send(
    new GetParameterCommand({ Name: paramName, WithDecryption: true }),
  );
  if (!Parameter?.Value) {
    throw new Error(`SSM parameter ${paramName} is empty or missing`);
  }
  process.env.DATABASE_URL = Parameter.Value;
}
