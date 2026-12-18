# Deployment Comparison - One-Page Summary

**Compared:** Local Docker Compose, AWS EC2 VM, AWS ECS/Fargate. **Price snapshot:** 18 Dec 2026, USD, us-east-1 (N. Virginia), Linux x86, 730 hours/month. Estimates are illustrative compute-only figures, not a full PayLink hosting quote.

| Factor | Local Docker Compose | AWS EC2 VM | AWS ECS / Fargate |
|---|---|---|---|
| Example | Existing Compose stack on team workstation | Linux `t3.small` running Docker Compose | One 0.5-vCPU / 1-GB Linux task; SQL Server separate |
| Compute-only baseline | No cloud compute charge; hardware, power, internet, and maintenance remain local | $0.0209/hour = **about $15.26/month** [1] | Approx. $0.024685/hour = **about $18.02/month** [2][3] |
| Scaling | Manual; limited by workstation capacity | Resize VM or add instances; extra load-balancing/ops work | Adjust task count and task size; task resources billed while running |
| Availability | Workstation/power/network are single failure points | One VM is a single failure point; multi-instance setup costs more | Managed task scheduling; high availability still needs multi-AZ network and database design |
| Operations | Lowest setup effort; team maintains host and backups | Team patches OS, Docker, storage, monitoring, and backups | Less host management; team manages tasks, IAM, networking, image registry, logs, and health |
| Main risk | Host outage or local disk loss | Host misconfiguration, compromise, or failure | More cloud components/cost and provider dependency |
| Fit | Development, marking demo, controlled local deployment | Small pilot needing a simple cloud host | Service expected to scale tasks independently |

## Cost assumptions and recommendation

EC2: `$0.0209 × 730 = $15.26/month`. Fargate: `(0.5 × $0.04048 + 1 × $0.004445) × 730 = $18.02/month`. These exclude SQL Server, RabbitMQ, storage, backup, data transfer, load balancer, NAT, public IPv4, logs, security services, support, tax, and mock-provider workloads. Managed SQL Server can materially change the total: RDS pricing depends on region, edition, instance size, and Single-AZ/Multi-AZ configuration [4]. Use the AWS Pricing Calculator for an actual quote.


## Sources

[1] AWS, [EC2 T3 instance types and us-east-1 Linux prices](https://aws.amazon.com/ec2/instance-types/t3/). [2] AWS, [Fargate pricing model](https://aws.amazon.com/fargate/pricing/). [3] Aakash Verma, [Fargate us-east-1 x86 rate snapshot](https://slashcloudbill.com/blog/aws-fargate-pricing/), 17 Oct 2026; cross-checked against AWS Price List API as described by the article. [4] AWS, [RDS for SQL Server pricing and licensing](https://aws.amazon.com/rds/sqlserver/pricing/). Accessed 18 Dec 2026.
