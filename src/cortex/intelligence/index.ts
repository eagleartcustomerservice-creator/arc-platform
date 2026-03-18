/**
 * Cortex Intelligence Layer — domain-specific reasoning modules.
 */

export { CmsAutomationBridge } from './CmsAutomationBridge.js';
export type { NLEditCommand, ParsedEditOps, CorrectionSuggestion, BatchAnalysisResult, PresetPattern } from './CmsAutomationBridge.js';

export { LicensingAdvisor } from './LicensingAdvisor.js';
export type { DealScore, PricingRecommendation, StalledDeal, RenewalPrediction, ClientAssetMatch, PipelineHealth } from './LicensingAdvisor.js';

export { RevenueAnalytics } from './RevenueAnalytics.js';
export type { RevenueForecast, PortfolioAnalysis, DemandSignal, EditionLifecycle } from './RevenueAnalytics.js';
