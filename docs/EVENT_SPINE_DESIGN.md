# Event Spine Design - ARC Core

## Overview

The Event Spine is an append-only event log that captures all significant domain events in the ARC system. It serves as the source of truth for analytics, machine learning training sets, and audit trails.

## Architecture

```
┌─────────────────────────────────────────────────────────────┐
│                    OLTP (Postgres)                          │
│  ┌──────────┐  ┌──────────┐  ┌──────────┐  ┌──────────┐   │
│  │ Orders   │  │ Assets   │  │ Tokens   │  │ Lab      │   │
│  └──────────┘  └──────────┘  └──────────┘  └──────────┘   │
│         │              │              │              │      │
│         └──────────────┴──────────────┴──────────────┘      │
│                           │                                 │
│                    ┌──────▼──────┐                          │
│                    │ domain_event │ (Event Spine)           │
│                    │ (append-only)│                         │
│                    └──────┬──────┘                          │
└───────────────────────────┼─────────────────────────────────┘
                            │
                            │ CDC (Change Data Capture)
                            │
                    ┌───────▼────────┐
                    │  CDC Worker    │
                    │  (Debezium or  │
                    │   custom)      │
                    └───────┬────────┘
                            │
                            │ Export to Parquet/Iceberg
                            │
                ┌───────────▼────────────┐
                │    Data Lake           │
                │  (Lakehouse Format)    │
                │                        │
                │  ┌──────────────────┐  │
                │  │ Events (Iceberg) │  │
                │  └──────────────────┘  │
                │  ┌──────────────────┐  │
                │  │ Snapshots        │  │
                │  │ (daily/hourly)   │  │
                │  └──────────────────┘  │
                └───────────┬────────────┘
                            │
                    ┌───────▼────────┐
                    │  BI / ML       │
                    │  - Analytics   │
                    │  - Training    │
                    │  - Reporting   │
                    └────────────────┘
```

## Domain Events

### Event Categories

1. **Order Events** (`order.*`)
   - `order.created`
   - `order.paid`
   - `order.fulfilled`
   - `order.cancelled`
   - `order.refunded`

2. **Asset Events** (`asset.*`)
   - `asset.created`
   - `asset.certified`
   - `asset.metadata_generated`
   - `asset.archived`
   - `asset.locked`

3. **Token Events** (`token.*`)
   - `token.minted`
   - `token.listed`
   - `token.sold`
   - `token.transferred`
   - `token.burned`

4. **Lab Events** (`lab.*`)
   - `lab.job_claimed`
   - `lab.printing_started`
   - `lab.print_completed`
   - `lab.qc_passed`
   - `lab.qc_failed`
   - `lab.packed`
   - `lab.shipped`
   - `lab.delivered`

5. **Financial Events** (`financial.*`)
   - `financial.payment_received`
   - `financial.fee_collected`
   - `financial.royalty_accrued`
   - `financial.payout_created`
   - `financial.payout_completed`

6. **Media Events** (`media.*`)
   - `media.uploaded`
   - `media.attached`
   - `media.derivative_created`

## Event Schema

### domain_event Table

```sql
CREATE TABLE domain_event (
  -- Identity
  event_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_type VARCHAR(100) NOT NULL,  -- e.g., 'order.created'
  event_version VARCHAR(10) NOT NULL DEFAULT '1.0',

  -- Timing
  occurred_at TIMESTAMP NOT NULL DEFAULT NOW(),
  ingested_at TIMESTAMP NOT NULL DEFAULT NOW(),

  -- Source
  aggregate_type VARCHAR(50) NOT NULL,  -- e.g., 'order', 'asset'
  aggregate_id UUID NOT NULL,

  -- Actor
  actor_id UUID,  -- Person who triggered event
  actor_type VARCHAR(50),  -- 'person', 'system', 'integration'

  -- Payload (JSONB for flexibility)
  event_data JSONB NOT NULL,

  -- Metadata
  correlation_id UUID,  -- For tracing across services
  causation_id UUID,    -- Previous event that caused this
  metadata JSONB,       -- Context: IP, user agent, etc.

  -- Partitioning (for performance)
  partition_key VARCHAR(20) NOT NULL,  -- YYYY-MM-DD

  -- Indexes
  CONSTRAINT event_occurred_at_check CHECK (occurred_at <= ingested_at)
);

-- Indexes for query performance
CREATE INDEX idx_domain_event_type ON domain_event(event_type);
CREATE INDEX idx_domain_event_aggregate ON domain_event(aggregate_type, aggregate_id);
CREATE INDEX idx_domain_event_occurred_at ON domain_event(occurred_at);
CREATE INDEX idx_domain_event_partition ON domain_event(partition_key);
CREATE INDEX idx_domain_event_correlation ON domain_event(correlation_id) WHERE correlation_id IS NOT NULL;

-- GIN index for JSONB queries
CREATE INDEX idx_domain_event_data ON domain_event USING GIN(event_data);
```

