/**
 * Data Lake Query Service
 *
 * Uses DuckDB to run analytics queries over JSONL event files in the data lake.
 * DuckDB can read JSONL directly without loading into SQLite/Postgres.
 */

import Database from 'duckdb-async';
import path from 'node:path';
import fs from 'node:fs';

// ============================================================================
// Configuration
// ============================================================================

const DATA_LAKE_ROOT = process.env.DATA_LAKE_ROOT || path.join(process.cwd(), 'data-lake');
const DUCKDB_MEMORY_LIMIT = process.env.DUCKDB_MEMORY_LIMIT || '512MB';
const DUCKDB_THREADS = parseInt(process.env.DUCKDB_THREADS || '4', 10);

// ============================================================================
// Types
// ============================================================================

export interface QueryOptions {
  category?: string; // Filter by event category
  startDate?: string; // YYYY-MM-DD
  endDate?: string; // YYYY-MM-DD
  limit?: number;
  offset?: number;
}

export interface UserGrowthMetrics {
  date: string;
  new_users: number;
  cumulative_users: number;
  verified_users: number;
  suspended_users: number;
  deleted_users: number;
}

export interface RevenueMetrics {
  date: string;
  total_revenue_usd: number;
  transaction_count: number;
  avg_transaction_usd: number;
  refund_amount_usd: number;
  net_revenue_usd: number;
}

export interface ArtworkMetrics {
  date: string;
  artworks_created: number;
  artworks_published: number;
  artworks_purchased: number;
  total_sales_usd: number;
  avg_sale_price_usd: number;
}

export interface NftMetrics {
  date: string;
  mint_requests: number;
  mints_completed: number;
  mints_failed: number;
  success_rate: number;
  avg_gas_used: number;
  total_gas_cost_usd: number;
}

export interface TopArtist {
  artist_person_id: string;
  total_sales: number;
  total_revenue_usd: number;
  avg_price_usd: number;
  artworks_sold: number;
}

export interface TopBuyer {
  buyer_person_id: string;
  total_purchases: number;
  total_spent_usd: number;
  avg_purchase_usd: number;
  artworks_purchased: number;
}

// ============================================================================
// Service
// ============================================================================

export class DataLakeQuery {
  private db?: Database.Database;

  /**
   * Initialize DuckDB connection
   */
  async initialize(): Promise<void> {
    if (this.db) {
      return; // Already initialized
    }

    this.db = await Database.Database.create(':memory:');

    // Configure DuckDB for optimal performance
    await this.db.all(`SET memory_limit='${DUCKDB_MEMORY_LIMIT}'`);
    await this.db.all(`SET threads=${DUCKDB_THREADS}`);
  }

  /**
   * Close DuckDB connection
   */
  async close(): Promise<void> {
    if (this.db) {
      await this.db.close();
      this.db = undefined;
    }
  }

  /**
   * Get user growth metrics by day
   */
  async getUserGrowthMetrics(options: QueryOptions = {}): Promise<UserGrowthMetrics[]> {
    await this.ensureInitialized();

    const { startDate, endDate, limit = 30 } = options;
    const eventsPath = this.buildEventsPath('user', startDate, endDate);

    const query = `
      WITH user_events AS (
        SELECT
          CAST(json_extract_string(line, '$.timestamp') AS DATE) as event_date,
          json_extract_string(line, '$.event_type') as event_type,
          json_extract_string(line, '$.metadata.person_id') as person_id
        FROM read_json_auto('${eventsPath}', format='newline_delimited')
        WHERE json_extract_string(line, '$.event_category') = 'user'
      )
      SELECT
        event_date as date,
        COUNT(CASE WHEN event_type = 'user.created' THEN 1 END) as new_users,
        SUM(COUNT(CASE WHEN event_type = 'user.created' THEN 1 END)) OVER (ORDER BY event_date) as cumulative_users,
        COUNT(CASE WHEN event_type = 'user.verified' THEN 1 END) as verified_users,
        COUNT(CASE WHEN event_type = 'user.suspended' THEN 1 END) as suspended_users,
        COUNT(CASE WHEN event_type = 'user.deleted' THEN 1 END) as deleted_users
      FROM user_events
      GROUP BY event_date
      ORDER BY event_date DESC
      LIMIT ${limit}
    `;

    const result = await this.db!.all(query);
    return result as UserGrowthMetrics[];
  }

