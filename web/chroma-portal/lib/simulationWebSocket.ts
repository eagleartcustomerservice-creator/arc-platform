/**
 * WebSocket Client for Real-Time Simulation Progress
 *
 * Provides real-time updates during simulation execution:
 * - Progress percentage (0-100%)
 * - Current stage (clean-demo, seed, run, report)
 * - Stage completion events
 * - Final completion or error events
 *
 * Usage:
 * ```typescript
 * const ws = createSimulationWebSocket({
 *   onProgress: (data) => console.log(`${data.stage}: ${data.progress}%`),
 *   onComplete: () => console.log('Simulation complete!'),
 *   onError: (error) => console.error('Simulation failed:', error),
 * });
 *
 * ws.connect();
 * // Later...
 * ws.disconnect();
 * ```
 */

export interface SimulationProgressEvent {
  stage: 'clean-demo' | 'seed' | 'run' | 'report';
  progress: number; // 0-100
  message: string;
  timestamp: string;
}

export interface SimulationCompleteEvent {
  success: boolean;
  duration_ms: number;
  report_path?: string;
  error?: string;
}

export interface WebSocketCallbacks {
  onProgress?: (event: SimulationProgressEvent) => void;
  onComplete?: (event: SimulationCompleteEvent) => void;
  onError?: (error: string) => void;
  onConnect?: () => void;
  onDisconnect?: () => void;
}

export class SimulationWebSocket {
  private ws: WebSocket | null = null;
  private callbacks: WebSocketCallbacks;
  private reconnectAttempts = 0;
  private maxReconnectAttempts = 3;
  private reconnectDelay = 2000; // 2 seconds

  constructor(callbacks: WebSocketCallbacks) {
    this.callbacks = callbacks;
  }

  connect(): void {
    // In development, WebSocket server runs on same host but different port
    // In production, use wss:// and configure CORS properly
    const wsUrl = `ws://localhost:3300/api/simulation/ws`;

    try {
      this.ws = new WebSocket(wsUrl);

      this.ws.onopen = () => {
        console.log('[SimulationWS] Connected');
        this.reconnectAttempts = 0;
        this.callbacks.onConnect?.();
      };

      this.ws.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data);

          switch (data.type) {
            case 'progress':
              this.callbacks.onProgress?.(data.payload as SimulationProgressEvent);
              break;

            case 'complete':
              this.callbacks.onComplete?.(data.payload as SimulationCompleteEvent);
              break;

            case 'error':
              this.callbacks.onError?.(data.payload.error);
              break;

            default:
              console.warn('[SimulationWS] Unknown message type:', data.type);
          }
        } catch (error) {
          console.error('[SimulationWS] Failed to parse message:', error);
        }
      };

      this.ws.onerror = (error) => {
        console.error('[SimulationWS] Error:', error);
        this.callbacks.onError?.('WebSocket connection error');
      };

      this.ws.onclose = () => {
        console.log('[SimulationWS] Disconnected');
        this.callbacks.onDisconnect?.();

        // Attempt reconnection
        if (this.reconnectAttempts < this.maxReconnectAttempts) {
          this.reconnectAttempts++;
          console.log(`[SimulationWS] Reconnecting (attempt ${this.reconnectAttempts}/${this.maxReconnectAttempts})...`);
          setTimeout(() => this.connect(), this.reconnectDelay);
        }
      };
    } catch (error) {
      console.error('[SimulationWS] Failed to connect:', error);
      this.callbacks.onError?.('Failed to establish WebSocket connection');
    }
  }

  disconnect(): void {
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
  }

  isConnected(): boolean {
    return this.ws?.readyState === WebSocket.OPEN;
  }
}

/**
 * Factory function to create a WebSocket client
 */
export function createSimulationWebSocket(callbacks: WebSocketCallbacks): SimulationWebSocket {
  return new SimulationWebSocket(callbacks);
}

/**
 * Hook for React components (if needed)
 * Note: This is a simple implementation. For production, consider using a library like socket.io-client
 */
export function useSimulationWebSocket(callbacks: WebSocketCallbacks) {
  const ws = createSimulationWebSocket(callbacks);

  // Auto-connect on mount, disconnect on unmount
  if (typeof window !== 'undefined') {
    window.addEventListener('load', () => ws.connect());
    window.addEventListener('beforeunload', () => ws.disconnect());
  }

  return ws;
}