### Event Payload Examples

#### order.created
```json
{
  "order_id": "uuid",
  "order_number": "ORD-2026-001",
  "buyer_id": "uuid",
  "total_usd": 150.00,
  "items": [
    {
      "token_id": "uuid",
      "listing_id": "uuid",
      "price_usd": 150.00
    }
  ],
  "shipping_address": {...}
}
```

#### asset.archived
```json
{
  "master_id": "uuid",
  "content_fingerprint": "sha256:abc...",
  "certified_at": "2026-01-01T00:00:00Z",
  "media_count": 3,
  "metadata_complete": true
}
```

#### lab.qc_failed
```json
{
  "queue_id": "uuid",
  "token_id": "uuid",
  "defect_type": "color_mismatch",
  "severity": "major",
  "inspector_id": "uuid",
  "notes": "Color calibration required",
  "retry_count": 1
}
```

## Event Sourcing Patterns

### 1. Write Events
```typescript
async function emitEvent(
  eventType: string,
  aggregateType: string,
  aggregateId: string,
  eventData: object,
  actorId?: string,
  correlationId?: string
) {
  const event = {
    event_id: uuidv4(),
    event_type: eventType,
    event_version: '1.0',
    occurred_at: new Date().toISOString(),
    aggregate_type: aggregateType,
    aggregate_id: aggregateId,
    actor_id: actorId,
    actor_type: actorId ? 'person' : 'system',
    event_data: eventData,
    correlation_id: correlationId,
    partition_key: new Date().toISOString().split('T')[0]
  };

  await db.query(
    `INSERT INTO domain_event (
      event_id, event_type, event_version, occurred_at,
      aggregate_type, aggregate_id, actor_id, actor_type,
      event_data, correlation_id, partition_key
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
    [
      event.event_id, event.event_type, event.event_version,
      event.occurred_at, event.aggregate_type, event.aggregate_id,
      event.actor_id, event.actor_type, event.event_data,
      event.correlation_id, event.partition_key
    ]
  );
}
```

### 2. Read Events (Event Stream)
```typescript
// Get all events for an aggregate
async function getEventStream(aggregateType: string, aggregateId: string) {
  return db.query(
    `SELECT * FROM domain_event
     WHERE aggregate_type = $1 AND aggregate_id = $2
     ORDER BY occurred_at ASC`,
    [aggregateType, aggregateId]
  );
}

