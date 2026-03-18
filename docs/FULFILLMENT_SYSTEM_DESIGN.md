# Fulfillment System Architecture

## Overview

Phase 6 implements a **production-grade fulfillment system** designed to be run as a **department with KPIs**, not a dev project.

**Core Principle:** This is operational tooling for real people running a print fulfillment business.

---

## Architecture Principles

### 1. Department-First Design

**Built for:**
- Operations Manager: Queue monitoring, SLA tracking
- Production Staff: Job routing, QC checklists
- Customer Service: Exception handling, reprints
- Finance: Cost tracking, facility billing
- Executive: KPI dashboards, performance metrics

**Not built for:** Developers (though dev-friendly)

### 2. Real-World Operations

```
Order Flow:
1. Customer orders print
2. Routing engine selects facility
3. Job sent to facility queue
4. Facility produces print
5. QC inspection (pass/fail)
6. If fail: Exception → reprint
7. If pass: Ship via carrier
8. Track delivery
9. Confirm delivery
10. Handle exceptions (lost, damaged, etc.)
```

### 3. KPI-Driven

**Measured Metrics:**
- SLA compliance rate
- Production cycle time
- QC defect rate
- On-time delivery rate
- Reprint rate
- Cost per print
- Facility utilization
- Customer satisfaction

---

## Database Schema

### Facilities

```sql
CREATE TABLE IF NOT EXISTS print_facilities (
  facility_id TEXT PRIMARY KEY,
  facility_code TEXT NOT NULL UNIQUE,  -- e.g., 'NYC-01'
  facility_name TEXT NOT NULL,

  -- Location
  address_line1 TEXT NOT NULL,
  address_line2 TEXT,
  city TEXT NOT NULL,
  state TEXT NOT NULL,
  postal_code TEXT NOT NULL,
  country TEXT NOT NULL,
  latitude REAL,
  longitude REAL,
  timezone TEXT NOT NULL,

  -- Contact
  contact_name TEXT,
  contact_email TEXT,
  contact_phone TEXT,

  -- Capabilities
  capabilities TEXT NOT NULL,  -- JSON: paper types, max size, framing, etc.

  -- Capacity
  max_daily_capacity INTEGER NOT NULL DEFAULT 50,
  current_workload INTEGER NOT NULL DEFAULT 0,

  -- SLA Tiers
  sla_standard_hours INTEGER NOT NULL DEFAULT 72,  -- 3 days
  sla_express_hours INTEGER NOT NULL DEFAULT 48,   -- 2 days
  sla_rush_hours INTEGER NOT NULL DEFAULT 24,      -- 1 day

  -- Cost Structure
  base_cost_cents INTEGER NOT NULL,
  cost_per_sqin_cents INTEGER NOT NULL,
  framing_cost_cents INTEGER,

  -- Status
  status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'maintenance', 'inactive')),
  accepts_new_jobs INTEGER NOT NULL DEFAULT 1,

  -- Metadata
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX idx_facility_status ON print_facilities(status);
CREATE INDEX idx_facility_workload ON print_facilities(current_workload);
```

### Print Jobs

