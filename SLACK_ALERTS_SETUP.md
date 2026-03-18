# Slack Alerts Setup Guide

**Time Required:** 15 minutes
**Difficulty:** Easy

---

## Step 1: Create Slack App & Webhook (10 minutes)

### 1.1 Create Slack App

1. Go to https://api.slack.com/apps
2. Click **"Create New App"**
3. Select **"From scratch"**
4. Enter details:
   - **App Name:** `ARC Platform Alerts`
   - **Workspace:** Select your workspace
5. Click **"Create App"**

### 1.2 Enable Incoming Webhooks

1. In the left sidebar, click **"Incoming Webhooks"**
2. Toggle **"Activate Incoming Webhooks"** to **ON**
3. Scroll down to **"Webhook URLs for Your Workspace"**
4. Click **"Add New Webhook to Workspace"**

### 1.3 Create Critical Alerts Channel

1. Select or create channel: **`#arc-alerts-critical`**
   - This is for critical alerts (high failure rates, service down, etc.)
2. Click **"Allow"**
3. **Copy the webhook URL** (starts with `https://hooks.slack.com/services/...`)
4. Save it somewhere safe - you'll need it in a moment

### 1.4 Create Warning Alerts Channel (Optional)

Repeat the process for warnings:

1. Click **"Add New Webhook to Workspace"** again
2. Select or create channel: **`#arc-alerts`**
   - This is for warning alerts (elevated errors, degraded performance, etc.)
3. Click **"Allow"**
4. **Copy the second webhook URL**

**Your Webhook URLs should look like:**
```
Critical: https://hooks.slack.com/services/T00000000/B00000000/XXXXXXXXXXXXXXXXXXXX
Warning:  https://hooks.slack.com/services/T00000000/B00000000/YYYYYYYYYYYYYYYYYYYY
```

---

## Step 2: Update Alertmanager Configuration (3 minutes)

### 2.1 Edit Configuration File

```bash
vim infra/alertmanager/alertmanager.yml
```

### 2.2 Replace Placeholder URLs

Find these lines (around line 40 and 51):

```yaml
api_url: "http://127.0.0.1:65535/slack-webhook-not-configured"
```

Replace with your actual Slack webhook URLs:

```yaml
# Critical alerts (line 40)
slack_configs:
  - api_url: "https://hooks.slack.com/services/YOUR/CRITICAL/WEBHOOK"
    channel: "#arc-alerts-critical"
    title: "🚨 {{ .GroupLabels.alertname }}"
    text: |-
      *Status:* {{ .Status | toUpper }}
      {{ if eq .Status "firing" }}
      *Severity:* {{ .CommonLabels.severity }}
      *Alert:* {{ .CommonAnnotations.summary }}
      *Description:* {{ .CommonAnnotations.description }}
      {{ range .Alerts }}
      *Service:* {{ .Labels.service }}
      {{ end }}
      {{ else }}
      ✅ *Resolved:* {{ .CommonAnnotations.summary }}
      {{ end }}
    send_resolved: true

# Warning alerts (line 51)
slack_configs:
  - api_url: "https://hooks.slack.com/services/YOUR/WARNING/WEBHOOK"
    channel: "#arc-alerts"
    title: "⚠️ {{ .GroupLabels.alertname }}"
    text: |-
      *Status:* {{ .Status | toUpper }}
      {{ if eq .Status "firing" }}
      *Alert:* {{ .CommonAnnotations.summary }}
      *Description:* {{ .CommonAnnotations.description }}
      {{ else }}
      ✅ *Resolved:* {{ .CommonAnnotations.summary }}
      {{ end }}
    send_resolved: true
```

**Pro Tip:** If you only created one webhook, you can use the same URL for both critical and warning. They'll post to different channels based on the `channel` field.

### 2.3 Save the File

Press `Esc` then type `:wq` to save and exit vim.

---

## Step 3: Restart Alertmanager (1 minute)

```bash
# Restart Alertmanager to load new configuration
docker compose restart alertmanager

# Wait 5 seconds for it to start
sleep 5

# Check logs to verify config loaded successfully
docker compose logs alertmanager | tail -20
```

**Expected output:**
```
alertmanager-1 | level=info msg="Completed loading of configuration file"
```

---

## Step 4: Test Alert Delivery (2 minutes)

### 4.1 Send Test Critical Alert

```bash
curl -X POST http://localhost:9093/api/v1/alerts \
  -H "Content-Type: application/json" \
  -d '[{
    "labels": {
      "alertname": "TestCriticalAlert",
      "severity": "critical",
      "service": "arc-api"
    },
    "annotations": {
      "summary": "Test critical alert from monitoring deployment",
      "description": "This is a test to verify Slack integration is working correctly. You can safely ignore this alert."
    }
  }]'
```

**Expected:** Within 30 seconds, you should see a message in `#arc-alerts-critical` with:
- 🚨 emoji
- "TestCriticalAlert" title
- Summary and description
- Red/orange color (critical severity)

### 4.2 Send Test Warning Alert

```bash
curl -X POST http://localhost:9093/api/v1/alerts \
  -H "Content-Type: application/json" \
  -d '[{
    "labels": {
      "alertname": "TestWarningAlert",
      "severity": "warning",
      "service": "arc-api"
    },
    "annotations": {
      "summary": "Test warning alert from monitoring deployment",
      "description": "This is a test to verify Slack integration for warnings. You can safely ignore this alert."
    }
  }]'
```

**Expected:** Within 30 seconds, you should see a message in `#arc-alerts` with:
- ⚠️ emoji
- "TestWarningAlert" title
- Summary and description
- Yellow color (warning severity)

### 4.3 Test Resolved Alert