// Get events by type in time range
async function getEventsByType(
  eventType: string,
  startDate: Date,
  endDate: Date
) {
  return db.query(
    `SELECT * FROM domain_event
     WHERE event_type = $1
       AND occurred_at >= $2
       AND occurred_at < $3
     ORDER BY occurred_at ASC`,
    [eventType, startDate, endDate]
  );
}
```

### 3. Event Replay (Rebuild State)
```typescript
// Rebuild order state from events
async function rebuildOrderState(orderId: string) {
  const events = await getEventStream('order', orderId);

  let state = { status: 'draft' };

  for (const event of events) {
    switch (event.event_type) {
      case 'order.created':
        state = { ...event.event_data, status: 'pending' };
        break;
      case 'order.paid':
        state.status = 'paid';
        state.paid_at = event.occurred_at;
        break;
      case 'order.fulfilled':
        state.status = 'fulfilled';
        state.fulfilled_at = event.occurred_at;
        break;
    }
  }

  return state;
}
```

## CDC (Change Data Capture)

### Strategy 1: Polling (Simple, SQLite Compatible)

```typescript
// Poll for new events periodically
setInterval(async () => {
  const lastProcessedId = await getLastProcessedEventId();

  const newEvents = await db.query(
    `SELECT * FROM domain_event
     WHERE event_id > $1
     ORDER BY occurred_at ASC
     LIMIT 1000`,
    [lastProcessedId]
  );

  for (const event of newEvents) {
    await exportToLake(event);
    await updateLastProcessedEventId(event.event_id);
  }
}, 60000); // Every minute
```

### Strategy 2: Debezium (Postgres Only)

```yaml
# Debezium connector config
name: arc-cdc
connector.class: io.debezium.connector.postgresql.PostgresConnector
database.hostname: localhost
database.port: 5432
database.user: arc_cdc
database.password: ${CDC_PASSWORD}
database.dbname: arc_production
database.server.name: arc
table.include.list: public.domain_event
publication.autocreate.mode: filtered
plugin.name: pgoutput
```

### Strategy 3: Write-Ahead Log (WAL) Streaming

```typescript
// pg-logical-replication
import { LogicalReplicationService } from 'pg-logical-replication';

const service = new LogicalReplicationService({
  host: 'localhost',
  port: 5432,
  database: 'arc_production',
  user: 'replication_user',
  password: process.env.REPLICATION_PASSWORD
});

service.on('data', (lsn, log) => {
  if (log.tag === 'insert' && log.relation.name === 'domain_event') {
    exportToLake(log.new);
  }
});
```

## Lakehouse Export

### Parquet Format

```typescript
import parquet from 'parquetjs';

async function exportToParquet(events: DomainEvent[]) {
  const schema = new parquet.ParquetSchema({
    event_id: { type: 'UTF8' },
    event_type: { type: 'UTF8' },
    occurred_at: { type: 'TIMESTAMP_MILLIS' },
    aggregate_type: { type: 'UTF8' },
    aggregate_id: { type: 'UTF8' },
    event_data: { type: 'UTF8' }  // JSON string
  });

  const writer = await parquet.ParquetWriter.openFile(schema,
    `./lake/events/${partitionKey}/events.parquet`
  );

  for (const event of events) {
    await writer.appendRow({
      event_id: event.event_id,
      event_type: event.event_type,
      occurred_at: new Date(event.occurred_at),
      aggregate_type: event.aggregate_type,
      aggregate_id: event.aggregate_id,
      event_data: JSON.stringify(event.event_data)
    });
  }

  await writer.close();
}
```

### Apache Iceberg (Recommended)

```sql
-- Create Iceberg table
CREATE TABLE iceberg_catalog.arc.domain_event (
  event_id STRING,
  event_type STRING,
  event_version STRING,
  occurred_at TIMESTAMP,
  aggregate_type STRING,
  aggregate_id STRING,
  actor_id STRING,
  event_data STRING,
  partition_date DATE
)
USING iceberg
PARTITIONED BY (days(occurred_at))
TBLPROPERTIES (
  'format-version' = '2',
  'write.metadata.compression-codec' = 'gzip'
);
```

## Analytics Queries

### Conversion Funnel
```sql
WITH funnel AS (
  SELECT
    DATE_TRUNC('day', occurred_at) as date,
    COUNT(CASE WHEN event_type = 'asset.created' THEN 1 END) as assets_created,
    COUNT(CASE WHEN event_type = 'asset.certified' THEN 1 END) as assets_certified,
    COUNT(CASE WHEN event_type = 'token.listed' THEN 1 END) as tokens_listed,
    COUNT(CASE WHEN event_type = 'token.sold' THEN 1 END) as tokens_sold
  FROM domain_event
  WHERE occurred_at >= NOW() - INTERVAL '30 days'
  GROUP BY date
)
SELECT
  date,
  assets_created,
  assets_certified,
  ROUND(100.0 * assets_certified / NULLIF(assets_created, 0), 2) as cert_rate,
  tokens_listed,
  tokens_sold,
  ROUND(100.0 * tokens_sold / NULLIF(tokens_listed, 0), 2) as sell_through_rate
