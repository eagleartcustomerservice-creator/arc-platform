export const CAPABILITIES = {
  // ── Ops Control Tower ──
  OPS_CONTROL_TOWER_READ: 'cap:ops.control_tower.read',

  // ── Ops Master Assets ──
  OPS_MASTER_ASSETS_READ: 'cap:ops.master_assets.read',
  OPS_MASTER_ASSETS_CREATE: 'cap:ops.master_assets.create',
  OPS_MASTER_ASSETS_UPDATE: 'cap:ops.master_assets.update',
  OPS_MASTER_ASSETS_DELETE: 'cap:ops.master_assets.delete',
  OPS_MASTER_ASSETS_ADMIN: 'cap:ops.master_assets.admin',

  // ── Ops Capture Sessions ──
  OPS_CAPTURE_SESSIONS_READ: 'cap:ops.capture_sessions.read',
  OPS_CAPTURE_SESSIONS_CREATE: 'cap:ops.capture_sessions.create',
  OPS_CAPTURE_SESSIONS_UPDATE: 'cap:ops.capture_sessions.update',

  // ── Ops Metadata / ARC-META / Provenance ──
  OPS_METADATA_READ: 'cap:ops.metadata.read',
  OPS_METADATA_CREATE: 'cap:ops.metadata.create',
  OPS_ARC_META_READ: 'cap:ops.arc_meta.read',
  OPS_ARC_META_CREATE: 'cap:ops.arc_meta.create',
  OPS_PROVENANCE_READ: 'cap:ops.provenance.read',
  OPS_PROVENANCE_CREATE: 'cap:ops.provenance.create',

  // ── Ops Certifications ──
  OPS_CERTIFICATIONS_READ: 'cap:ops.certifications.read',
  OPS_CERTIFICATIONS_CREATE: 'cap:ops.certifications.create',
  OPS_CERTIFICATIONS_UPDATE: 'cap:ops.certifications.update',
  OPS_CERTIFICATIONS_REVOKE: 'cap:ops.certifications.revoke',

  // ── Ops Tokens ──
  OPS_TOKENS_READ: 'cap:ops.tokens.read',
  OPS_TOKENS_CREATE: 'cap:ops.tokens.create',
  OPS_TOKENS_UPDATE: 'cap:ops.tokens.update',
  OPS_TOKENS_DELETE: 'cap:ops.tokens.delete',

  // ── Ops Listings ──
  OPS_LISTINGS_CREATE: 'cap:ops.listings.create',
  OPS_LISTINGS_UPDATE: 'cap:ops.listings.update',
  OPS_LISTINGS_ADMIN: 'cap:ops.listings.admin',

  // ── Ops Holder Rewards ──
  OPS_HOLDER_REWARDS_READ: 'cap:ops.holder_rewards.read',

  // ── Ops Print Orders ──
  OPS_PRINT_ORDERS_READ: 'cap:ops.print_orders.read',
  OPS_PRINT_ORDERS_CREATE: 'cap:ops.print_orders.create',
  OPS_PRINT_ORDERS_UPDATE: 'cap:ops.print_orders.update',
  OPS_PRINT_ORDERS_DELETE: 'cap:ops.print_orders.delete',

  // ── Ops Print Partners ──
  OPS_PRINT_PARTNERS_READ: 'cap:ops.print_partners.read',
  OPS_PRINT_PARTNERS_CREATE: 'cap:ops.print_partners.create',
  OPS_PRINT_PARTNERS_UPDATE: 'cap:ops.print_partners.update',
  OPS_PRINT_PARTNERS_ADMIN: 'cap:ops.print_partners.admin',

  // ── Ops Revenue / Financials ──
  OPS_REVENUE_SPLITS_READ: 'cap:ops.revenue_splits.read',
  OPS_REVENUE_SPLITS_CREATE: 'cap:ops.revenue_splits.create',
  OPS_FINANCIALS_READ: 'cap:ops.financials.read',
  OPS_FINANCIALS_CREATE: 'cap:ops.financials.create',
  OPS_FINANCIALS_UPDATE: 'cap:ops.financials.update',
  OPS_FINANCIALS_WRITE: 'cap:ops.financials.write',

  // ── Artist ──
  ARTIST_EARNINGS_READ: 'cap:artist.earnings.read',

  // ── Ops Blockchain ──
  OPS_BLOCKCHAIN_ADMIN: 'cap:ops.blockchain.admin',
  OPS_BLOCKCHAIN_READ: 'cap:ops.blockchain.read',

  // ── Ops KYC/AML ──
  OPS_KYC_READ: 'cap:ops.kyc.read',
  OPS_KYC_ADMIN: 'cap:ops.kyc.admin',

  // ── Ops Quality Scoring ──
  OPS_QUALITY_READ: 'cap:ops.quality.read',
  OPS_QUALITY_WRITE: 'cap:ops.quality.write',

  // ── Ops AI Valuation ──
  OPS_AI_VALUATION_READ: 'cap:ops.ai_valuation.read',
  OPS_AI_VALUATION_ADMIN: 'cap:ops.ai_valuation.admin',

  // ── Ops AI Budget ──
  OPS_AI_BUDGET_READ: 'cap:ops.ai_budget.read',

  // ── Ops Metrics / Monitoring ──
  OPS_METRICS_READ: 'cap:ops.metrics.read',
  OPS_AUTHZ_CHECK: 'cap:ops.authz.check',

  // ── Ops Marketplace ──
  OPS_MARKETPLACE_SETTLE: 'cap:ops.marketplace.settle',
  OPS_MARKETPLACE_PRICING_READ: 'cap:ops.marketplace.pricing.read',
  OPS_MARKETPLACE_PRICING_CREATE: 'cap:ops.marketplace.pricing.create',
  OPS_MARKETPLACE_PRICING_UPDATE: 'cap:ops.marketplace.pricing.update',

  // ── Ops Media / Archive ──
  OPS_MEDIA_READ: 'cap:ops.media.read',
  OPS_MEDIA_CREATE: 'cap:ops.media.create',
  OPS_MEDIA_UPDATE: 'cap:ops.media.update',
  OPS_ARCHIVE_READ: 'cap:ops.archive.read',
  OPS_ARCHIVE_ADMIN: 'cap:ops.archive.admin',

  // ── Lab Queue ──
  LAB_QUEUE_READ: 'cap:lab.queue.read',
  LAB_QUEUE_UPDATE: 'cap:lab.queue.update',

  // ── Auth ──
  AUTH_ME_READ: 'cap:auth.me.read',
  AUTH_WALLET_WRITE: 'cap:auth.wallet.write',
  AUTH_PASSWORD_WRITE: 'cap:auth.password.write',
  AUTH_SESSIONS_READ: 'cap:auth.sessions.read',
  AUTH_SESSIONS_REVOKE: 'cap:auth.sessions.revoke',
  AUTH_MFA_READ: 'cap:auth.mfa.read',
  AUTH_MFA_WRITE: 'cap:auth.mfa.write',

  // ── Marketplace (consumer) ──
  MARKETPLACE_CART_READ: 'cap:marketplace.cart.read',
  MARKETPLACE_CART_CREATE: 'cap:marketplace.cart.create',
  MARKETPLACE_CART_UPDATE: 'cap:marketplace.cart.update',
  MARKETPLACE_CART_DELETE: 'cap:marketplace.cart.delete',
  MARKETPLACE_CHECKOUT_CREATE: 'cap:marketplace.checkout.create',
  MARKETPLACE_CHECKOUT_UPDATE: 'cap:marketplace.checkout.update',
  MARKETPLACE_ORDERS_READ: 'cap:marketplace.orders.read',
  MARKETPLACE_WISHLIST_CREATE: 'cap:marketplace.wishlist.create',
  MARKETPLACE_COLLECTOR_DASHBOARD: 'cap:marketplace.collector_dashboard',

  // ── Provider API v1 ──
  PROVIDER_CAPABILITIES_READ: 'cap:provider.capabilities.read',
  PROVIDER_QUOTE_CREATE: 'cap:provider.quote.create',
  PROVIDER_ORDERS_CREATE: 'cap:provider.orders.create',
  PROVIDER_ORDERS_READ: 'cap:provider.orders.read',
  PROVIDER_EVENTS_CREATE: 'cap:provider.events.create',
  PROVIDER_ASSETS_AUTHORIZE: 'cap:provider.assets.authorize',
  PROVIDER_ASSETS_FETCH: 'cap:provider.assets.fetch',
  PROVIDER_PACKAGES_CREATE: 'cap:provider.packages.create',

  // ── Admin ──
  ADMIN_DASHBOARD_READ: 'cap:admin.dashboard.read',
  ADMIN_ORDERS_READ: 'cap:admin.orders.read',

  // ── Analytics ──
  ANALYTICS_READ: 'cap:analytics.read',

  // ── Payments / Payouts ──
  PAYMENTS_CONNECT_CREATE: 'cap:payments.connect.create',
  PAYMENTS_CONNECT_READ: 'cap:payments.connect.read',
  PAYMENTS_PAYOUTS_READ: 'cap:payments.payouts.read',
  PAYMENTS_PAYOUTS_CREATE: 'cap:payments.payouts.create',
  PAYMENTS_PAYOUTS_UPDATE: 'cap:payments.payouts.update',
  PAYMENTS_REFUND_CREATE: 'cap:payments.refund.create',
  PAYMENTS_LEDGER_READ: 'cap:payments.ledger.read',
  PAYMENTS_REPORTS_READ: 'cap:payments.reports.read',
  PAYOUTS_CONNECT_CREATE: 'cap:payouts.connect.create',
  PAYOUTS_CONNECT_READ: 'cap:payouts.connect.read',
  PAYOUTS_EARNINGS_READ: 'cap:payouts.earnings.read',
  PAYOUTS_HISTORY_READ: 'cap:payouts.history.read',
  PAYOUTS_DASHBOARD_READ: 'cap:payouts.dashboard.read',
  PAYOUTS_REQUEST_CREATE: 'cap:payouts.request.create',
  OPS_PAYOUTS_CREATE: 'cap:ops.payouts.create',
  OPS_PAYOUTS_READ: 'cap:ops.payouts.read',

  // ── Ops Performance ──
  OPS_PERFORMANCE_READ: 'cap:ops.performance.read',
  OPS_PERFORMANCE_ADMIN: 'cap:ops.performance.admin',

  // ── AI Metadata ──
  AI_METADATA_READ: 'cap:ai_metadata.read',
  AI_METADATA_CREATE: 'cap:ai_metadata.create',
  AI_METADATA_CERTIFY: 'cap:ai_metadata.certify',

  // ── Print COGS ──
  OPS_PRINT_COGS_READ: 'cap:ops.print.cogs.read',
  OPS_PRINT_COGS_CREATE: 'cap:ops.print.cogs.create',

  // ── Digital Token Pricing ──
  OPS_DIGITAL_PRICING_READ: 'cap:ops.digital.pricing.read',
  OPS_DIGITAL_PRICING_CREATE: 'cap:ops.digital.pricing.create',

  // ── Time-Based Utility ──
  OPS_TIME_UTILITY_READ: 'cap:ops.time.utility.read',
  OPS_TIME_UTILITY_CREATE: 'cap:ops.time.utility.create',

  // ── Enterprise Licensing ──
  ENTERPRISE_LICENSE_READ: 'cap:enterprise.license.read',
  ENTERPRISE_LICENSE_CREATE: 'cap:enterprise.license.create',
  ENTERPRISE_LICENSE_UPDATE: 'cap:enterprise.license.update',
  ENTERPRISE_CLIENT_READ: 'cap:enterprise.client.read',
  ENTERPRISE_CLIENT_CREATE: 'cap:enterprise.client.create',
  ENTERPRISE_USAGE_READ: 'cap:enterprise.usage.read',
  ENTERPRISE_USAGE_CREATE: 'cap:enterprise.usage.create',
  ENTERPRISE_SUBSCRIPTION_READ: 'cap:enterprise.subscription.read',
  ENTERPRISE_SUBSCRIPTION_CREATE: 'cap:enterprise.subscription.create',
  ENTERPRISE_SUBSCRIPTION_UPDATE: 'cap:enterprise.subscription.update',
  ENTERPRISE_REPORTS_READ: 'cap:enterprise.reports.read',

  // ── Developer Portal ──
  DEVELOPER_READ: 'cap:developer.read',
  DEVELOPER_CREATE: 'cap:developer.create',
  DEVELOPER_UPDATE: 'cap:developer.update',
  DEVELOPER_KEYS_READ: 'cap:developer.keys.read',
  DEVELOPER_KEYS_CREATE: 'cap:developer.keys.create',
  DEVELOPER_KEYS_DELETE: 'cap:developer.keys.delete',
  DEVELOPER_AUTH_VERIFY: 'cap:developer.auth.verify',
  DEVELOPER_USAGE_READ: 'cap:developer.usage.read',
  DEVELOPER_WEBHOOKS_READ: 'cap:developer.webhooks.read',
  DEVELOPER_WEBHOOKS_CREATE: 'cap:developer.webhooks.create',
  DEVELOPER_WEBHOOKS_DELETE: 'cap:developer.webhooks.delete',
  DEVELOPER_PLANS_READ: 'cap:developer.plans.read',
  DEVELOPER_SUBSCRIPTION_READ: 'cap:developer.subscription.read',
  DEVELOPER_SUBSCRIPTION_CREATE: 'cap:developer.subscription.create',
  DEVELOPER_TICKETS_READ: 'cap:developer.tickets.read',
  DEVELOPER_TICKETS_CREATE: 'cap:developer.tickets.create',
  DEVELOPER_TICKETS_UPDATE: 'cap:developer.tickets.update',
  DEVELOPER_DASHBOARD_READ: 'cap:developer.dashboard.read',
  DEVELOPER_INTERNAL_LOG: 'cap:developer.internal.log',
  DEVELOPER_RATE_LIMIT_READ: 'cap:developer.rate_limit.read',

  // ── Business Metrics / Dashboards ──
  OPS_BUSINESS_METRICS_READ: 'cap:ops.business_metrics.read',

  // ── Error Tracking ──
  OPS_ERRORS_READ: 'cap:ops.errors.read',
  OPS_ERRORS_UPDATE: 'cap:ops.errors.update',
  OPS_ALERTS_READ: 'cap:ops.alerts.read',
  OPS_ALERTS_UPDATE: 'cap:ops.alerts.update',

  // ── Payout Monitoring ──
  OPS_PAYOUT_MONITORING_READ: 'cap:ops.payout_monitoring.read',

  // ── Dashboard ──
  OPS_DASHBOARD_READ: 'cap:ops.dashboard.read',

  // ── ML Modules ──
  ML_PREFLIGHT_READ: 'cap:ml.preflight.read',
  ML_PREFLIGHT_CREATE: 'cap:ml.preflight.create',
  ML_DEFECT_READ: 'cap:ml.defect.read',
  ML_DEFECT_CREATE: 'cap:ml.defect.create',
  ML_TURNAROUND_READ: 'cap:ml.turnaround.read',
  ML_TURNAROUND_CREATE: 'cap:ml.turnaround.create',
  ML_RECOMMENDATIONS_READ: 'cap:ml.recommendations.read',
  ML_RECOMMENDATIONS_CREATE: 'cap:ml.recommendations.create',
  ML_RECOMMENDATIONS_ADMIN: 'cap:ml.recommendations.admin',
  ML_WEIGHTS_READ: 'cap:ml.weights.read',
  ML_RETRAIN_TRIGGER: 'cap:ml.retrain.trigger',

  // ── Disputes ──
  PAYMENTS_DISPUTES_READ: 'cap:payments.disputes.read',

  // ── Reconciliation ──
  PAYMENTS_RECONCILIATION_READ: 'cap:payments.reconciliation.read',
  PAYMENTS_RECONCILIATION_CREATE: 'cap:payments.reconciliation.create',
  PAYMENTS_RECONCILIATION_UPDATE: 'cap:payments.reconciliation.update',

  // ── Payout Freezes ──
  PAYMENTS_FREEZES_READ: 'cap:payments.freezes.read',
  PAYMENTS_FREEZES_CREATE: 'cap:payments.freezes.create',
  PAYMENTS_FREEZES_UPDATE: 'cap:payments.freezes.update',

  // ── Compliance & Audit ──
  COMPLIANCE_EXPORT_READ: 'cap:compliance.export.read',
  COMPLIANCE_USER_DATA_READ: 'cap:compliance.user_data.read',
  COMPLIANCE_USER_DATA_DELETE: 'cap:compliance.user_data.delete',

  // ── Ops Security ──
  OPS_SECURITY_READ: 'cap:ops.security.read',
  OPS_SECURITY_ADMIN: 'cap:ops.security.admin',

  // ── Ops Observability ──
  OPS_OBSERVABILITY_READ: 'cap:ops.observability.read',

  // ── Passport / Verification Network ──
  PASSPORT_ISSUE: 'cap:passport.issue',
  PASSPORT_ADMIN: 'cap:passport.admin',
  PASSPORT_READ: 'cap:passport.read',
  RIGHTS_POLICY_PUBLISH: 'cap:rights.policy.publish',
  DISPUTE_OPEN: 'cap:dispute.open',
  DISPUTE_RESOLVE: 'cap:dispute.resolve',
  SIGNER_KEYS_ADMIN: 'cap:signer_keys.admin',

  // ── Evidence Bundles + Fingerprints (Sprint 2) ──
  EVIDENCE_WRITE: 'cap:evidence.write',
  EVIDENCE_READ: 'cap:evidence.read',
  FINGERPRINT_ADMIN: 'cap:fingerprint.admin',

  // ── Partner SDK + Rights Snapshotter (Sprint 3) ──
  PARTNER_KEYS_ADMIN: 'cap:partner_keys.admin',

  // ── ETL Control Plane Admin (Sprint 7) ──
  ETL_ADMIN: 'cap:etl.admin',

  // ── Ops Admin API (Dashboard Analytics) ──
  OPS_ADMIN_READ: 'cap:ops.admin_api.read',
  OPS_ADMIN_WRITE: 'cap:ops.admin_api.write',

  // ── Ops Fraud Detection ──
  OPS_FRAUD_DETECTION_READ: 'cap:ops.fraud_detection.read',
  OPS_FRAUD_DETECTION_CREATE: 'cap:ops.fraud_detection.create',
  OPS_FRAUD_DETECTION_UPDATE: 'cap:ops.fraud_detection.update',

  // ── Ops Exhibition Loans ──
  OPS_EXHIBITION_LOANS_READ: 'cap:ops.exhibition_loans.read',
  OPS_EXHIBITION_LOANS_CREATE: 'cap:ops.exhibition_loans.create',
  OPS_EXHIBITION_LOANS_UPDATE: 'cap:ops.exhibition_loans.update',

  // ── Ops Fractional Ownership ──
  OPS_FRACTIONAL_READ: 'cap:ops.fractional.read',
  OPS_FRACTIONAL_CREATE: 'cap:ops.fractional.create',
  OPS_FRACTIONAL_GOVERNANCE: 'cap:ops.fractional.governance',

  // ── Ops Institutions ──
  OPS_INSTITUTIONS_READ: 'cap:ops.institutions.read',
  OPS_INSTITUTIONS_CREATE: 'cap:ops.institutions.create',

  // ── Chroma Intake & Derivatives ──
  CHROMA_INTAKE_READ: 'cap:chroma.intake.read',
  CHROMA_INTAKE_CREATE: 'cap:chroma.intake.create',
  ARC_DERIVATIVES_READ: 'cap:arc.derivatives.read',
  ARC_DERIVATIVES_CREATE: 'cap:arc.derivatives.create',
  DERIVATIVE_DLQ_READ: 'cap:derivative.dlq.read',
  DERIVATIVE_DLQ_ADMIN: 'cap:derivative.dlq.admin',
  DERIVATIVE_QUOTAS_READ: 'cap:derivative.quotas.read',
  DERIVATIVE_QUOTAS_ADMIN: 'cap:derivative.quotas.admin',
  DERIVATIVE_REPLAN_CREATE: 'cap:derivative.replan.create',

  // ── Chroma Master Studio (CMS) ──
  CMS_SESSIONS_READ: 'cap:cms.sessions.read',
  CMS_SESSIONS_CREATE: 'cap:cms.sessions.create',
  CMS_SESSIONS_UPDATE: 'cap:cms.sessions.update',
  CMS_GRAPHS_READ: 'cap:cms.graphs.read',
  CMS_GRAPHS_CREATE: 'cap:cms.graphs.create',
  CMS_RENDER_CREATE: 'cap:cms.render.create',
  CMS_RENDER_READ: 'cap:cms.render.read',
  CMS_EXPORT_CREATE: 'cap:cms.export.create',
  CMS_MANIFEST_READ: 'cap:cms.manifest.read',
  CMS_ADMIN_READ: 'cap:cms.admin.read',
  CMS_COLOR_SPEC_ADMIN: 'cap:cms.color_spec.admin',
  CMS_METRICS_ADMIN: 'cap:cms.metrics.admin',
  CMS_APPROVER: 'cap:cms.approver',
  CMS_MEASUREMENT_CREATE: 'cap:cms.measurement.create',
  CMS_SCORECARD_CREATE: 'cap:cms.scorecard.create',
  CMS_SCORECARD_READ: 'cap:cms.scorecard.read',
  CMS_INCIDENT_CREATE: 'cap:cms.incident.create',
  CMS_INCIDENT_READ: 'cap:cms.incident.read',
  CMS_INCIDENT_UPDATE: 'cap:cms.incident.update',
  CMS_RECIPE_CREATE: 'cap:cms.recipe.create',
  CMS_RECIPE_READ: 'cap:cms.recipe.read',
  CMS_PROOF_RENDER_CREATE: 'cap:cms.proof_render.create',

  // ── Chroma Master Artist ──────────────────────────────────
  CMA_DOCUMENTS_CREATE:    'cap:cma.documents.create',
  CMA_DOCUMENTS_READ:      'cap:cma.documents.read',
  CMA_DOCUMENTS_UPDATE:    'cap:cma.documents.update',
  CMA_DOCUMENTS_DELETE:    'cap:cma.documents.delete',
  CMA_VERSIONS_CREATE:     'cap:cma.versions.create',
  CMA_VERSIONS_READ:       'cap:cma.versions.read',
  CMA_EXPORT_CREATE:       'cap:cma.export.create',
  CMA_EXPORT_READ:         'cap:cma.export.read',
  CMA_ADMIN:               'cap:cma.admin',

  // ── Deep Zoom Tiles ──
  TILE_RENDER_CREATE: 'cap:tile.render.create',
  TILE_MANIFEST_READ: 'cap:tile.manifest.read',

  // ── Print Derivatives ──
  PRINT_DERIVATIVE_CREATE: 'cap:print.derivative.create',
  PRINT_DERIVATIVE_READ: 'cap:print.derivative.read',
  PRINT_QA_APPROVE: 'cap:print.qa.approve',

  // ── Chroma Booking ──
  CHROMA_BOOKING_READ: 'cap:chroma.booking.read',
  CHROMA_BOOKING_CREATE: 'cap:chroma.booking.create',
  CHROMA_BOOKING_MANAGE: 'cap:chroma.booking.manage',
  CHROMA_AVAILABILITY_READ: 'cap:chroma.availability.read',
  CHROMA_AVAILABILITY_MANAGE: 'cap:chroma.availability.manage',

  // ── Print Pricing (v1 API) ──
  PRINT_PRICING_READ: 'cap:print_pricing.read',
  PRINT_PRICING_CREATE: 'cap:print_pricing.create',

  // ── Pricing (v1 API) ──
  PRICING_READ: 'cap:pricing.read',
  PRICING_CREATE: 'cap:pricing.create',

  // ── Secondary Marketplace ──
  OPS_SECONDARY_MARKET_READ: 'cap:ops.secondary_market.read',
  OPS_SECONDARY_MARKET_CREATE: 'cap:ops.secondary_market.create',
  OPS_SECONDARY_MARKET_DELETE: 'cap:ops.secondary_market.delete',

  // ── Eagle Print Orchestrator ──
  EAGLE_PRINT_JOBS_READ: 'cap:eagle.print_jobs.read',
  EAGLE_PRINT_JOBS_MANAGE: 'cap:eagle.print_jobs.manage',
  EAGLE_PRINT_PRESETS_ADMIN: 'cap:eagle.print_presets.admin',
  EAGLE_PRINT_AGENT: 'cap:eagle.print_agent',

  // ── ARC Trust Gate ──
  ARC_TRUST_GATE_READ: 'cap:arc.trust_gate.read',
  ARC_TRUST_GATE_ADMIN: 'cap:arc.trust_gate.admin',

  // ── ARC Derivative Recipes ──
  ARC_RECIPES_READ: 'cap:arc.recipes.read',
  ARC_RECIPES_ADMIN: 'cap:arc.recipes.admin',

  // ── ARC Rights Ledger ──
  ARC_RIGHTS_READ: 'cap:arc.rights.read',
  ARC_RIGHTS_ADMIN: 'cap:arc.rights.admin',

  // ── ARC Asset Passport ──
  ARC_PASSPORT_READ: 'cap:arc.passport.read',
  ARC_PASSPORT_ADMIN: 'cap:arc.passport.admin',

  // ── ARC Utility Schedule ──
  ARC_UTILITY_READ: 'cap:arc.utility.read',
  ARC_UTILITY_ADMIN: 'cap:arc.utility.admin',

  // ── ARC Licensing Deal Room ──
  ARC_LICENSING_READ: 'cap:arc.licensing.read',
  ARC_LICENSING_ADMIN: 'cap:arc.licensing.admin',

  // ── ARC Contract Management ──
  ARC_CONTRACTS_READ: 'cap:arc.contracts.read',
  ARC_CONTRACTS_ADMIN: 'cap:arc.contracts.admin',

  // ── Billing (Customer) ──
  BILLING_INVOICES_READ: 'cap:billing.invoices.read',
  BILLING_INVOICES_PAY: 'cap:billing.invoices.pay',

  // ── Billing (Admin) ──
  BILLING_ADMIN_CREATE: 'cap:billing.admin.create',
  BILLING_ADMIN_ISSUE: 'cap:billing.admin.issue',
  BILLING_ADMIN_VOID: 'cap:billing.admin.void',
  BILLING_ADMIN_READ: 'cap:billing.admin.read',
  BILLING_ADMIN_RESEND: 'cap:billing.admin.resend',

  // ── Billing Exceptions ──
  BILLING_EXCEPTIONS_READ: 'cap:billing.exceptions.read',
  BILLING_EXCEPTIONS_RESOLVE: 'cap:billing.exceptions.resolve',

  // ── Estimates ──
  ESTIMATE_ADMIN_CREATE: 'cap:estimate.admin.create',
  ESTIMATE_ADMIN_READ: 'cap:estimate.admin.read',
  ESTIMATE_ADMIN_SEND: 'cap:estimate.admin.send',
  ESTIMATE_ADMIN_CONVERT: 'cap:estimate.admin.convert',

  // ── Credit Notes ──
  CREDIT_NOTE_ADMIN_CREATE: 'cap:credit_note.admin.create',
  CREDIT_NOTE_ADMIN_READ: 'cap:credit_note.admin.read',
  CREDIT_NOTE_ADMIN_UPDATE: 'cap:credit_note.admin.update',
  CREDIT_NOTE_ADMIN_ISSUE: 'cap:credit_note.admin.issue',
  CREDIT_NOTE_ADMIN_VOID: 'cap:credit_note.admin.void',

  // ── Vendor Management ──
  VENDOR_ADMIN_CREATE: 'cap:vendor.admin.create',
  VENDOR_ADMIN_READ: 'cap:vendor.admin.read',
  VENDOR_ADMIN_UPDATE: 'cap:vendor.admin.update',

  // ── Products & Services ──
  PRODUCT_ADMIN_CREATE: 'cap:product.admin.create',
  PRODUCT_ADMIN_READ: 'cap:product.admin.read',
  PRODUCT_ADMIN_UPDATE: 'cap:product.admin.update',
  PRODUCT_ADMIN_DELETE: 'cap:product.admin.delete',
  PRODUCT_CATEGORY_ADMIN_CREATE: 'cap:product_category.admin.create',
  PRODUCT_CATEGORY_ADMIN_READ: 'cap:product_category.admin.read',
  PRODUCT_CATEGORY_ADMIN_UPDATE: 'cap:product_category.admin.update',
  INVENTORY_ADMIN_READ: 'cap:inventory.admin.read',
  INVENTORY_ADMIN_ADJUST: 'cap:inventory.admin.adjust',

  // ── Purchase Orders ──
  PURCHASE_ORDER_ADMIN_CREATE: 'cap:purchase_order.admin.create',
  PURCHASE_ORDER_ADMIN_READ: 'cap:purchase_order.admin.read',
  PURCHASE_ORDER_ADMIN_UPDATE: 'cap:purchase_order.admin.update',
  PURCHASE_ORDER_ADMIN_SEND: 'cap:purchase_order.admin.send',
  PURCHASE_ORDER_ADMIN_RECEIVE: 'cap:purchase_order.admin.receive',

  // ── Customer Management ──
  CUSTOMER_ADMIN_CREATE: 'cap:customer.admin.create',
  CUSTOMER_ADMIN_READ: 'cap:customer.admin.read',
  CUSTOMER_ADMIN_UPDATE: 'cap:customer.admin.update',
  CUSTOMER_NOTES_CREATE: 'cap:customer.notes.create',
  CUSTOMER_NOTES_READ: 'cap:customer.notes.read',

  // ── Tax Rates ──
  TAX_RATE_ADMIN_CREATE: 'cap:tax_rate.admin.create',
  TAX_RATE_ADMIN_READ: 'cap:tax_rate.admin.read',
  TAX_RATE_ADMIN_UPDATE: 'cap:tax_rate.admin.update',

  // ── Recurring Invoices ──
  RECURRING_ADMIN_CREATE: 'cap:recurring.admin.create',
  RECURRING_ADMIN_READ: 'cap:recurring.admin.read',
  RECURRING_ADMIN_UPDATE: 'cap:recurring.admin.update',
  RECURRING_ADMIN_ACTIVATE: 'cap:recurring.admin.activate',
  RECURRING_ADMIN_CANCEL: 'cap:recurring.admin.cancel',
  RECURRING_ADMIN_GENERATE: 'cap:recurring.admin.generate',

  // ── Expense Management ──
  EXPENSE_ADMIN_CREATE:   'cap:expense.admin.create',
  EXPENSE_ADMIN_READ:     'cap:expense.admin.read',
  EXPENSE_ADMIN_UPDATE:   'cap:expense.admin.update',
  EXPENSE_ADMIN_APPROVE:  'cap:expense.admin.approve',
  EXPENSE_ADMIN_PAY:      'cap:expense.admin.pay',
  EXPENSE_CATEGORY_ADMIN: 'cap:expense_category.admin',

  // ── Financial Reports ──
  REPORTS_FINANCIAL_READ: 'cap:reports.financial.read',

  // ── EFOS RIP Engine ──
  EFOS_RIP_JOBS_CREATE: 'cap:efos.rip.jobs.create',
  EFOS_RIP_JOBS_READ: 'cap:efos.rip.jobs.read',
  EFOS_RIP_OPERATE: 'cap:efos.rip.operate',
  EFOS_RIP_TRANSPORT_ADMIN: 'cap:efos.rip.transport.admin',

  // ── EFOS Chain Registry ──
  EFOS_CHAIN_REGISTRY_ADMIN: 'cap:efos.chain_registry.admin',

  // ── EFOS Derivative Resize ──
  EFOS_DERIVATIVE_RESIZE_PLAN: 'cap:efos.derivative.resize.plan',
  EFOS_DERIVATIVE_RESIZE_RENDER: 'cap:efos.derivative.resize.render',
  EFOS_DERIVATIVE_RESIZE_VERIFY: 'cap:efos.derivative.resize.verify',

  // ── EFOS Derivative Manifest ──
  EFOS_DERIVATIVE_MANIFEST_READ: 'cap:efos.derivative.manifest.read',

  // ── EFOS Advisory Governance ──
  EFOS_ADVISORY_READ: 'cap:efos.advisory.read',
  EFOS_ADVISORY_OPERATE: 'cap:efos.advisory.operate',
  EFOS_ADVISORY_ADMIN: 'cap:efos.advisory.admin',

  // ── EFOS Anchor Jobs ──
  EFOS_ANCHOR_READ: 'cap:efos.anchor.read',
  EFOS_ANCHOR_OPERATE: 'cap:efos.anchor.operate',
  EFOS_ANCHOR_ADMIN: 'cap:efos.anchor.admin',

  // ── EFOS Color Governance ──
  EFOS_COLOR_POLICY_READ: 'cap:efos.color.policy.read',
  EFOS_COLOR_POLICY_ADMIN: 'cap:efos.color.policy.admin',
  EFOS_ICC_REGISTRY_READ: 'cap:efos.color.icc.read',
  EFOS_ICC_REGISTRY_ADMIN: 'cap:efos.color.icc.admin',
  EFOS_ICC_PROFILE_APPROVE: 'cap:efos.color.icc.profile.approve',
  EFOS_TRANSFORM_SPEC_READ: 'cap:efos.color.transform_spec.read',
  EFOS_TRANSFORM_SPEC_ADMIN: 'cap:efos.color.transform_spec.admin',
  EFOS_COLOR_QA_READ: 'cap:efos.color.qa.read',
  EFOS_COLOR_QA_OPERATE: 'cap:efos.color.qa.operate',
  EFOS_COLOR_QA_ADMIN: 'cap:efos.color.qa.admin',

  // ── EFOS Print Jobs v1 ──
  EFOS_PRINT_JOB_CREATE: 'cap:efos.print.job.create',
  EFOS_PRINT_JOB_READ:   'cap:efos.print.job.read',

  // ── EFOS ChannelSet Registry ──
  EFOS_CHANNELSET_READ:    'cap:efos.channelset.read',
  EFOS_CHANNELSET_APPROVE: 'cap:efos.channelset.approve',
  EFOS_CHANNELSET_ADMIN:   'cap:efos.channelset.admin',

  // ── EFOS Color Pipeline Configs (CPC) ──
  EFOS_COLOR_PIPELINE_READ:    'cap:efos.color.pipeline.read',
  EFOS_COLOR_PIPELINE_APPROVE: 'cap:efos.color.pipeline.approve',
  EFOS_COLOR_PIPELINE_ADMIN:   'cap:efos.color.pipeline.admin',

  // ── EFOS Calibration States ──
  EFOS_CALIBRATION_READ:    'cap:efos.calibration.read',
  EFOS_CALIBRATION_APPROVE: 'cap:efos.calibration.approve',
  EFOS_CALIBRATION_ADMIN:   'cap:efos.calibration.admin',

  // ── EFOS Admin Actions (signed action protocol) ──
  EFOS_ADMIN_ACTION_PREPARE: 'cap:efos.admin.action.prepare',
  EFOS_ADMIN_ACTION_COMMIT:  'cap:efos.admin.action.commit',

  // ── Ops Admin Settings ──
  OPS_ADMIN_SETTINGS_READ:  'cap:ops.admin.settings.read',
  OPS_ADMIN_SETTINGS_WRITE: 'cap:ops.admin.settings.write',

  // ── Ops Admin Notifications ──
  OPS_ADMIN_NOTIFICATIONS_READ:  'cap:ops.admin.notifications.read',
  OPS_ADMIN_NOTIFICATIONS_WRITE: 'cap:ops.admin.notifications.write',

  // ── Ops Admin User Suspension ──
  OPS_ADMIN_USERS_SUSPEND: 'cap:ops.admin.users.suspend',

  // ── Report Scheduling ──
  REPORTS_SCHEDULE_READ:   'cap:reports.schedule.read',
  REPORTS_SCHEDULE_CREATE: 'cap:reports.schedule.create',

  // ── Billing: Duplicate, Reminder, Late Fee ──
  BILLING_ADMIN_DUPLICATE: 'cap:billing.admin.duplicate',
  BILLING_ADMIN_REMINDER:  'cap:billing.admin.reminder',
  BILLING_ADMIN_LATE_FEE:  'cap:billing.admin.late_fee',

  // ── Billing: Reconciliation ──
  BILLING_RECON_READ:   'cap:billing.recon.read',
  BILLING_RECON_CREATE: 'cap:billing.recon.create',
  BILLING_RECON_UPDATE: 'cap:billing.recon.update',

  // ── Billing: Dunning ──
  BILLING_DUNNING_READ:     'cap:billing.dunning.read',
  BILLING_DUNNING_ESCALATE: 'cap:billing.dunning.escalate',
  BILLING_DUNNING_CANCEL:   'cap:billing.dunning.cancel',

  // ── Billing: Batch Operations ──
  BILLING_ADMIN_BATCH: 'cap:billing.admin.batch',

  // ── Expense: Batch Operations ──
  EXPENSE_ADMIN_BATCH: 'cap:expense.admin.batch',

  // ── Expense: Budget ──
  EXPENSE_BUDGET_READ: 'cap:expense.budget.read',

  // ── Customer: Health, Merge, Archive, Bulk ──
  CUSTOMER_HEALTH_READ:    'cap:customer.health.read',
  CUSTOMER_HEALTH_COMPUTE: 'cap:customer.health.compute',
  CUSTOMER_ADMIN_MERGE:    'cap:customer.admin.merge',
  CUSTOMER_ADMIN_ARCHIVE:  'cap:customer.admin.archive',
  CUSTOMER_ADMIN_BULK:     'cap:customer.admin.bulk',

  // ── Vendor: Contacts, Performance, Compliance ──
  VENDOR_CONTACTS_READ:    'cap:vendor.contacts.read',
  VENDOR_CONTACTS_CREATE:  'cap:vendor.contacts.create',
  VENDOR_PERFORMANCE_READ:   'cap:vendor.performance.read',
  VENDOR_PERFORMANCE_CREATE: 'cap:vendor.performance.create',
  VENDOR_COMPLIANCE_READ:   'cap:vendor.compliance.read',
  VENDOR_COMPLIANCE_CREATE: 'cap:vendor.compliance.create',
  VENDOR_COMPLIANCE_UPDATE: 'cap:vendor.compliance.update',

  // ── Product: Import, Export, Lifecycle, Cost ──
  PRODUCT_ADMIN_IMPORT:    'cap:product.admin.import',
  PRODUCT_ADMIN_EXPORT:    'cap:product.admin.export',
  PRODUCT_ADMIN_LIFECYCLE: 'cap:product.admin.lifecycle',
  PRODUCT_COST_READ:       'cap:product.cost.read',

  // ── Purchase Order: Three-Way Match ──
  PURCHASE_ORDER_ADMIN_MATCH: 'cap:purchase_order.admin.match',

  // ── Estimate: Followup, Analytics ──
  ESTIMATE_ADMIN_FOLLOWUP:  'cap:estimate.admin.followup',
  ESTIMATE_ANALYTICS_READ:  'cap:estimate.analytics.read',

  // ── Recurring: Prorate, Failures ──
  RECURRING_ADMIN_PRORATE:   'cap:recurring.admin.prorate',
  RECURRING_FAILURES_READ:   'cap:recurring.failures.read',
  RECURRING_FAILURES_RETRY:  'cap:recurring.failures.retry',

  // ── ETL: Bulk, Performance ──
  ETL_ADMIN_BULK:        'cap:etl.admin.bulk',
  ETL_PERFORMANCE_READ:  'cap:etl.performance.read',

  // ── Derivative: DLQ Bulk, Config History ──
  DERIVATIVE_DLQ_BULK:          'cap:derivative.dlq.bulk',
  DERIVATIVE_CONFIG_HISTORY_READ: 'cap:derivative.config_history.read',

  // ── Admin User Invites & Roles ──
  OPS_ADMIN_USERS_INVITE: 'cap:ops.admin.users.invite',
  OPS_ADMIN_USERS_ROLES:  'cap:ops.admin.users.roles',

  // ── Ops Maintenance Mode ──
  OPS_ADMIN_MAINTENANCE: 'cap:ops.admin.maintenance',

  // ── Billing: Credit Limits ──
  BILLING_CREDIT_LIMIT_READ:   'cap:billing.credit_limit.read',
  BILLING_CREDIT_LIMIT_CREATE: 'cap:billing.credit_limit.create',
  BILLING_CREDIT_LIMIT_UPDATE: 'cap:billing.credit_limit.update',

  // ── Cortex EFOS (Provenance-Native AI) ──
  CORTEX_EFOS_READ:  'cap:cortex.efos.read',
  CORTEX_EFOS_WRITE: 'cap:cortex.efos.write',

  // ── ARC Trust Protocol (ATP) ──
  ATP_ADMIN: 'cap:atp.admin',

  // ── Fingerprint Stack (Multi-Layer) ──
  FINGERPRINT_STACK_READ: 'cap:fingerprint.stack.read',
  FINGERPRINT_STACK_ADMIN: 'cap:fingerprint.stack.admin',

  // ── Artist Identity Verification ──
  ARTIST_IDENTITY_READ: 'cap:artist.identity.read',
  ARTIST_IDENTITY_ADMIN: 'cap:artist.identity.admin',
  ARTIST_IDENTITY_VERIFY: 'cap:artist.identity.verify',

  // ── Ownership Wallet ──
  WALLET_READ: 'cap:wallet.read',
  WALLET_CREATE: 'cap:wallet.create',
  WALLET_ADMIN: 'cap:wallet.admin',

  // ── Dataset Packaging ──
  DATASET_READ: 'cap:dataset.read',
  DATASET_CREATE: 'cap:dataset.create',
  DATASET_UPDATE: 'cap:dataset.update',
  DATASET_PUBLISH: 'cap:dataset.publish',
  DATASET_ACCESS_GRANT: 'cap:dataset.access.grant',
  DATASET_ACCESS_REVOKE: 'cap:dataset.access.revoke',
  DATASET_ADMIN: 'cap:dataset.admin',

  // ── ARC Hub ──
  HUB_FEED_READ: 'cap:hub.feed.read',
  HUB_ATLAS_READ: 'cap:hub.atlas.read',

  // ── Enterprise Fleet Dispatch ──
  EF_DISPATCH_WRITE: 'cap:ef.dispatch.write',
  EF_DISPATCH_READ: 'cap:ef.dispatch.read',
  EF_SIDECAR_HEALTH: 'cap:ef.sidecar.health',
} as const;

export type Capability = (typeof CAPABILITIES)[keyof typeof CAPABILITIES];