```sql
CREATE TABLE IF NOT EXISTS print_jobs (
  job_id TEXT PRIMARY KEY,
  job_number TEXT NOT NULL UNIQUE,  -- Human-readable: JOB-2024-001234

  -- References
  order_id TEXT NOT NULL,
  order_item_id TEXT NOT NULL,
  master_id TEXT NOT NULL,
  facility_id TEXT NOT NULL,

  -- Specifications
  paper_type TEXT NOT NULL,
  print_size TEXT NOT NULL,  -- e.g., '16x20'
  width_inches REAL NOT NULL,
  height_inches REAL NOT NULL,
  finish TEXT NOT NULL,  -- matte, glossy, canvas
  framing TEXT,  -- null, black-wood, white-wood, etc.

  -- Files
  source_file_id TEXT NOT NULL,
  source_file_path TEXT NOT NULL,
  print_ready_file_id TEXT,
  print_ready_file_path TEXT,

  -- SLA
  sla_tier TEXT NOT NULL CHECK(sla_tier IN ('standard', 'express', 'rush')),
  due_date TEXT NOT NULL,

  -- Status workflow
  status TEXT NOT NULL DEFAULT 'queued' CHECK(status IN (
    'queued',         -- Waiting for production
    'assigned',       -- Assigned to facility
    'in_production',  -- Being printed
    'qc_pending',     -- Awaiting QC inspection
    'qc_passed',      -- QC approved
    'qc_failed',      -- QC rejected
    'ready_to_ship',  -- QC passed, ready for shipping
    'shipped',        -- Shipped to customer
    'delivered',      -- Confirmed delivery
    'exception',      -- Problem occurred
    'cancelled'       -- Job cancelled
  )),

  -- QC
  qc_inspector_id TEXT,
  qc_inspected_at TEXT,
  qc_result TEXT,  -- pass, fail
  qc_notes TEXT,
  qc_checklist TEXT,  -- JSON: color, sharpness, defects, etc.

  -- Shipping
  carrier TEXT,
  tracking_number TEXT,
  shipping_label_url TEXT,
  shipped_at TEXT,
  estimated_delivery_date TEXT,
  delivered_at TEXT,

  -- Exceptions
  exception_type TEXT,  -- damage, lost, wrong_item, quality_issue
  exception_notes TEXT,
  exception_created_at TEXT,
  exception_resolved_at TEXT,

  -- Reprints
  is_reprint INTEGER NOT NULL DEFAULT 0,
  original_job_id TEXT,  -- If this is a reprint
  reprint_reason TEXT,
  reprint_authorized_by TEXT,

  -- Costs
  production_cost_cents INTEGER,
  shipping_cost_cents INTEGER,

  -- Timestamps
  queued_at TEXT NOT NULL DEFAULT (datetime('now')),
  assigned_at TEXT,
  started_at TEXT,
  completed_at TEXT,

  FOREIGN KEY (order_id) REFERENCES orders(order_id),
  FOREIGN KEY (order_item_id) REFERENCES order_items(order_item_id),
  FOREIGN KEY (master_id) REFERENCES master_assets(master_id),
  FOREIGN KEY (facility_id) REFERENCES print_facilities(facility_id),
  FOREIGN KEY (original_job_id) REFERENCES print_jobs(job_id)
);

CREATE INDEX idx_job_status ON print_jobs(status);
CREATE INDEX idx_job_facility ON print_jobs(facility_id);
CREATE INDEX idx_job_due_date ON print_jobs(due_date);
CREATE INDEX idx_job_order ON print_jobs(order_id);
CREATE INDEX idx_job_tracking ON print_jobs(tracking_number);
```

### QC Checklists

```sql
CREATE TABLE IF NOT EXISTS qc_checklists (
  checklist_id TEXT PRIMARY KEY,
  job_id TEXT NOT NULL,
  inspector_id TEXT NOT NULL,

  -- Inspection items (1=pass, 0=fail)
  color_accuracy INTEGER NOT NULL CHECK(color_accuracy IN (0, 1)),
  sharpness INTEGER NOT NULL CHECK(sharpness IN (0, 1)),
  no_banding INTEGER NOT NULL CHECK(no_banding IN (0, 1)),
  no_scratches INTEGER NOT NULL CHECK(no_scratches IN (0, 1)),
  no_dust INTEGER NOT NULL CHECK(no_dust IN (0, 1)),
  proper_margins INTEGER NOT NULL CHECK(proper_margins IN (0, 1)),
  correct_size INTEGER NOT NULL CHECK(correct_size IN (0, 1)),
  framing_quality INTEGER,  -- nullable if no framing

  -- Overall result
  overall_result TEXT NOT NULL CHECK(overall_result IN ('pass', 'fail')),

  -- Notes
  failure_details TEXT,  -- Required if fail
  inspector_notes TEXT,

  -- Photos
  inspection_photos TEXT,  -- JSON array of photo URLs

  -- Timestamp
  inspected_at TEXT NOT NULL DEFAULT (datetime('now')),

  FOREIGN KEY (job_id) REFERENCES print_jobs(job_id),
  FOREIGN KEY (inspector_id) REFERENCES persons(person_id)
);

CREATE INDEX idx_qc_job ON qc_checklists(job_id);
CREATE INDEX idx_qc_result ON qc_checklists(overall_result);
CREATE INDEX idx_qc_inspector ON qc_checklists(inspector_id);
```

