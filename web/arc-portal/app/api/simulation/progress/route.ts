/**
 * Server-Sent Events (SSE) endpoint for real-time simulation progress
 *
 * This endpoint streams progress updates during simulation execution.
 * It's a simpler alternative to WebSockets that works natively with Next.js.
 *
 * Usage:
 * ```typescript
 * const eventSource = new EventSource('/api/simulation/progress');
 * eventSource.onmessage = (event) => {
 *   const data = JSON.parse(event.data);
 *   console.log(data.stage, data.progress);
 * };
 * ```
 *
 * Note: This is a TODO placeholder. Full implementation requires:
 * - Shared state between /run and /progress endpoints
 * - Progress tracking within simulation scripts
 * - Event emission during execution stages
 *
 * For production, consider:
 * - Redis Pub/Sub for multi-instance deployments
 * - WebSocket server for bidirectional communication
 * - Job queue with progress tracking (Bull/BullMQ)
 */

import { NextResponse } from 'next/server';

export async function GET() {
  // SSE implementation would go here
  // For now, return a TODO response

  return NextResponse.json({
    error: 'Real-time progress not yet implemented',
    message: 'Use polling or implement SSE/WebSocket server',
    todo: [
      'Add progress tracking to simulation scripts',
      'Implement SSE or WebSocket server',
      'Share execution state between /run and /progress endpoints',
      'Consider Redis Pub/Sub for distributed progress tracking',
    ],
  }, { status: 501 }); // 501 Not Implemented
}

/**
 * TODO: SSE Implementation Example
 *
 * export async function GET() {
 *   const encoder = new TextEncoder();
 *
 *   const stream = new ReadableStream({
 *     start(controller) {
 *       // Subscribe to progress events
 *       const progressListener = (data) => {
 *         const message = `data: ${JSON.stringify(data)}\n\n`;
 *         controller.enqueue(encoder.encode(message));
 *       };
 *
 *       // Register listener with simulation execution
 *       simulationEventEmitter.on('progress', progressListener);
 *
 *       // Cleanup on close
 *       const cleanup = () => {
 *         simulationEventEmitter.off('progress', progressListener);
 *         controller.close();
 *       };
 *
 *       // Handle client disconnect
 *       setTimeout(cleanup, 120000); // 2 minute max
 *     },
 *   });
 *
 *   return new Response(stream, {
 *     headers: {
 *       'Content-Type': 'text/event-stream',
 *       'Cache-Control': 'no-cache',
 *       'Connection': 'keep-alive',
 *     },
 *   });
 * }
 */
