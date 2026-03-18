# ARC Admin Portal - User Guide

**Version**: 1.0.0
**Last Updated**: February 15, 2026
**For**: Platform Administrators

---

## Welcome to the ARC Admin Portal 🚀

The ARC Admin Portal is your command center for managing the ARC platform. This guide will help you get started and make the most of the powerful tools available.

---

## Table of Contents

1. [Getting Started](#getting-started)
2. [Portal Overview](#portal-overview)
3. [User Management](#user-management)
4. [Transaction Management](#transaction-management)
5. [Analytics & Reporting](#analytics--reporting)
6. [Workflow Automation](#workflow-automation)
7. [Webhook Testing](#webhook-testing)
8. [Platform Settings](#platform-settings)
9. [Best Practices](#best-practices)
10. [FAQ](#faq)

---

## Getting Started

### Accessing the Admin Portal

1. **Navigate** to: `https://admin.arc.io/`
2. **Login** with your admin credentials
3. **Verify** your admin role badge appears in the top-right

### First-Time Setup

✅ **Verify Your Permissions**
- Ensure you have the `cap:ops.admin` capability
- Contact your platform administrator if access is denied

✅ **Familiarize Yourself**
- Explore the sidebar navigation
- Review the dashboard overview
- Check out each section (Users, Analytics, Transactions, etc.)

✅ **Configure Notifications**
- Navigate to Settings
- Enable email/Slack notifications
- Set your preferred timezone

### Portal Layout

```
┌─────────────────────────────────────────────────┐
│  ARC Admin Portal              [User] [Logout]  │ ← Header
├─────────┬───────────────────────────────────────┤
│         │                                       │
│  📊     │                                       │
│  Users  │         Main Content Area            │
│  Analytics                                     │
│  Trans  │                                       │
│  ...    │                                       │
│         │                                       │
└─────────┴───────────────────────────────────────┘
  Sidebar        Content
```

---

## Portal Overview

### Dashboard

**Location**: Home page after login

**Key Metrics**:
- Total platform users
- Active users (last 30 days)
- Revenue (last 30 days)
- NFTs minted (last 30 days)
- Recent admin activity

**What You Can Do**:
- Quick overview of platform health
- Spot trends at a glance
- Jump to detailed views with one click

---

## User Management

### Viewing Users

**Navigate**: Sidebar → Users

**Features**:
- View all registered users
- Filter by role (Artist, Collector, Curator, etc.)
- Filter by status (Active, Inactive, Suspended)
- Search by name or email
- View verification status

**How to Use**:

1. **View All Users**
   - The table loads automatically with recent users
   - Scroll to see more or use pagination

2. **Filter by Role**
   - Click the "Role" dropdown
   - Select: Artist, Collector, Curator, or Institutional
   - Table updates instantly

3. **Filter by Status**
   - Click the "Status" dropdown
   - Select: Active, Inactive, or Suspended
   - See only users matching that status

4. **Search Users**
   - Type in the search box
   - Searches both name and email
   - Results filter as you type

### User Details

**How to Access**:
- Click on any user row in the table
- Opens detailed user profile

**Information Available**:
- User ID and email
- Registration date
- Identity type (role)
- Verification status
- Recent activity
- Transaction history
- Owned NFTs

### User Actions

**Available Actions**:
- **Suspend User**: Temporarily disable account
- **Reactivate User**: Re-enable suspended account
- **Verify User**: Manually approve KYC
- **View Full History**: See complete audit trail

**⚠️ Important**:
- All user actions are logged
- Suspended users cannot login
- Actions are reversible (except deletion)

---

## Transaction Management

### Viewing Transactions

**Navigate**: Sidebar → Financials

**What You See**:
- All financial transactions
- Transaction type (Sale, Royalty, Refund, etc.)
- Amount (USD)
- Status (Pending, Completed, Failed)
- Parties involved (from/to users)
- Timestamp

### Filtering Transactions

**Filter by Status**:
- Pending: Awaiting confirmation
- Completed: Successfully processed
- Failed: Payment failed
- Reversed: Refunded or chargedback

**Filter by Type**:
- Sale: NFT purchase
- Royalty: Artist royalty payment
- Platform Fee: ARC platform commission
- Payout: Artist payout
- Refund: Customer refund

**Filter by Date**:
- Use date range picker
- Quick filters: Today, Last 7 days, Last 30 days
- Custom date range available

### Transaction Details

**How to View**:
- Click any transaction row
- Opens detailed transaction view

**Audit Trail**:
- Complete event history
- Payment method used
- Settlement details
- Related domain events
- Parties involved

**What You Can Do**:
- View full transaction details
- See domain event audit trail
- Export transaction data
- Process refunds (if applicable)

---

## Analytics & Reporting

### Financial Analytics

**Navigate**: Sidebar → Analytics

**Available Metrics**:

📊 **Revenue Overview** (7d / 30d / 90d / 365d):
- Total revenue
- Revenue by transaction type
- Top revenue sources (top 10 users)
- Daily revenue trend (time-series chart)

💰 **Revenue Breakdown**:
- Sales revenue
- Royalty payments
- Platform fees collected
- Revenue by user type (Artist vs Collector)

📈 **Performance Trends**:
- Growth rate (MoM, YoY)
- Average transaction value
- Transaction count trends
- Revenue per active user

### User Analytics

**Navigate**: Sidebar → Analytics → Users Tab

**Available Metrics**:

👥 **User Growth**:
- Total registered users
- New users (by period)
- Active users (with transactions)
- User growth trend (time-series)

🎯 **User Distribution**:
- Users by type (Artist, Collector, etc.)
- Verified vs unverified users
- Active vs inactive users
- Geographic distribution (if available)

💡 **Engagement Metrics**:
- Average transactions per user
- Most active users
- User retention rate
- Transaction frequency distribution

### Custom Reports

**How to Generate**:
1. Navigate to Analytics
2. Select period (7d, 30d, 90d, 365d)
3. Choose granularity (hourly, daily, weekly, monthly)
4. Click "Export" to download CSV

**Report Types Available**:
- Revenue report (all transactions)
- User growth report
- Transaction volume report
- Custom date range report

---

## Workflow Automation

### Creating Workflows

**Navigate**: Sidebar → Workflows

**What Are Workflows?**
Workflows let you automate repetitive admin tasks. Think of them as "if this, then that" rules for your platform.

**Example Workflows**:
1. Auto-approve small orders (<$100)
2. Send Slack alert for high-value payments (>$5000)
3. Auto-send welcome email to new users
4. Auto-mint NFT when certification approved

### Workflow Builder

**How to Create a Workflow**:

1. **Click "Create Workflow"** button
2. **Choose or customize a template**
3. **Configure the workflow**:

   **Trigger** (When this happens):
   - User Created
   - Order Placed
   - Payment Received
   - NFT Minted
   - Certification Submitted
   - Schedule (cron)

   **Conditions** (Only if):
   - Amount > $X
   - Amount < $X
   - Country equals X
   - Role equals X
   - Status equals X

   **Actions** (Then do this):
   - Send Email
   - Send Slack Message
   - Suspend User
   - Approve Certification
   - Mint NFT
   - Call Webhook
   - Update Status

4. **Save Workflow**
5. **Enable/Disable** as needed

### Managing Workflows

**View Workflows**:
- See all active and inactive workflows
- View run count and last run time
- See workflow success/failure stats

**Edit Workflows**:
- Click workflow name to edit
- Modify trigger, conditions, or actions
- Save changes

**Disable Workflows**:
- Click "Disable" to pause execution
- Workflow remains configured but won't run
- Re-enable anytime with "Enable" button

**Delete Workflows**:
- Click "Delete" (confirmation required)
- Permanently removes workflow
- Cannot be undone

---

## Webhook Testing

### Webhook Debugger

**Navigate**: Sidebar → Developer → Webhooks

**What Is It?**
The Webhook Debugger lets you test webhook integrations without writing code. Send test events to any webhook URL and see the results in real-time.

### Sending Test Webhooks

**How to Use**:

1. **Enter Webhook URL**
   - Paste your webhook endpoint URL
   - Must be a valid HTTPS URL

2. **Select Event Type**
   - user.created
   - user.updated
   - payment.completed
   - nft.minted
   - order.placed
   - certification.approved

3. **Customize Payload** (optional)
   - Edit JSON payload in the text area
   - Use template or write custom JSON

4. **Send Webhook**
   - Click "Send Webhook" button
   - Wait for response (usually <1s)

5. **View Results**
   - See HTTP status code
   - View request body sent
   - View response body received
   - Check response time (ms)

### Webhook History

**What's Logged**:
- Timestamp of webhook send
- Event type
- Target URL
- HTTP status code
- Request/response bodies
- Response time

**Using the History**:
- Click any log entry to expand details
- See full request/response
- Debug failed webhooks
- Copy/paste for troubleshooting

**Clear History**:
- Click "Clear All" to remove all logs
- Logs are session-based (cleared on logout)

---

## Platform Settings

### General Settings

**Navigate**: Sidebar → Settings

**Available Settings**:

**Platform Configuration**:
- Platform Name: "ARC Platform"
- Support Email: support@arc.io
- Timezone: America/New_York (ET)

**Feature Toggles**:
- ☑️ Enable Certifications
- ☑️ Enable Marketplace
- ☐ Auto-approve Artists
- ☑️ Require KYC

**Payment Settings**:
- ☑️ Stripe Payments
- ☑️ PayPal Payments
- ☐ Crypto Payments
- Platform Fee: 2.5%

**Blockchain Settings**:
- Network: Polygon
- ☐ Auto-mint NFTs
- Gas Limit: 300,000
- Max Retry Attempts: 3

**Notification Settings**:
- ☑️ Email Notifications
- ☑️ Slack Notifications
- ☐ Critical Alerts Only

### Saving Settings

**How to Save**:
1. Make changes to any settings
2. Scroll to bottom of page
3. Click "Save Settings" button
4. See success confirmation

**⚠️ Important**:
- Changes apply immediately
- Some settings require page refresh
- All changes are logged

---

## Best Practices

### Security

✅ **Always**:
- Use strong, unique passwords
- Enable MFA if available
- Log out when finished
- Never share admin credentials
- Review audit logs regularly

❌ **Never**:
- Share your admin login
- Leave admin portal open unattended
- Use admin portal on public Wi-Fi
- Grant admin access without approval
- Bypass security warnings

### User Management

✅ **Do**:
- Verify user identity before manual approvals
- Document reasons for suspensions
- Review user reports promptly
- Follow escalation procedures for issues

❌ **Don't**:
- Suspend users without cause
- Delete users (use suspension instead)
- Share user data externally
- Override automated decisions lightly

### Workflow Automation

✅ **Do**:
- Test workflows before enabling
- Start with simple workflows
- Monitor workflow execution
- Disable broken workflows
- Document workflow purposes

❌ **Don't**:
- Create conflicting workflows
- Auto-approve without conditions
- Skip testing on staging first
- Ignore workflow failures
- Create too many workflows

### Analytics & Reporting

✅ **Do**:
- Review metrics regularly (daily/weekly)
- Export reports for recordkeeping
- Compare period-over-period trends
- Share insights with team

❌ **Don't**:
- Make decisions on single data points
- Ignore sudden trend changes
- Share raw user data externally
- Rely solely on automated reports

---

## FAQ

### General

**Q: How do I get admin access?**
A: Contact your platform administrator to request the `cap:ops.admin` capability.

**Q: Can I access admin portal on mobile?**
A: The portal is responsive and works on mobile, but desktop is recommended for best experience.

**Q: What browsers are supported?**
A: Chrome, Firefox, Safari, and Edge (latest versions).

### User Management

**Q: What's the difference between Inactive and Suspended?**
A: Inactive = user hasn't verified email. Suspended = admin action to block access.

**Q: Can I un-suspend a user?**
A: Yes, click the user and select "Reactivate User".

**Q: How do I verify a user manually?**
A: Click the user, then "Verify User" button. Requires verification documentation.

### Transactions

**Q: Can I refund a transaction?**
A: Yes, click the transaction and select "Process Refund". Requires approval for amounts >$500.

**Q: Why do some transactions show "Pending"?**
A: Payment is being processed. Usually resolves within 24 hours. If stuck >48h, investigate.

**Q: How far back can I view transactions?**
A: All historical transactions are available. Use date filters for specific periods.

### Analytics

**Q: What timezone are analytics in?**
A: Analytics use the timezone set in Settings (default: ET).

**Q: Why don't metrics match between pages?**
A: Different pages may use different time windows or filters. Check selected period.

**Q: Can I export analytics data?**
A: Yes, click "Export" button on any analytics page to download CSV.

### Workflows

**Q: How do I know if a workflow ran?**
A: Check the "Run Count" and "Last Run" timestamp on the workflow list.

**Q: Can workflows trigger other workflows?**
A: No, to prevent infinite loops. Keep workflows independent.

**Q: What happens if a workflow action fails?**
A: The workflow is paused and you'll receive an alert. Check logs and fix the issue.

### Webhooks

**Q: Is webhook data sent encrypted?**
A: Yes, all webhook requests use HTTPS encryption.

**Q: Can I see production webhook history?**
A: The debugger is for testing only. Use monitoring/logging for production webhook tracking.

**Q: What if my webhook endpoint is down?**
A: The debugger will show the error. Production webhooks have retry logic (up to 3 attempts).

---

## Getting Help

### Support Channels

📧 **Email**: admin-support@arc.io
💬 **Slack**: #arc-admin-portal
📚 **Documentation**: https://docs.arc.io/admin
🐛 **Bug Reports**: https://github.com/arc/issues

### Emergency Contacts

🚨 **Critical Issues**: oncall@arc.io
📞 **After Hours**: 1-800-ARC-HELP

### Training Resources

📺 **Video Tutorials**: https://learn.arc.io/admin
📖 **Knowledge Base**: https://kb.arc.io/admin
👥 **Admin Community**: https://community.arc.io

---

## Appendix

### Keyboard Shortcuts

| Shortcut | Action |
|----------|--------|
| `Ctrl/Cmd + K` | Global search |
| `Ctrl/Cmd + /` | Show shortcuts |
| `Esc` | Close modals |
| `Ctrl/Cmd + S` | Save settings |

### Status Indicators

| Icon | Meaning |
|------|---------|
| 🟢 | Active / Healthy |
| 🟡 | Warning / Pending |
| 🔴 | Error / Suspended |
| ⚪ | Inactive / Disabled |

### Common Error Codes

| Code | Meaning | Action |
|------|---------|--------|
| 403 | No permission | Verify admin capability |
| 404 | Not found | Check resource ID |
| 429 | Rate limited | Wait and retry |
| 500 | Server error | Contact support |

---

**Document Version**: 1.0.0
**Last Updated**: February 15, 2026
**Maintained By**: Platform Team
**Feedback**: admin-docs@arc.io