### Exceptions & Incidents

```sql
CREATE TABLE IF NOT EXISTS fulfillment_exceptions (
  exception_id TEXT PRIMARY KEY,
  job_id TEXT NOT NULL,

  -- Type
  exception_type TEXT NOT NULL CHECK(exception_type IN (
    'qc_failed',
    'damaged_in_production',
    'damaged_in_shipping',
    'lost_in_shipping',
    'wrong_item',
    'customer_complaint',
    'facility_issue',
    'supplier_issue'
  )),

  -- Severity
  severity TEXT NOT NULL CHECK(severity IN ('low', 'medium', 'high', 'critical')),

  -- Description
  title TEXT NOT NULL,
  description TEXT NOT NULL,

  -- Resolution
  resolution_action TEXT,  -- reprint, refund, replacement, etc.
  resolution_notes TEXT,
  resolved_by TEXT,
  resolved_at TEXT,

  -- Metadata
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),

  FOREIGN KEY (job_id) REFERENCES print_jobs(job_id),
  FOREIGN KEY (created_by) REFERENCES persons(person_id),
  FOREIGN KEY (resolved_by) REFERENCES persons(person_id)
);

CREATE INDEX idx_exception_job ON fulfillment_exceptions(job_id);
CREATE INDEX idx_exception_type ON fulfillment_exceptions(exception_type);
CREATE INDEX idx_exception_resolved ON fulfillment_exceptions(resolved_at);
```

---

## Routing Engine

### Facility Selection Algorithm