FROM funnel
ORDER BY date;
```

### Print SLA Compliance
```sql
WITH print_jobs AS (
  SELECT
    (event_data->>'queue_id')::UUID as queue_id,
    MIN(CASE WHEN event_type = 'lab.job_claimed' THEN occurred_at END) as claimed_at,
    MIN(CASE WHEN event_type = 'lab.shipped' THEN occurred_at END) as shipped_at
  FROM domain_event
  WHERE event_type IN ('lab.job_claimed', 'lab.shipped')
    AND occurred_at >= NOW() - INTERVAL '30 days'
  GROUP BY queue_id
)
SELECT
  COUNT(*) as total_jobs,
  COUNT(CASE WHEN shipped_at IS NOT NULL THEN 1 END) as shipped_jobs,
  AVG(EXTRACT(EPOCH FROM (shipped_at - claimed_at)) / 3600) as avg_hours,
  COUNT(CASE WHEN shipped_at - claimed_at < INTERVAL '48 hours' THEN 1 END) as within_sla,
  ROUND(100.0 * COUNT(CASE WHEN shipped_at - claimed_at < INTERVAL '48 hours' THEN 1 END) /
        NULLIF(COUNT(CASE WHEN shipped_at IS NOT NULL THEN 1 END), 0), 2) as sla_compliance
FROM print_jobs;
```

### Top Artists by Revenue
```sql
SELECT
  event_data->>'seller_person_id' as artist_id,
  COUNT(*) as sales_count,
  SUM((event_data->>'price_usd')::NUMERIC) as total_revenue
FROM domain_event
WHERE event_type = 'token.sold'
  AND occurred_at >= NOW() - INTERVAL '90 days'
GROUP BY artist_id
ORDER BY total_revenue DESC
LIMIT 20;
```

### Defect Rates
```sql
WITH qc_results AS (
  SELECT
    DATE_TRUNC('week', occurred_at) as week,
    COUNT(CASE WHEN event_type = 'lab.qc_passed' THEN 1 END) as passed,
    COUNT(CASE WHEN event_type = 'lab.qc_failed' THEN 1 END) as failed
  FROM domain_event
  WHERE event_type IN ('lab.qc_passed', 'lab.qc_failed')
    AND occurred_at >= NOW() - INTERVAL '90 days'
  GROUP BY week
)
SELECT
  week,
  passed,
  failed,
  passed + failed as total,
  ROUND(100.0 * failed / NULLIF(passed + failed, 0), 2) as defect_rate
FROM qc_results
ORDER BY week;
```

## Training Dataset Examples

### Print Quality Prediction
```sql
-- Features for ML model
SELECT
  queue_id,
  token_id,
  master_id,
  printer_id,
  material_type,
  ambient_temp,
  ambient_humidity,
  print_duration_minutes,
  qc_result  -- label
FROM ml_training.print_quality
WHERE created_at >= '2026-01-01';
```

### Price Optimization
```sql
-- Features for pricing model
SELECT
  artist_id,
  medium,
  edition_size,
  artist_followers,
  avg_sale_price_last_30d,
  time_to_sell_days,
  final_price_usd  -- label
FROM ml_training.pricing
WHERE listed_at >= '2026-01-01';
```

## Postgres Migration Path

### Phase 1: Dual Write (SQLite + Postgres)
- Write to both databases
- Read from SQLite (primary)
- Validate Postgres data

### Phase 2: Dual Read
- Write to both databases
- Read from Postgres for new features
- SQLite for backward compat

### Phase 3: Full Migration
- Postgres becomes primary
- SQLite deprecated for production
- Keep SQLite for development

## Benefits

1. **Audit Trail**: Complete history of all domain events
2. **Analytics**: Queryable business intelligence
3. **ML Training**: Reproducible, versioned datasets
4. **Debugging**: Trace causality across system
5. **Compliance**: Immutable event log for audits
6. **Scalability**: Separate OLTP from OLAP workloads

## Next Steps

1. Implement `domain_event` table
2. Add event emission to existing routes
3. Build CDC worker
4. Create lakehouse export scripts
5. Implement analytics endpoints
6. Build BI dashboard

---

**Version**: 1.0
**Last Updated**: 2026-02-05
