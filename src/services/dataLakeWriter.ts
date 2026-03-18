/**
 * Data Lake Writer Service
 *
 * Writes platform events to the data lake in partitioned JSONL format.
 * Events are stored in filesystem with date-based partitioning for efficient querying.
 *
 * File structure:
 *   data-lake/
 *     events/
 *       category=user/
 *         date=2026-02-15/
 *           events_001.jsonl
 *           events_002.jsonl
 *       category=transaction/
 *         date=2026-02-15/
 *           events_001.jsonl
 */

import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import type { PlatformEvent } from '../types/events.js';

// ============================================================================
// Configuration
// ============================================================================

const DATA_LAKE_ROOT = process.env.DATA_LAKE_ROOT || path.join(process.cwd(), 'data-lake');
const MAX_FILE_SIZE_MB = parseInt(process.env.DATA_LAKE_MAX_FILE_SIZE_MB || '100', 10);
const MAX_FILE_SIZE_BYTES = MAX_FILE_SIZE_MB * 1024 * 1024;
const BUFFER_FLUSH_INTERVAL_MS = parseInt(process.env.DATA_LAKE_FLUSH_INTERVAL_MS || '5000', 10); // 5 seconds

// ============================================================================
// Types
// ============================================================================

interface WriteBuffer {
  events: PlatformEvent[];
  size_bytes: number;
  last_flush: number;
}

interface LakeWriterStats {
  events_written: number;
  events_buffered: number;
  files_created: number;
  total_bytes_written: number;
  last_flush_timestamp?: string;
  buffer_flushes: number;
}

// ============================================================================
// Service
// ============================================================================

export class DataLakeWriter {
  private buffers: Map<string, WriteBuffer> = new Map(); // Key: category
  private stats: LakeWriterStats = {
    events_written: 0,
    events_buffered: 0,
    files_created: 0,
    total_bytes_written: 0,
    buffer_flushes: 0,
  };
  private flushInterval?: NodeJS.Timeout;
  private isShuttingDown = false;

  constructor() {
    this.ensureDataLakeStructure();
    this.startPeriodicFlush();
  }

  /**
   * Write an event to the data lake
   * Events are buffered and flushed periodically or when buffer is full
   */
  async writeEvent(event: PlatformEvent): Promise<void> {
    if (this.isShuttingDown) {
      throw new Error('DataLakeWriter is shutting down - cannot accept new events');
    }

    // Validate event
    this.validateEvent(event);

    // Increment Prometheus counter (real-time metric update)
    try {
      const { incrementEventCounter } = await import('./prometheusExporter.js');
      incrementEventCounter(event.event_type, event.event_category);
    } catch (_) {
      // Prometheus metrics optional - don't fail event write if metrics fail
    }

    // Get or create buffer for this category
    const bufferKey = event.event_category;
    let buffer = this.buffers.get(bufferKey);

    if (!buffer) {
      buffer = {
        events: [],
        size_bytes: 0,
        last_flush: Date.now(),
      };
      this.buffers.set(bufferKey, buffer);
    }

    // Add event to buffer
    const eventJson = JSON.stringify(event);
    const eventSize = Buffer.byteLength(eventJson, 'utf8');

    buffer.events.push(event);
    buffer.size_bytes += eventSize;
    this.stats.events_buffered++;

    // Flush if buffer is full
    if (buffer.size_bytes >= MAX_FILE_SIZE_BYTES) {
      await this.flushBuffer(bufferKey);
    }
  }

  /**
   * Write multiple events in batch
   */
  async writeEvents(events: PlatformEvent[]): Promise<void> {
    for (const event of events) {
      await this.writeEvent(event);
    }
  }

  /**
   * Flush all buffered events to disk
   */
  async flushAll(): Promise<void> {
    const categories = Array.from(this.buffers.keys());
    await Promise.all(categories.map(cat => this.flushBuffer(cat)));
  }