```typescript
interface RoutingDecision {
  facility_id: string;
  score: number;
  reason: string;
  estimated_cost_cents: number;
  estimated_delivery_date: string;
}

class RoutingEngine {
  /**
   * Select optimal facility for a print job
   */
  async selectFacility(
    orderItem: any,
    specifications: PrintSpecifications,
    sla_tier: 'standard' | 'express' | 'rush'
  ): Promise<RoutingDecision> {

    // Get all active facilities
    const facilities: any[] = db.prepare(`
      SELECT * FROM print_facilities
      WHERE status = 'active'
        AND accepts_new_jobs = 1
    `).all();

    // Score each facility
    const candidates = facilities
      .map(facility => this.scoreFacility(facility, orderItem, specifications, sla_tier))
      .filter(candidate => candidate.score > 0)
      .sort((a, b) => b.score - a.score);

    if (candidates.length === 0) {
      throw new Error('No facilities available for this job');
    }

    return candidates[0];
  }

  private scoreFacility(
    facility: any,
    orderItem: any,
    specs: PrintSpecifications,
    sla_tier: string
  ): RoutingDecision {
    let score = 100;
    const reasons: string[] = [];

    // Check capabilities
    const capabilities = JSON.parse(facility.capabilities);

    if (!capabilities.paper_types.includes(specs.paper_type)) {
      return { facility_id: facility.facility_id, score: 0, reason: 'Paper type not supported', estimated_cost_cents: 0, estimated_delivery_date: '' };
    }

    if (specs.width_inches > capabilities.max_width || specs.height_inches > capabilities.max_height) {
      return { facility_id: facility.facility_id, score: 0, reason: 'Size too large', estimated_cost_cents: 0, estimated_delivery_date: '' };
    }

    if (specs.framing && !capabilities.framing_available) {
      return { facility_id: facility.facility_id, score: 0, reason: 'Framing not available', estimated_cost_cents: 0, estimated_delivery_date: '' };
    }

    // Check capacity
    const utilization = facility.current_workload / facility.max_daily_capacity;

    if (utilization >= 1.0) {
      score -= 50;
      reasons.push('At capacity');
    } else if (utilization >= 0.8) {
      score -= 30;
      reasons.push('High utilization');
    } else if (utilization <= 0.3) {
      score += 10;
      reasons.push('Low utilization');
    }

    // Check SLA compliance history
    const slaCompliance = this.getFacilitySLACompliance(facility.facility_id);

    if (slaCompliance < 0.90) {
      score -= 20;
      reasons.push('Poor SLA history');
    } else if (slaCompliance > 0.98) {
      score += 15;
      reasons.push('Excellent SLA history');
    }

    // Check proximity to customer (if available)
    if (orderItem.shipping_address) {
      const distance = this.calculateDistance(
        facility.latitude,
        facility.longitude,
        orderItem.shipping_latitude,
        orderItem.shipping_longitude
      );

      if (distance < 100) {
        score += 20;
        reasons.push('Close to customer');
      } else if (distance > 1000) {
        score -= 10;
        reasons.push('Far from customer');
      }
    }

    // Calculate cost
    const cost = this.calculateCost(facility, specs);

    // Prefer lower cost (within reason)
    const avgCost = 5000; // $50 average
    const costRatio = cost / avgCost;

    if (costRatio < 0.8) {
      score += 10;
      reasons.push('Below average cost');
    } else if (costRatio > 1.2) {
      score -= 10;
      reasons.push('Above average cost');
    }

    // Calculate estimated delivery
    const slaHours = sla_tier === 'rush' ? facility.sla_rush_hours :
                    sla_tier === 'express' ? facility.sla_express_hours :
                    facility.sla_standard_hours;

    const estimatedDelivery = new Date();
    estimatedDelivery.setHours(estimatedDelivery.getHours() + slaHours);

    return {
      facility_id: facility.facility_id,
      score,
      reason: reasons.join(', ') || 'Good fit',
      estimated_cost_cents: cost,
      estimated_delivery_date: estimatedDelivery.toISOString()
    };
  }

  private calculateCost(facility: any, specs: PrintSpecifications): number {
    const sqin = specs.width_inches * specs.height_inches;

    let cost = facility.base_cost_cents;
    cost += sqin * facility.cost_per_sqin_cents;

    if (specs.framing) {
      cost += facility.framing_cost_cents || 0;
    }

    return Math.round(cost);
  }

  private getFacilitySLACompliance(facilityId: string): number {
    const stats: any = db.prepare(`
      SELECT
        COUNT(*) as total,
        SUM(CASE WHEN completed_at <= due_date THEN 1 ELSE 0 END) as on_time
      FROM print_jobs
      WHERE facility_id = ?
        AND status = 'delivered'
        AND completed_at > datetime('now', '-30 days')
    `).get(facilityId);

    if (stats.total === 0) return 1.0;
    return stats.on_time / stats.total;
  }

  private calculateDistance(lat1: number, lon1: number, lat2: number, lon2: number): number {
    // Haversine formula
    const R = 3959; // Earth radius in miles
    const dLat = (lat2 - lat1) * Math.PI / 180;
    const dLon = (lon2 - lon1) * Math.PI / 180;

    const a = Math.sin(dLat/2) * Math.sin(dLat/2) +
              Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
              Math.sin(dLon/2) * Math.sin(dLon/2);

    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
    return R * c;
  }
}
```

---

## Carrier Integration

### Shipping Label Creation