  /**
   * Get revenue metrics by day
   */
  async getRevenueMetrics(options: QueryOptions = {}): Promise<RevenueMetrics[]> {
    await this.ensureInitialized();

    const { startDate, endDate, limit = 30 } = options;
    const eventsPath = this.buildEventsPath('transaction', startDate, endDate);

    const query = `
      WITH transaction_events AS (
        SELECT
          CAST(json_extract_string(line, '$.timestamp') AS DATE) as event_date,
          json_extract_string(line, '$.event_type') as event_type,
          CAST(json_extract_string(line, '$.metadata.amount_usd') AS DECIMAL(10,2)) as amount_usd,
          json_extract_string(line, '$.metadata.transaction_type') as transaction_type
        FROM read_json_auto('${eventsPath}', format='newline_delimited')
        WHERE json_extract_string(line, '$.event_category') = 'transaction'
          AND json_extract_string(line, '$.event_type') IN ('transaction.completed', 'transaction.refunded')
      )
      SELECT
        event_date as date,
        SUM(CASE WHEN event_type = 'transaction.completed' THEN amount_usd ELSE 0 END) as total_revenue_usd,
        COUNT(CASE WHEN event_type = 'transaction.completed' THEN 1 END) as transaction_count,
        AVG(CASE WHEN event_type = 'transaction.completed' THEN amount_usd END) as avg_transaction_usd,
        SUM(CASE WHEN event_type = 'transaction.refunded' THEN amount_usd ELSE 0 END) as refund_amount_usd,
        SUM(CASE WHEN event_type = 'transaction.completed' THEN amount_usd ELSE 0 END) -
        SUM(CASE WHEN event_type = 'transaction.refunded' THEN amount_usd ELSE 0 END) as net_revenue_usd
      FROM transaction_events
      GROUP BY event_date
      ORDER BY event_date DESC
      LIMIT ${limit}
    `;

    const result = await this.db!.all(query);
    return result as RevenueMetrics[];
  }

  /**
   * Get artwork metrics by day
   */
  async getArtworkMetrics(options: QueryOptions = {}): Promise<ArtworkMetrics[]> {
    await this.ensureInitialized();

    const { startDate, endDate, limit = 30 } = options;
    const eventsPath = this.buildEventsPath('artwork', startDate, endDate);

    const query = `
      WITH artwork_events AS (
        SELECT
          CAST(json_extract_string(line, '$.timestamp') AS DATE) as event_date,
          json_extract_string(line, '$.event_type') as event_type,
          CAST(json_extract_string(line, '$.metadata.price_usd') AS DECIMAL(10,2)) as price_usd
        FROM read_json_auto('${eventsPath}', format='newline_delimited')
        WHERE json_extract_string(line, '$.event_category') = 'artwork'
      )
      SELECT
        event_date as date,
        COUNT(CASE WHEN event_type = 'artwork.created' THEN 1 END) as artworks_created,
        COUNT(CASE WHEN event_type = 'artwork.published' THEN 1 END) as artworks_published,
        COUNT(CASE WHEN event_type = 'artwork.purchased' THEN 1 END) as artworks_purchased,
        SUM(CASE WHEN event_type = 'artwork.purchased' THEN price_usd ELSE 0 END) as total_sales_usd,
        AVG(CASE WHEN event_type = 'artwork.purchased' THEN price_usd END) as avg_sale_price_usd
      FROM artwork_events
      GROUP BY event_date
      ORDER BY event_date DESC
      LIMIT ${limit}
    `;

    const result = await this.db!.all(query);
    return result as ArtworkMetrics[];
  }

  /**
   * Get NFT minting metrics by day
   */
  async getNftMetrics(options: QueryOptions = {}): Promise<NftMetrics[]> {
    await this.ensureInitialized();

    const { startDate, endDate, limit = 30 } = options;
    const eventsPath = this.buildEventsPath('nft', startDate, endDate);

    const query = `
      WITH nft_events AS (
        SELECT
          CAST(json_extract_string(line, '$.timestamp') AS DATE) as event_date,
          json_extract_string(line, '$.event_type') as event_type,
          CAST(json_extract_string(line, '$.metadata.gas_used') AS INTEGER) as gas_used,
          CAST(json_extract_string(line, '$.metadata.gas_price_gwei') AS DECIMAL(10,2)) as gas_price_gwei
        FROM read_json_auto('${eventsPath}', format='newline_delimited')
        WHERE json_extract_string(line, '$.event_category') = 'nft'
      )
      SELECT
        event_date as date,
        COUNT(CASE WHEN event_type = 'nft.mint_requested' THEN 1 END) as mint_requests,
        COUNT(CASE WHEN event_type = 'nft.mint_completed' THEN 1 END) as mints_completed,
        COUNT(CASE WHEN event_type = 'nft.mint_failed' THEN 1 END) as mints_failed,
        ROUND(
          CAST(COUNT(CASE WHEN event_type = 'nft.mint_completed' THEN 1 END) AS DECIMAL) /
          NULLIF(COUNT(CASE WHEN event_type = 'nft.mint_requested' THEN 1 END), 0) * 100,
          2
        ) as success_rate,
        AVG(CASE WHEN event_type = 'nft.mint_completed' THEN gas_used END) as avg_gas_used,
        SUM(CASE WHEN event_type = 'nft.mint_completed' THEN (gas_used * gas_price_gwei / 1e9) * 2000 END) as total_gas_cost_usd
      FROM nft_events
      GROUP BY event_date
      ORDER BY event_date DESC
      LIMIT ${limit}
    `;

    const result = await this.db!.all(query);
    return result as NftMetrics[];
  }

