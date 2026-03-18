/**
 * Trend Analysis Endpoint
 *
 * Returns historical comparison and trend data for simulation reports.
 *
 * GET /api/simulation/trends
 * - Returns comparison between current and previous reports
 * - Includes trend calculations (growth/decline)
 * - Provides highlights and summary
 */

import { NextResponse } from 'next/server';
import { readFileSync, existsSync } from 'fs';
import { resolve } from 'path';
import { compareReports, getTrendSummary, type SimulationReport } from '@/lib/reportHistory';

export async function GET() {
  const reportPath = resolve(process.cwd(), '../../reports/simulation/latest.json');

  if (!existsSync(reportPath)) {
    return NextResponse.json(
      { error: 'No simulation report found' },
      { status: 404 }
    );
  }

  try {
    const reportData = readFileSync(reportPath, 'utf-8');
    const currentReport: SimulationReport = JSON.parse(reportData);

    // Get trend comparison
    const comparison = compareReports(currentReport);

    // Get summary
    const summary = comparison.trends.length > 0
      ? getTrendSummary(comparison.trends)
      : { improving: 0, declining: 0, stable: 0, highlights: [] };

    return NextResponse.json({
      comparison,
      summary,
      has_historical_data: comparison.previous_report !== null,
    });
  } catch (error) {
    console.error('[Trends API] Error:', error);
    return NextResponse.json(
      { error: 'Failed to generate trend analysis' },
      { status: 500 }
    );
  }
}