```typescript
class CarrierService {
  /**
   * Create shipping label for a print job
   */
  async createShippingLabel(jobId: string): Promise<{ label_url: string; tracking_number: string }> {
    const job: any = db.prepare(`
      SELECT j.*, o.shipping_address_line1, o.shipping_address_line2,
             o.shipping_city, o.shipping_state, o.shipping_postal_code,
             o.shipping_country, o.recipient_name
      FROM print_jobs j
      INNER JOIN orders o ON j.order_id = o.order_id
      WHERE j.job_id = ?
    `).get(jobId);

    const facility: any = db.prepare(`
      SELECT * FROM print_facilities WHERE facility_id = ?
    `).get(job.facility_id);

    // Determine carrier based on specs
    const carrier = this.selectCarrier(job);

    // Create shipment via API
    let shipment;

    switch (carrier) {
      case 'usps':
        shipment = await this.createUSPSShipment(job, facility);
        break;
      case 'ups':
        shipment = await this.createUPSShipment(job, facility);
        break;
      case 'fedex':
        shipment = await this.createFedExShipment(job, facility);
        break;
      default:
        throw new Error(`Unsupported carrier: ${carrier}`);
    }

    // Update job
    db.prepare(`
      UPDATE print_jobs
      SET carrier = ?,
          tracking_number = ?,
          shipping_label_url = ?,
          status = 'ready_to_ship'
      WHERE job_id = ?
    `).run(carrier, shipment.tracking_number, shipment.label_url, jobId);

    return {
      label_url: shipment.label_url,
      tracking_number: shipment.tracking_number
    };
  }

  /**
   * Track shipment status
   */
  async trackShipment(trackingNumber: string, carrier: string): Promise<TrackingInfo> {
    switch (carrier) {
      case 'usps':
        return this.trackUSPS(trackingNumber);
      case 'ups':
        return this.trackUPS(trackingNumber);
      case 'fedex':
        return this.trackFedEx(trackingNumber);
      default:
        throw new Error(`Unsupported carrier: ${carrier}`);
    }
  }

  /**
   * Handle tracking webhook
   */
  async handleTrackingWebhook(payload: any): Promise<void> {
    const trackingNumber = payload.tracking_number;
    const status = payload.status;

    // Find job by tracking number
    const job: any = db.prepare(`
      SELECT * FROM print_jobs WHERE tracking_number = ?
    `).get(trackingNumber);

    if (!job) {
      logger.warn({ tracking_number: trackingNumber }, 'Job not found for tracking update');
      return;
    }

    // Update job status
    switch (status) {
      case 'in_transit':
        db.prepare(`UPDATE print_jobs SET status = 'shipped' WHERE job_id = ?`).run(job.job_id);
        break;

      case 'delivered':
        db.prepare(`
          UPDATE print_jobs
          SET status = 'delivered',
              delivered_at = datetime('now')
          WHERE job_id = ?
        `).run(job.job_id);

        // Update order status if all items delivered
        this.checkOrderCompletion(job.order_id);
        break;

      case 'exception':
      case 'returned':
      case 'failed_delivery':
        // Create exception
        this.createException(job.job_id, 'lost_in_shipping', payload.exception_details);
        break;
    }

    logger.info({
      job_id: job.job_id,
      tracking_number: trackingNumber,
      status
    }, 'Tracking status updated');
  }
}
```

---

## Department Dashboards

### Operations Dashboard

