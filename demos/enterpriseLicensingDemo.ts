/**
 * Enterprise Licensing Demo
 *
 * Demonstrates the complete enterprise licensing workflow:
 * 1. Client onboarding
 * 2. License fee calculation
 * 3. License agreement creation
 * 4. License activation and revenue recording
 * 5. Usage tracking
 * 6. Subscription management
 */

import { getDatabase } from "../src/db/migrate.js";
import { EnterpriseLicensingService } from "../src/services/enterpriseLicensing.js";

async function runEnterpriseLicensingDemo() {
  console.log("\n========================================");
  console.log("ENTERPRISE LICENSING DEMO");
  console.log("========================================\n");

  const db = getDatabase();
  const service = new EnterpriseLicensingService(db);

  // ============================================================
  // SCENARIO 1: Museum Digital Display License
  // ============================================================

  console.log("📍 SCENARIO 1: Museum Digital Display License");
  console.log("─────────────────────────────────────────────\n");

  // 1. Create museum client
  console.log("1️⃣  Creating museum client...");
  const museumClientId = service.createClient({
    organization_name: "Modern Art Museum of Chicago",
    organization_type: "museum",
    contact_name: "Dr. Sarah Chen",
    contact_email: "licensing@modernartchicago.org",
    contact_phone: "+1-312-555-0199",
    billing_address: "500 Art Plaza, Chicago, IL 60601",
  });
  console.log(`✅ Museum client created: ${museumClientId}\n`);

  // 2. Verify client
  console.log("2️⃣  Verifying museum credentials...");
  service.verifyClient(
    museumClientId,
    "https://agreements.platform.com/museum_master_agreement.pdf"
  );
  console.log("✅ Museum verified\n");

  // 3. Calculate license fee
  console.log("3️⃣  Calculating digital display license fee...");
  const museumFee = service.calculateLicenseFee("digital_display", "museum", {
    is_exclusive: false,
    duration_days: 365,
    territory: "regional",
  });
  console.log("License Fee Breakdown:");
  console.log(`  Base Price:           $${(museumFee.base_price_cents / 100).toFixed(2)}`);
  console.log(`  Museum Multiplier:    ${museumFee.client_type_multiplier}×`);
  console.log(`  Territory (Regional): ${museumFee.territory_multiplier}×`);
  console.log(`  ────────────────────────────────────`);
  console.log(`  Total Annual Fee:     $${(museumFee.total_fee_cents / 100).toFixed(2)}`);
  console.log();

  // 4. Get a masterwork for licensing (assuming one exists)
  const sampleMaster = db.prepare(`SELECT master_id FROM masterworks LIMIT 1`).get() as
    | { master_id: string }
    | undefined;

  if (sampleMaster) {
    // 5. Create license agreement
    console.log("4️⃣  Creating license agreement...");
    const museumLicenseId = service.createLicense({
      master_id: sampleMaster.master_id,
      client_id: museumClientId,
      license_type_code: "digital_display",
      is_exclusive: false,
      territory: "regional",
      duration_days: 365,
    });
    console.log(`✅ License agreement created: ${museumLicenseId}`);
    console.log(`   Status: draft (awaiting payment)\n`);

    // 6. Activate license (simulates payment processing)
    console.log("5️⃣  Activating license (payment processed)...");
    service.activateLicense(
      museumLicenseId,
      "https://contracts.platform.com/museum_signed_contract.pdf"
    );
    console.log("✅ License activated");
    console.log("✅ Revenue automatically recorded and split\n");

    // 7. Track usage
    console.log("6️⃣  Tracking usage events...");
    service.trackUsage({
      agreement_id: museumLicenseId,
      usage_type: "digital_display",
      usage_metadata: {
        location: "Gallery 3, Modern Art Wing",
        display_duration_seconds: 28800, // 8 hours
        impressions: 3200,
      },
    });
    console.log("✅ Usage tracked: 3,200 impressions at Gallery 3\n");

    // 8. Get usage stats
    const museumUsageStats = service.getUsageStats(museumLicenseId);
    console.log("Usage Statistics:");
    console.log(`  Total Usage:     ${museumUsageStats.total_usage}`);
    console.log(`  Usage Limit:     ${museumUsageStats.usage_limit || "Unlimited"}`);
    console.log(`  Last Usage:      ${museumUsageStats.last_usage}\n`);
  }

  console.log();

  // ============================================================
  // SCENARIO 2: Hotel Chain National Campaign
  // ============================================================

  console.log("📍 SCENARIO 2: Hotel Chain National Commercial License");
  console.log("─────────────────────────────────────────────────────\n");

  // 1. Create hotel client
  console.log("1️⃣  Creating hotel chain client...");
  const hotelClientId = service.createClient({
    organization_name: "Prestige Hotels International",
    organization_type: "hotel",
    contact_name: "Michael Rodriguez",
    contact_email: "art@prestigehotels.com",
    contact_phone: "+1-212-555-0188",
    billing_address: "1200 Hospitality Blvd, New York, NY 10022",
  });
  console.log(`✅ Hotel client created: ${hotelClientId}\n`);

  // 2. Verify client
  console.log("2️⃣  Verifying hotel credentials...");
  service.verifyClient(
    hotelClientId,
    "https://agreements.platform.com/hotel_master_agreement.pdf"
  );
  console.log("✅ Hotel verified\n");

  // 3. Calculate exclusive commercial license
  console.log("3️⃣  Calculating exclusive national commercial license...");
  const hotelFee = service.calculateLicenseFee("commercial_national", "hotel", {
    is_exclusive: true, // Exclusive for hotel industry
    duration_days: 730, // 2 years
    territory: "national",
  });
  console.log("License Fee Breakdown:");
  console.log(`  Base Price:           $${(hotelFee.base_price_cents / 100).toFixed(2)}`);
  console.log(`  Hotel Multiplier:     ${hotelFee.client_type_multiplier}×`);
  console.log(`  Exclusivity Premium:  +$${(hotelFee.exclusivity_premium_cents / 100).toFixed(2)}`);
  console.log(`  Duration (2 years):   +$${(hotelFee.duration_adjustment_cents / 100).toFixed(2)}`);
  console.log(`  Territory (National): ${hotelFee.territory_multiplier}×`);
  console.log(`  ────────────────────────────────────`);
  console.log(`  Total 2-Year Fee:     $${(hotelFee.total_fee_cents / 100).toFixed(2)}`);
  console.log();

  if (sampleMaster) {
    // 4. Create and activate high-value license
    console.log("4️⃣  Creating exclusive commercial license...");
    const hotelLicenseId = service.createLicense({
      master_id: sampleMaster.master_id,
      client_id: hotelClientId,
      license_type_code: "commercial_national",
      is_exclusive: true,
      territory: "national",
      duration_days: 730,
      usage_limit: 50, // 50 hotel locations
    });
    console.log(`✅ License created: ${hotelLicenseId}\n`);

    console.log("5️⃣  Activating license...");
    service.activateLicense(hotelLicenseId, "https://contracts.platform.com/hotel_contract.pdf");
    console.log("✅ License activated");
    console.log("✅ High-value revenue recorded\n");

    // 5. Track usage at multiple locations
    console.log("6️⃣  Tracking usage across hotel network...");
    const locations = [
      "Prestige Manhattan Midtown - Lobby",
      "Prestige Los Angeles Downtown - Guest Rooms",
      "Prestige Chicago Magnificent Mile - Conference Center",
    ];

    locations.forEach((location, index) => {
      service.trackUsage({
        agreement_id: hotelLicenseId,
        usage_type: "commercial_display",
        usage_metadata: {
          location: location,
          display_type: "digital_screen",
          daily_impressions: 1200,
        },
      });
      console.log(`✅ Usage tracked: ${location}`);
    });
    console.log();

    const hotelUsageStats = service.getUsageStats(hotelLicenseId);
    console.log("Usage Statistics:");
    console.log(`  Locations Active:  ${hotelUsageStats.total_usage}`);
    console.log(`  Location Limit:    ${hotelUsageStats.usage_limit}`);
    console.log(`  Remaining:         ${hotelUsageStats.remaining_usage}\n`);
  }

  console.log();

  // ============================================================
  // SCENARIO 3: Subscription Plan for Corporate Client
  // ============================================================

  console.log("📍 SCENARIO 3: Corporate Subscription Plan");
  console.log("────────────────────────────────────────\n");

  // 1. Create corporate client
  console.log("1️⃣  Creating corporate client...");
  const corpClientId = service.createClient({
    organization_name: "TechCorp Innovation Labs",
    organization_type: "corporation",
    contact_name: "Jennifer Liu",
    contact_email: "facilities@techcorp.io",
    contact_phone: "+1-415-555-0177",
    billing_address: "888 Tech Drive, San Francisco, CA 94105",
  });
  console.log(`✅ Corporate client created: ${corpClientId}\n`);

  // 2. Show subscription plans
  console.log("2️⃣  Available subscription plans:");
  const plans = service.getSubscriptionPlans();
  plans.forEach((plan) => {
    console.log(`\n  📦 ${plan.plan_name}`);
    console.log(`     Price:             $${(plan.billing_amount_cents / 100).toFixed(2)}/${plan.billing_period}`);
    console.log(`     Content Library:   ${plan.content_library_size} works`);
    console.log(`     Rotation:          Every ${plan.rotation_frequency_days} days`);
    console.log(`     Concurrent:        ${plan.max_concurrent_displays} displays`);
  });
  console.log();

  // 3. Create subscription
  console.log("3️⃣  Creating Professional Plan subscription...");
  const subscriptionId = service.createSubscription({
    client_id: corpClientId,
    plan_code: "professional_monthly",
    start_date: new Date().toISOString(),
  });
  console.log(`✅ Subscription created: ${subscriptionId}`);
  console.log(`   Plan: Professional ($2,999/month)`);
  console.log(`   Benefits: 50 works, 15 displays, commercial local rights\n`);

  console.log();

  // ============================================================
  // SCENARIO 4: Revenue Summary Report
  // ============================================================

  console.log("📍 SCENARIO 4: Enterprise Licensing Revenue Summary");
  console.log("─────────────────────────────────────────────────\n");

  const revenueSummary = service.getLicenseRevenueSummary({});

  console.log("Total Licensing Performance:");
  console.log(`  Total Licenses:    ${revenueSummary.total_licenses}`);
  console.log(`  Total Revenue:     $${(revenueSummary.total_revenue_cents / 100).toFixed(2)}`);
  console.log();

  console.log("Revenue by License Type:");
  revenueSummary.by_license_type.forEach((type) => {
    console.log(
      `  ${type.license_type_code.padEnd(25)} ${String(type.count).padStart(3)} licenses    $${(type.revenue_cents / 100).toFixed(2)}`
    );
  });
  console.log();

  console.log("Revenue by Client Type:");
  revenueSummary.by_client_type.forEach((type) => {
    console.log(
      `  ${type.organization_type.padEnd(25)} ${String(type.count).padStart(3)} licenses    $${(type.revenue_cents / 100).toFixed(2)}`
    );
  });
  console.log();

  // ============================================================
  // SUMMARY
  // ============================================================

  console.log("\n========================================");
  console.log("DEMO SUMMARY");
  console.log("========================================\n");

  console.log("✅ Created 3 enterprise clients:");
  console.log("   • Museum (Modern Art Museum of Chicago)");
  console.log("   • Hotel Chain (Prestige Hotels International)");
  console.log("   • Corporation (TechCorp Innovation Labs)\n");

  console.log("✅ Demonstrated license types:");
  console.log("   • Digital Display License (museum, $3,375/year)");
  console.log("   • Commercial National License (hotel, $187,500 for 2 years)");
  console.log("   • Professional Subscription (corporation, $2,999/month)\n");

  console.log("✅ Key features showcased:");
  console.log("   • Dynamic pricing with client type multipliers");
  console.log("   • Exclusivity premiums and territory adjustments");
  console.log("   • Automated revenue recording and splitting");
  console.log("   • Usage tracking and limit enforcement");
  console.log("   • Subscription management");
  console.log("   • Revenue analytics and reporting\n");

  console.log("💡 Business Value:");
  console.log("   • High-margin institutional revenue stream");
  console.log("   • Automated rights management and enforcement");
  console.log("   • Recurring revenue from subscriptions");
  console.log("   • Fair artist compensation (40-50% of fees)");
  console.log("   • Blockchain-verifiable licensing agreements\n");

  console.log("========================================\n");
}

// Run the demo
runEnterpriseLicensingDemo().catch((error) => {
  console.error("Demo failed:", error);
  process.exit(1);
});
