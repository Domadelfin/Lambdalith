import * as path from 'node:path';
import * as cdk from 'aws-cdk-lib';
import * as apigw from 'aws-cdk-lib/aws-apigatewayv2';
import { HttpLambdaIntegration } from 'aws-cdk-lib/aws-apigatewayv2-integrations';
import * as acm from 'aws-cdk-lib/aws-certificatemanager';
import { Platform } from 'aws-cdk-lib/aws-ecr-assets';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import * as logs from 'aws-cdk-lib/aws-logs';
import * as route53 from 'aws-cdk-lib/aws-route53';
import * as targets from 'aws-cdk-lib/aws-route53-targets';
import * as ssm from 'aws-cdk-lib/aws-ssm';
import type { Construct } from 'constructs';

export interface ApiStackProps extends cdk.StackProps {
  /** e.g. "prod". Used in names and the SSM parameter path. */
  readonly stage: string;
  /** Frontend origins allowed by CORS, e.g. ["https://app.yourorg.com"]. */
  readonly corsOrigins: string[];
  /**
   * Optional custom domain, e.g. { domainName: "api.yourorg.com", hostedZoneName: "yourorg.com" }.
   * The Route 53 hosted zone must already exist (see README → "Domain").
   */
  readonly apiDomain?: { domainName: string; hostedZoneName: string };
  /** API-wide request limits. They cap the cost if someone floods the API. */
  readonly throttle?: { ratePerSecond: number; burst: number };
  /** Short name used in resource names and the SSM path. Default "lambdalith". */
  readonly appName?: string;
  /** App folder with the Dockerfile, relative to the repo root. Default "apps/api". */
  readonly appDir?: string;
}

/**
 * The Lambdalith: the whole NestJS app in one Lambda (container image),
 * behind an API Gateway HTTP API.
 *
 * Cost notes:
 *  - No VPC, so no NAT Gateway (~$32/mo). Lambda reaches Neon over TLS on the public internet.
 *  - Logs are kept for 2 weeks, so storage doesn't grow forever.
 *  - Lambda and HTTP API are pay-per-request, so idle costs $0.
 */
export class ApiStack extends cdk.Stack {
  /** The API function, so stacks that extend this one can add env vars and permissions. */
  public readonly fn: lambda.DockerImageFunction;

  constructor(scope: Construct, id: string, props: ApiStackProps) {
    super(scope, id, props);

    const appName = props.appName ?? 'lambdalith';
    const databaseUrlParamName = `/${appName}/${props.stage}/DATABASE_URL`;

    // Created by hand (CloudFormation cannot create SecureString parameters):
    //   aws ssm put-parameter --type SecureString --name /lambdalith/prod/DATABASE_URL --value "..."
    const databaseUrlParam = ssm.StringParameter.fromSecureStringParameterAttributes(
      this,
      'DatabaseUrlParam',
      { parameterName: databaseUrlParamName },
    );

    const logGroup = new logs.LogGroup(this, 'ApiLogs', {
      retention: logs.RetentionDays.TWO_WEEKS,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
    });

    const fn = new lambda.DockerImageFunction(this, 'ApiFunction', {
      description: `${appName} NestJS API (${props.stage})`,
      code: lambda.DockerImageCode.fromImageAsset(
        path.join(import.meta.dirname, '../..', props.appDir ?? 'apps/api'),
        // x86_64 so CI (x86 runners) builds natively, without slow QEMU emulation.
        // arm64 is ~20% cheaper per GB-second, which hardly matters inside the free tier.
        { platform: Platform.LINUX_AMD64 },
      ),
      architecture: lambda.Architecture.X86_64,
      // More memory also means more CPU, which shortens NestJS cold starts. Still within the free tier at low traffic.
      memorySize: 1024,
      // API Gateway HTTP APIs time out at 30 s.
      timeout: cdk.Duration.seconds(29),
      logGroup,
      environment: {
        DATABASE_URL_PARAM: databaseUrlParamName,
        CORS_ORIGINS: props.corsOrigins.join(','),
      },
    });
    databaseUrlParam.grantRead(fn);
    this.fn = fn;

    // Optional custom domain: api.yourorg.com with a free ACM certificate.
    let domainName: apigw.DomainName | undefined;
    if (props.apiDomain) {
      const zone = route53.HostedZone.fromLookup(this, 'Zone', {
        domainName: props.apiDomain.hostedZoneName,
      });
      const certificate = new acm.Certificate(this, 'ApiCertificate', {
        domainName: props.apiDomain.domainName,
        validation: acm.CertificateValidation.fromDns(zone),
      });
      domainName = new apigw.DomainName(this, 'ApiDomain', {
        domainName: props.apiDomain.domainName,
        certificate,
      });
      new route53.ARecord(this, 'ApiAliasRecord', {
        zone,
        recordName: props.apiDomain.domainName,
        target: route53.RecordTarget.fromAlias(
          new targets.ApiGatewayv2DomainProperties(
            domainName.regionalDomainName,
            domainName.regionalHostedZoneId,
          ),
        ),
      });
    }

    const httpApi = new apigw.HttpApi(this, 'HttpApi', {
      apiName: `${appName}-${props.stage}`,
      description: `${appName} API: every route goes to the single NestJS Lambda`,
      // A single catch-all route ($default). Nest does the routing.
      defaultIntegration: new HttpLambdaIntegration('ApiIntegration', fn),
      defaultDomainMapping: domainName ? { domainName } : undefined,
      // Nest handles CORS (CORS_ORIGINS), so API Gateway doesn't need to.
    });

    // Throttle the default stage. This caps the bill if someone floods the API.
    const throttle = props.throttle ?? { ratePerSecond: 50, burst: 100 };
    const cfnStage = httpApi.defaultStage?.node.defaultChild as apigw.CfnStage | undefined;
    if (cfnStage) {
      cfnStage.defaultRouteSettings = {
        throttlingRateLimit: throttle.ratePerSecond,
        throttlingBurstLimit: throttle.burst,
      };
    }

    new cdk.CfnOutput(this, 'ApiUrl', {
      value: props.apiDomain ? `https://${props.apiDomain.domainName}` : httpApi.apiEndpoint,
      description: 'Base URL of the API. Set it as NEXT_PUBLIC_API_URL in the frontend.',
    });
    new cdk.CfnOutput(this, 'FunctionName', { value: fn.functionName });
    new cdk.CfnOutput(this, 'DatabaseUrlParamName', { value: databaseUrlParamName });
  }
}