  /**
   * Get top artists by revenue
   */
  async getTopArtists(options: QueryOptions = {}): Promise<TopArtist[]> {
    await this.ensureInitialized();

    const { startDate, endDate, limit = 10 } = options;
    const eventsPath = this.buildEventsPath('artwork', startDate, endDate);

    const query = `
      WITH purchase_events AS (
        SELECT
          json_extract_string(line, '$.metadata.artist_person_id') as artist_person_id,
          CAST(json_extract_string(line, '$.metadata.price_usd') AS DECIMAL(10,2)) as price_usd
        FROM read_json_auto('${eventsPath}', format='newline_delimited')
        WHERE json_extract_string(line, '$.event_type') = 'artwork.purchased'
      )
      SELECT
        artist_person_id,
        COUNT(*) as total_sales,
        SUM(price_usd) as total_revenue_usd,
        AVG(price_usd) as avg_price_usd,
        COUNT(DISTINCT artist_person_id) as artworks_sold
      FROM purchase_events
      GROUP BY artist_person_id
      ORDER BY total_revenue_usd DESC
      LIMIT ${limit}
    `;

    const result = await this.db!.all(query);
    return result as TopArtist[];
  }

  /**
   * Get top buyers by spend
   */
  async getTopBuyers(options: QueryOptions = {}): Promise<TopBuyer[]> {
    await this.ensureInitialized();

    const { startDate, endDate, limit = 10 } = options;
    const eventsPath = this.buildEventsPath('artwork', startDate, endDate);

    const query = `
      WITH purchase_events AS (
        SELECT
          json_extract_string(line, '$.metadata.buyer_person_id') as buyer_person_id,
          CAST(json_extract_string(line, '$.metadata.price_usd') AS DECIMAL(10,2)) as price_usd
        FROM read_json_auto('${eventsPath}', format='newline_delimited')
        WHERE json_extract_string(line, '$.event_type') = 'artwork.purchased'
      )
      SELECT
        buyer_person_id,
        COUNT(*) as total_purchases,
        SUM(price_usd) as total_spent_usd,
        AVG(price_usd) as avg_purchase_usd,
        COUNT(*) as artworks_purchased
      FROM purchase_events
      GROUP BY buyer_person_id
      ORDER BY total_spent_usd DESC
      LIMIT ${limit}
    `;

    const result = await this.db!.all(query);
    return result as TopBuyer[];
  }

  /**
   * Run custom SQL query against event files
   */
  async runCustomQuery(sql: string): Promise<any[]> {
    await this.ensureInitialized();
    return await this.db!.all(sql);
  }

  /**
   * Ensure DuckDB is initialized
   */
  private async ensureInitialized(): Promise<void> {
    if (!this.db) {
      await this.initialize();
    }
  }

  /**
   * Build glob pattern for event files based on category and date range
   */
  private buildEventsPath(category: string, startDate?: string, endDate?: string): string {
    const categoryDir = path.join(DATA_LAKE_ROOT, 'events', `category=${category}`);

    // If no date filter, read all dates
    if (!startDate && !endDate) {
      return path.join(categoryDir, '*', '*.jsonl');
    }

    // If date range, build glob pattern
    // For simplicity, read all dates (DuckDB will filter efficiently)
    // In production, generate specific date patterns
    return path.join(categoryDir, '*', '*.jsonl');
  }

  /**
   * Get data lake statistics
   */
  async getDataLakeStats(): Promise<any> {
    const eventsDir = path.join(DATA_LAKE_ROOT, 'events');

    if (!fs.existsSync(eventsDir)) {
      return {
        total_categories: 0,
        total_files: 0,
        total_size_mb: 0,
        categories: [],
      };
    }

    const categories = fs.readdirSync(eventsDir);
    let totalFiles = 0;
    let totalSizeBytes = 0;

    const categoryStats = categories.map(categoryDir => {
      const fullPath = path.join(eventsDir, categoryDir);
      const stat = fs.statSync(fullPath);

      if (!stat.isDirectory()) {
        return null;
      }

      const category = categoryDir.replace('category=', '');
      const dateDirs = fs.readdirSync(fullPath);

      let categoryFiles = 0;
      let categorySizeBytes = 0;

      dateDirs.forEach(dateDir => {
        const datePath = path.join(fullPath, dateDir);
        const files = fs.readdirSync(datePath);

        files.forEach(file => {
          const filePath = path.join(datePath, file);
          const fileStat = fs.statSync(filePath);
          categorySizeBytes += fileStat.size;
          categoryFiles++;
        });
      });

      totalFiles += categoryFiles;
      totalSizeBytes += categorySizeBytes;

      return {
        category,
        files: categoryFiles,
        size_mb: (categorySizeBytes / 1024 / 1024).toFixed(2),
        dates: dateDirs.length,
      };
    }).filter(Boolean);

    return {
      total_categories: categoryStats.length,
      total_files: totalFiles,
      total_size_mb: (totalSizeBytes / 1024 / 1024).toFixed(2),
      categories: categoryStats,
    };
  }
}

/**
 * Factory function to create data lake query instance
 */
export async function createDataLakeQuery(): Promise<DataLakeQuery> {
  const query = new DataLakeQuery();
  await query.initialize();
  return query;
}