```typescript
interface OperationsMetrics {
  // Current state
  jobs_queued: number;
  jobs_in_production: number;
  jobs_qc_pending: number;
  jobs_ready_to_ship: number;
  jobs_shipped_today: number;

  // SLA compliance
  sla_at_risk_count: number;  // Jobs approaching due date
  sla_breach_count: number;   // Jobs past due date
  sla_compliance_rate: number;  // % on-time last 30 days

  // Quality
  qc_pass_rate: number;
  qc_fail_rate: number;
  reprint_rate: number;

  // Exceptions
  active_exceptions: number;
  unresolved_exceptions: number;

  // Facility utilization
  facilities: Array<{
    facility_id: string;
    facility_name: string;
    utilization: number;
    jobs_in_queue: number;
    avg_turnaround_hours: number;
  }>;
}

class DashboardService {
  getOperationsMetrics(): OperationsMetrics {
    // Current state
    const jobCounts: any = db.prepare(`
      SELECT
        SUM(CASE WHEN status = 'queued' THEN 1 ELSE 0 END) as queued,
        SUM(CASE WHEN status IN ('assigned', 'in_production') THEN 1 ELSE 0 END) as in_production,
        SUM(CASE WHEN status = 'qc_pending' THEN 1 ELSE 0 END) as qc_pending,
        SUM(CASE WHEN status = 'ready_to_ship' THEN 1 ELSE 0 END) as ready_to_ship,
        SUM(CASE WHEN status = 'shipped' AND DATE(shipped_at) = DATE('now') THEN 1 ELSE 0 END) as shipped_today
      FROM print_jobs
      WHERE status NOT IN ('delivered', 'cancelled')
    `).get();

    // SLA metrics
    const slaMetrics: any = db.prepare(`
      SELECT
        SUM(CASE WHEN due_date < datetime('now', '+4 hours') AND status NOT IN ('delivered', 'cancelled') THEN 1 ELSE 0 END) as at_risk,
        SUM(CASE WHEN due_date < datetime('now') AND status NOT IN ('delivered', 'cancelled') THEN 1 ELSE 0 END) as breach
      FROM print_jobs
    `).get();

    const slaCompliance: any = db.prepare(`
      SELECT
        CAST(SUM(CASE WHEN completed_at <= due_date THEN 1 ELSE 0 END) AS REAL) / COUNT(*) as rate
      FROM print_jobs
      WHERE status = 'delivered'
        AND completed_at > datetime('now', '-30 days')
    `).get();

    // Quality metrics
    const qcMetrics: any = db.prepare(`
      SELECT
        CAST(SUM(CASE WHEN qc_result = 'pass' THEN 1 ELSE 0 END) AS REAL) / COUNT(*) as pass_rate,
        CAST(SUM(CASE WHEN is_reprint = 1 THEN 1 ELSE 0 END) AS REAL) / COUNT(*) as reprint_rate
      FROM print_jobs
      WHERE qc_result IS NOT NULL
        AND queued_at > datetime('now', '-30 days')
    `).get();

    // Exception counts
    const exceptionCounts: any = db.prepare(`
      SELECT
        COUNT(*) as active,
        SUM(CASE WHEN resolved_at IS NULL THEN 1 ELSE 0 END) as unresolved
      FROM fulfillment_exceptions
      WHERE created_at > datetime('now', '-7 days')
    `).get();

    // Facility utilization
    const facilities: any[] = db.prepare(`
      SELECT
        f.facility_id,
        f.facility_name,
        CAST(f.current_workload AS REAL) / f.max_daily_capacity as utilization,
        (SELECT COUNT(*) FROM print_jobs WHERE facility_id = f.facility_id AND status IN ('queued', 'assigned')) as jobs_in_queue,
        (SELECT AVG((julianday(completed_at) - julianday(assigned_at)) * 24) FROM print_jobs WHERE facility_id = f.facility_id AND completed_at > datetime('now', '-7 days')) as avg_turnaround_hours
      FROM print_facilities f
      WHERE f.status = 'active'
    `).all();

    return {
      jobs_queued: jobCounts.queued,
      jobs_in_production: jobCounts.in_production,
      jobs_qc_pending: jobCounts.qc_pending,
      jobs_ready_to_ship: jobCounts.ready_to_ship,
      jobs_shipped_today: jobCounts.shipped_today,
      sla_at_risk_count: slaMetrics.at_risk,
      sla_breach_count: slaMetrics.breach,
      sla_compliance_rate: slaCompliance.rate || 0,
      qc_pass_rate: qcMetrics.pass_rate || 0,
      qc_fail_rate: 1 - (qcMetrics.pass_rate || 0),
      reprint_rate: qcMetrics.reprint_rate || 0,
      active_exceptions: exceptionCounts.active,
      unresolved_exceptions: exceptionCounts.unresolved,
      facilities
    };
  }
}
```

---

## Acceptance Criteria

### ✅ "You can run this as a department with KPIs, not as a dev project"

**Operations Manager Dashboard:**
- Real-time queue visibility
- SLA compliance tracking
- Exception alerts
- Facility performance comparison
- Cost per print tracking

**Production Staff Interface:**
- Job queue by facility
- QC checklists with pass/fail
- Reprint authorization
- Exception reporting

**KPIs Measured:**
- SLA compliance rate (target: >98%)
- QC pass rate (target: >95%)
- Reprint rate (target: <3%)
- Average turnaround time
- Cost per print
- Facility utilization

**Department Tools:**
- Queue dashboards
- Exception handling workflows
- QC scorecards
- Reprint authorization system
- Incident logs
- Performance reports

---

## Next: Implementation

See Phase 6 services and routes for full implementation.
