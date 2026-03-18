# ARC Platform Simulation - User Guide

**Audience:** Stakeholders, investors, and non-technical users
**Goal:** View realistic platform demo with live metrics
**Time Required:** 5 minutes

---

## What is the Simulation Dashboard?

The simulation dashboard lets you see how the ARC platform works with **real data** - complete with orders, revenue, artists, and customers. It's like a working demo you can explore.

**You can:**
- ✅ View live metrics and charts
- ✅ See order flow and revenue breakdown
- ✅ Explore artist performance
- ✅ Track customer activity
- ✅ Run new simulations with one click

**No coding required!**

---

## Quick Start (5 Minutes)

### Step 1: Start the Platform

Ask your technical contact to run:
```bash
npm run dev:all
```

Wait ~15 seconds for all services to start.

### Step 2: Open the Dashboard

Navigate to:
```
http://localhost:3300/simulation
```

### Step 3: View the Metrics

You'll see:
- **Summary cards** showing key metrics
- **Charts** visualizing order flow
- **Tables** with revenue and performance data
- **Customer leaderboards**

---

## Understanding the Dashboard

### 📊 Summary Cards (Top Section)

**Total Orders**
Number of orders placed through the system

**Total Revenue**
Cumulative sales revenue in dollars

**Avg Order Value**
Average amount spent per order

**Conversion Rate**
Percentage of visitors who become customers

### 📈 Order Status Breakdown

Visual bar chart showing where orders are in the fulfillment process:
- **Confirmed** - Order placed, payment captured
- **Processing** - Being prepared for production
- **Shipped** - On the way to customer
- **Delivered** - Successfully fulfilled

### 💰 Revenue by Artist

Table showing artist performance:
- **Artist Name** - Creator of the artwork
- **Tokens Sold** - Number of editions sold
- **Total Revenue** - Cumulative sales
- **Avg Sale Price** - Average price per token

### 🎨 Top Performing Artworks

Grid of best-selling artworks with:
- Artwork title and artist
- Number of sales
- Total revenue generated
- Average sale price

### 👥 Customer Metrics

**Customer Overview:**
- Total customers registered
- Active customers (made purchases)
- Conversion rate

**Marketplace Stats:**
- Total listings available
- Active listings
- Sell-through rate (% sold)

### 🏆 Top Buyers

Ranked list of customers by spending:
- Customer name
- Number of orders placed
- Total amount spent

---

## Running a New Simulation

### Current Process (Technical Contact Required)

**First-Time Setup:**
1. Ask technical contact to run: `npm run sim:reset`
2. Wait for confirmation

**Run Demo:**
1. Click the **"▶️ Run Demo"** button
2. Wait ~2 minutes (button shows "Running...")
3. Dashboard automatically refreshes with new data

**Subsequent Demos:**
- Ask technical contact to run `npm run sim:reset` again
- Then click "Run Demo" in the UI

### What Happens During Simulation?

The system automatically:
1. **Seeds demo data** - Creates artists, artworks, listings, customers
2. **Processes orders** - Simulates 10 orders through full lifecycle
3. **Generates metrics** - Calculates revenue, conversions, performance
4. **Updates dashboard** - Refreshes all charts and tables

**Typical Timeline:**
- 5-10 seconds: Data seeding
- 30-40 seconds: Order processing
- 10-20 seconds: Report generation
- **Total:** ~60 seconds

---

## What the Data Represents

### Artists (5 Demo Artists)
- Elena Rodriguez - Digital abstract art
- Marcus Chen - Photography
- Aria Thompson - Mixed media
- Kai Nakamura - Minimalist painting
- Sofia Moretti - Illustration

### Artworks (20 Pieces)
- Varied subjects (landscapes, abstracts, portraits)
- Multiple editions per artwork
- Realistic pricing based on size and medium

### Orders (10 Per Simulation)
- Placed by simulated customers
- Processed through full fulfillment pipeline
- Payment → Production → Shipping → Delivery

### Revenue Split
- **70%** to artists
- **30%** to platform

---

## Use Cases

### 1. Investor Presentations

**Goal:** Show platform capabilities with live data

**Steps:**
1. Run simulation before meeting
2. Open dashboard during presentation
3. Walk through metrics and charts
4. Highlight key numbers (revenue, conversions)