Wait 5 minutes for the alerts to auto-resolve, or send a resolved alert manually:

```bash
curl -X POST http://localhost:9093/api/v1/alerts \
  -H "Content-Type: application/json" \
  -d '[{
    "labels": {
      "alertname": "TestCriticalAlert",
      "severity": "critical",
      "service": "arc-api"
    },
    "annotations": {
      "summary": "Test critical alert from monitoring deployment",
      "description": "This alert has been resolved."
    },
    "startsAt": "'$(date -u -Iseconds -d '10 minutes ago' 2>/dev/null || date -u -Iseconds -v-10M)'",
    "endsAt": "'$(date -u -Iseconds)'"
  }]'
```

**Expected:** You should see a "✅ Resolved" message in Slack.

---

## Step 5: Verify Alert Rules (1 minute)

Check that your Prometheus alert rules are loaded:

```bash
# Open Prometheus alerts page
open http://localhost:9090/alerts

# Or check via API
curl -s http://localhost:9090/api/v1/rules | jq '.data.groups[].rules[] | select(.type=="alerting") | {name: .name, state: .state}'
```

**Expected alert rules:**
1. HighTransactionFailureRate
2. HighNFTMintFailureRate
3. NoRevenueIn24Hours
4. APIHighErrorRate
5. NFTMintBacklog

All should show `state: "inactive"` (green) if everything is healthy.

---

## Alert Rules Reference

### Critical Alerts (Fire immediately, repeat every 5 minutes)

**HighTransactionFailureRate**
- **Trigger:** >10% transaction failures for 5 minutes
- **Channel:** #arc-alerts-critical
- **Action:** Investigate payment processing, check Stripe status

**HighNFTMintFailureRate**
- **Trigger:** >10% NFT mint failures for 10 minutes
- **Channel:** #arc-alerts-critical
- **Action:** Check blockchain connection, verify smart contracts

**NoRevenueIn24Hours**
- **Trigger:** Zero completed transactions in 24 hours
- **Channel:** #arc-alerts-critical
- **Action:** Verify payment systems, check marketplace functionality

**APIHighErrorRate**
- **Trigger:** >5% error rate (5xx responses) for 5 minutes
- **Channel:** #arc-alerts-critical
- **Action:** Check API health, review error logs, investigate backend issues

### Warning Alerts (Repeat every 30 minutes)

**NFTMintBacklog**
- **Trigger:** >20 jobs stuck in queue for 15 minutes
- **Channel:** #arc-alerts
- **Action:** Check worker health, review queue processing

---

## Troubleshooting

### Alert Not Showing in Slack

**Check 1: Verify webhook URL**
```bash
# Test webhook directly
curl -X POST "https://hooks.slack.com/services/YOUR/WEBHOOK/URL" \
  -H "Content-Type: application/json" \
  -d '{"text":"Test message from curl"}'
```

Expected: Message appears in Slack channel

**Check 2: Verify Alertmanager config**
```bash
docker compose exec alertmanager cat /etc/alertmanager/alertmanager.yml | grep api_url
```

Expected: Should show your Slack webhook URLs, not the placeholder

**Check 3: Check Alertmanager logs**
```bash
docker compose logs alertmanager | grep -i "error\|fail\|slack"
```

**Check 4: Verify alert is firing**
```bash
# Check active alerts
curl -s http://localhost:9093/api/v1/alerts | jq '.data[] | {labels: .labels, state: .status.state}'
```

---

### Alert Fires Too Often

**Solution: Adjust repeat_interval**

Edit `infra/alertmanager/alertmanager.yml`:

```yaml
# For critical alerts (currently 5m)
- match:
    severity: critical
  receiver: critical-alerts
  repeat_interval: 15m  # Change from 5m to 15m

# For warning alerts (currently 30m)
- match:
    severity: warning
  receiver: warning-alerts
  repeat_interval: 1h  # Change from 30m to 1h
```

Then restart: `docker compose restart alertmanager`

---

## Next Steps

### Configure Alert Runbook

Document what to do when each alert fires:

1. Create a wiki page or doc: "Alert Response Procedures"
2. For each alert, document:
   - What it means
   - How to investigate
   - How to resolve
   - Who to escalate to

### Add More Alert Rules

Create custom alerts in `infra/prometheus/` directory:

Example: **HighMemoryUsage.yml**
```yaml
groups:
  - name: resource_alerts
    rules:
      - alert: HighMemoryUsage
        expr: (node_memory_MemTotal_bytes - node_memory_MemAvailable_bytes) / node_memory_MemTotal_bytes > 0.9
        for: 5m
        labels:
          severity: warning
        annotations:
          summary: "High memory usage detected"
          description: "Memory usage is above 90% for 5 minutes"
```

### Test Failure Scenarios

Intentionally trigger alerts to verify they work:

1. **Stop API:** `docker compose stop api` → Should fire APIDown alert
2. **Generate failures:** Send failing webhook requests → Should fire HighTransactionFailureRate
3. **Stop workers:** Simulate queue backlog → Should fire NFTMintBacklog

---

## Summary

**Setup Complete! ✅**

You now have:
- ✅ Slack webhooks configured
- ✅ Alertmanager routing to Slack
- ✅ Test alerts verified
- ✅ 5 production alert rules active
- ✅ Critical/warning separation

**Your alerts will now:**
- Post to Slack immediately when triggered
- Show resolved status when fixed
- Repeat at configured intervals
- Include all relevant context

**Channels:**
- `#arc-alerts-critical` - Urgent issues requiring immediate action
- `#arc-alerts` - Warnings and degraded performance

---

**Last Updated:** 2026-02-15
**Status:** Production Ready ✅
