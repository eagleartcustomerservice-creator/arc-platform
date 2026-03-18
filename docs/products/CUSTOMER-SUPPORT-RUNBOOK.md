# Customer Support Runbook

Status: ACTIVE

## Severity Levels
- Sev 1: Production outage or data integrity risk
- Sev 2: Major feature unavailable for multiple customers
- Sev 3: Degraded experience / isolated integration issue
- Sev 4: Documentation or usability issue

## First-Response Targets
- Sev 1: 15 minutes
- Sev 2: 1 hour
- Sev 3: Same business day
- Sev 4: Next business day

## Intake Template
1. Customer name / environment
2. Endpoint + timestamp (UTC)
3. `x-request-id`
4. HTTP status + error code
5. Business impact (orders blocked, payout blocked, etc.)

## Triage Workflow
1. Confirm scope (single tenant vs systemic)
2. Verify health endpoints
3. Check recent deployment and gate status
4. Correlate by `x-request-id` in logs
5. Classify as product bug, integration bug, or ops incident

## Communication Standards
- Acknowledge with severity + next update time
- Provide interim workaround when available
- Close only with explicit customer confirmation

## Escalation Matrix
- API/auth issues -> Backend on-call
- Payments/payouts -> Finance platform owner
- Print/provider order flow -> Fulfillment platform owner
- Security/privacy -> Security owner

## References
- API guide: `docs/developer/CUSTOMER-FACING-API-GUIDE.md`
- Error taxonomy: `docs/operations/ERROR-TAXONOMY.md`
- SLO/alerting: `docs/operations/SLO-ALERTING.md`