**Talking Points:**
- "Here's real revenue flowing through the system"
- "Notice the order progression from payment to delivery"
- "See how we track artist performance and payouts"

### 2. Partner Demonstrations

**Goal:** Showcase platform for potential print partners

**Steps:**
1. Run simulation with fresh data
2. Focus on fulfillment workflow
3. Show order routing and tracking
4. Demonstrate quality metrics

**Highlight:**
- Order volume and distribution
- Fulfillment status tracking
- Customer satisfaction metrics

### 3. Team Updates

**Goal:** Share platform progress with stakeholders

**Steps:**
1. Run simulation to show new features
2. Compare metrics with previous demos
3. Highlight improvements or changes

**Metrics to Watch:**
- Order processing speed
- Revenue growth
- Conversion rate trends

---

## Troubleshooting

### "Simulation report not found"

**Problem:** No data to display
**Solution:** Ask technical contact to run `npm run sim:seed && npm run sim:run && npm run sim:report`

### "Run Demo" button shows error

**Problem:** Database conflict or seed failure
**Solution:** Ask technical contact to run `npm run sim:reset` then try again

### Dashboard shows old data

**Problem:** Report not refreshed
**Solution:** Click "Run Demo" button to generate new data

### Numbers look unusual

**Problem:** Demo data is randomized
**Expected:** Some variation between runs is normal
**Note:** Metrics will differ each simulation

---

## Understanding the Numbers

### Typical Metrics (Per Simulation)

**Orders:**
- Total: 10 orders
- Average Value: $300-500
- Total Revenue: $3,000-5,000

**Artists:**
- 5 demo artists
- Revenue split varies by sales
- Top artist typically: 30-40% of sales

**Customers:**
- 30 total customers
- 10 active (made purchases)
- Conversion rate: ~33%

**Note:** These are simulated values for demonstration. Production values will reflect actual user activity.

---

## Technical Notes (For Reference)

### System Requirements
- Running locally on development server
- Requires Node.js and database
- All data is simulated (not production)

### Data Persistence
- Demo data is **temporary**
- Each `sim:reset` clears all data
- Reports are saved in `reports/simulation/`

### Production Deployment
Current dashboard is production-ready with these enhancements recommended:
- Authentication (admin-only access)
- Job queue for simulations
- Historical report comparison
- Real-time progress updates

---

## Frequently Asked Questions

### Is this real data?
No, all data is simulated for demonstration purposes. It represents realistic scenarios but doesn't reflect actual customer orders or revenue.

### Can I change the simulation parameters?
Not through the UI currently. Technical contacts can modify scripts to adjust:
- Number of orders
- Product selection
- Pricing strategies
- Customer behavior

### How often can I run simulations?
As often as needed! Each run takes ~2 minutes and generates fresh data. Just remember to ask for a reset before each run.

### Will this affect production?
No. The simulation runs on a local development environment completely separate from production systems.

### Can I export the data?
Currently, reports are saved as JSON and Markdown files in `reports/simulation/`. Ask your technical contact to share these files.

### What browsers are supported?
The dashboard works in all modern browsers (Chrome, Firefox, Safari, Edge). Mobile responsive design included.

---

## Next Steps

### After Viewing the Dashboard

1. **Explore the Portals**
   Visit other parts of the platform:
   - Marketplace: http://localhost:3100
   - Artist Portal: http://localhost:3200
   - Admin Portal: http://localhost:3300

2. **Review Reports**
   Ask for the generated Markdown report in `reports/simulation/latest.md`

3. **Discuss Features**
   Use dashboard insights to drive feature discussions

4. **Plan Enhancements**
   Identify additional metrics or visualizations needed

---

## Support

**Questions about:**
- **Using the dashboard** - This guide or your technical contact
- **Technical issues** - Your development team
- **Feature requests** - Product management
- **Data interpretation** - Analytics team

---

## Glossary

**Order Lifecycle** - Complete flow from purchase to delivery

**Conversion Rate** - Percentage of visitors who make a purchase

**Token** - Individual edition of an artwork (limited or open edition)

**Listing** - Artwork available for sale on marketplace

**Revenue Share** - Split of sales between artist and platform

**Fulfillment** - Process of producing and shipping orders

**Print Provider** - Partner facility that produces physical prints

**Master Asset** - Original certified artwork file

---

**Last Updated:** 2026-02-15
**Version:** 1.0
**Platform:** ARC Core v1.9.0