  /**
   * Flush buffered events for a specific category
   */
  private async flushBuffer(category: string): Promise<void> {
    const buffer = this.buffers.get(category);
    if (!buffer || buffer.events.length === 0) {
      return;
    }

    const now = new Date();
    const dateStr = now.toISOString().split('T')[0]; // YYYY-MM-DD

    // Determine file path
    const categoryDir = path.join(DATA_LAKE_ROOT, 'events', `category=${category}`);
    const dateDir = path.join(categoryDir, `date=${dateStr}`);

    // Ensure directory exists
    fs.mkdirSync(dateDir, { recursive: true });

    // Find next file number
    const existingFiles = fs.existsSync(dateDir) ? fs.readdirSync(dateDir) : [];
    const fileNumbers = existingFiles
      .filter(f => f.startsWith('events_') && f.endsWith('.jsonl'))
      .map(f => parseInt(f.replace('events_', '').replace('.jsonl', ''), 10))
      .filter(n => !isNaN(n));
    const nextFileNum = fileNumbers.length > 0 ? Math.max(...fileNumbers) + 1 : 1;

    const fileName = `events_${String(nextFileNum).padStart(3, '0')}.jsonl`;
    const filePath = path.join(dateDir, fileName);

    // Write events as JSONL (one JSON object per line)
    const jsonlContent = buffer.events.map(event => JSON.stringify(event)).join('\n') + '\n';

    fs.writeFileSync(filePath, jsonlContent, 'utf8');

    // Update stats
    this.stats.events_written += buffer.events.length;
    this.stats.events_buffered -= buffer.events.length;
    this.stats.total_bytes_written += buffer.size_bytes;
    this.stats.files_created++;
    this.stats.last_flush_timestamp = now.toISOString();
    this.stats.buffer_flushes++;

    // Clear buffer
    buffer.events = [];
    buffer.size_bytes = 0;
    buffer.last_flush = Date.now();
  }

  /**
   * Start periodic buffer flushing
   */
  private startPeriodicFlush(): void {
    this.flushInterval = setInterval(async () => {
      try {
        await this.flushAll();
      } catch (err) {
        console.error('Failed to flush data lake buffers:', err);
      }
    }, BUFFER_FLUSH_INTERVAL_MS);
  }

  /**
   * Stop periodic flushing (for graceful shutdown)
   */
  async stop(): Promise<void> {
    this.isShuttingDown = true;

    if (this.flushInterval) {
      clearInterval(this.flushInterval);
    }

    // Flush all remaining events
    await this.flushAll();
  }

  /**
   * Get current writer statistics
   */
  getStats(): LakeWriterStats {
    return { ...this.stats };
  }

  /**
   * Ensure data lake directory structure exists
   */
  private ensureDataLakeStructure(): void {
    const eventsDir = path.join(DATA_LAKE_ROOT, 'events');
    fs.mkdirSync(eventsDir, { recursive: true });
  }

  /**
   * Validate event structure
   */
  private validateEvent(event: PlatformEvent): void {
    if (!event.event_id) {
      throw new Error('Event must have event_id');
    }
    if (!event.event_type) {
      throw new Error('Event must have event_type');
    }
    if (!event.event_category) {
      throw new Error('Event must have event_category');
    }
    if (!event.timestamp) {
      throw new Error('Event must have timestamp');
    }

    // Validate timestamp is valid ISO 8601
    const timestamp = new Date(event.timestamp);
    if (isNaN(timestamp.getTime())) {
      throw new Error(`Invalid timestamp: ${event.timestamp}`);
    }
  }
}

/**
 * Factory function to create data lake writer instance
 */
export function createDataLakeWriter(): DataLakeWriter {
  return new DataLakeWriter();
}

/**
 * Helper function to create event with standard fields
 */
export function createEvent<T extends PlatformEvent>(
  eventType: T['event_type'],
  eventCategory: T['event_category'],
  metadata: T['metadata'],
  actor?: {
    person_id?: string;
    role?: string;
    session_id?: string;
    ip_address?: string;
    user_agent?: string;
  }
): T {
  return {
    event_id: randomUUID(),
    event_type: eventType,
    event_category: eventCategory,
    timestamp: new Date().toISOString(),
    actor_person_id: actor?.person_id,
    actor_role: actor?.role,
    session_id: actor?.session_id,
    ip_address: actor?.ip_address,
    user_agent: actor?.user_agent,
    metadata,
  } as T;
}
