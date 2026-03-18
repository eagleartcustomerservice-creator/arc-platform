'use client';

/**
 * Simulation Controls Component
 *
 * Provides advanced controls for simulation execution:
 * - Custom parameters (order volume, price ranges, etc.)
 * - Batch execution
 * - Export results to CSV/JSON
 */

import { useState } from 'react';

interface SimulationParams {
  orderVolume: number;
  minPrice: number;
  maxPrice: number;
  duration: number; // in days
  artistCount: number;
  collectorCount: number;
}

interface SimulationControlsProps {
  onRunSimulation: (params: SimulationParams, batchCount?: number) => Promise<void>;
  isRunning: boolean;
}

const DEFAULT_PARAMS: SimulationParams = {
  orderVolume: 50,
  minPrice: 100,
  maxPrice: 5000,
  duration: 30,
  artistCount: 10,
  collectorCount: 20,
};

export function SimulationControls({ onRunSimulation, isRunning }: SimulationControlsProps) {
  const [params, setParams] = useState<SimulationParams>(DEFAULT_PARAMS);
  const [batchCount, setBatchCount] = useState(1);
  const [showAdvanced, setShowAdvanced] = useState(false);

  const handleParamChange = (key: keyof SimulationParams, value: number) => {
    setParams((prev) => ({ ...prev, [key]: value }));
  };

  const handleRun = async () => {
    await onRunSimulation(params, batchCount > 1 ? batchCount : undefined);
  };

  const resetToDefaults = () => {
    setParams(DEFAULT_PARAMS);
    setBatchCount(1);
  };

  return (
    <div className="bg-arc-bg-2 rounded-[var(--arc-radius-button)] shadow p-6 border border-arc-border-1">
      <div className="flex items-center justify-between mb-4">
        <h3 className="text-lg font-semibold text-arc-text-1">Simulation Controls</h3>
        <button
          onClick={() => setShowAdvanced(!showAdvanced)}
          className="text-sm text-arc-info hover:text-arc-info font-medium"
        >
          {showAdvanced ? '▼ Hide Advanced' : '▶ Show Advanced'}
        </button>
      </div>

      <div className="space-y-4">
        {/* Batch Count */}
        <div>
          <label className="block text-sm font-medium text-arc-text-2 mb-2">
            Batch Runs
            <span className="ml-2 text-xs text-arc-text-3">(Run multiple simulations sequentially)</span>
          </label>
          <div className="flex items-center gap-3">
            <input
              type="range"
              min="1"
              max="10"
              value={batchCount}
              onChange={(e) => setBatchCount(parseInt(e.target.value))}
              className="flex-1"
              disabled={isRunning}
            />
            <span className="text-sm font-semibold text-arc-text-2 w-8 text-right">
              {batchCount}
            </span>
          </div>
        </div>

        {showAdvanced && (
          <>
            {/* Order Volume */}
            <div>
              <label className="block text-sm font-medium text-arc-text-2 mb-2">
                Order Volume
              </label>
              <input
                type="number"
                min="10"
                max="500"
                value={params.orderVolume}
                onChange={(e) => handleParamChange('orderVolume', parseInt(e.target.value))}
                className="w-full px-3 py-2 border border-arc-border-2 rounded-md focus:outline-none focus:ring-2 focus:ring-arc-gold-1"
                disabled={isRunning}
              />
            </div>

            {/* Price Range */}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-sm font-medium text-arc-text-2 mb-2">
                  Min Price ($)
                </label>
                <input
                  type="number"
                  min="10"
                  max="1000"
                  value={params.minPrice}
                  onChange={(e) => handleParamChange('minPrice', parseInt(e.target.value))}
                  className="w-full px-3 py-2 border border-arc-border-2 rounded-md focus:outline-none focus:ring-2 focus:ring-arc-gold-1"
                  disabled={isRunning}
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-arc-text-2 mb-2">
                  Max Price ($)
                </label>
                <input
                  type="number"
                  min="100"
                  max="10000"
                  value={params.maxPrice}
                  onChange={(e) => handleParamChange('maxPrice', parseInt(e.target.value))}
                  className="w-full px-3 py-2 border border-arc-border-2 rounded-md focus:outline-none focus:ring-2 focus:ring-arc-gold-1"
                  disabled={isRunning}
                />
              </div>
            </div>

            {/* Duration */}
            <div>
              <label className="block text-sm font-medium text-arc-text-2 mb-2">
                Duration (days)
              </label>
              <input
                type="number"
                min="1"
                max="365"
                value={params.duration}
                onChange={(e) => handleParamChange('duration', parseInt(e.target.value))}
                className="w-full px-3 py-2 border border-arc-border-2 rounded-md focus:outline-none focus:ring-2 focus:ring-arc-gold-1"
                disabled={isRunning}
              />
            </div>

            {/* Participant Counts */}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-sm font-medium text-arc-text-2 mb-2">
                  Artists
                </label>
                <input
                  type="number"
                  min="1"
                  max="100"
                  value={params.artistCount}
                  onChange={(e) => handleParamChange('artistCount', parseInt(e.target.value))}
                  className="w-full px-3 py-2 border border-arc-border-2 rounded-md focus:outline-none focus:ring-2 focus:ring-arc-gold-1"
                  disabled={isRunning}
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-arc-text-2 mb-2">
                  Collectors
                </label>
                <input
                  type="number"
                  min="1"
                  max="200"
                  value={params.collectorCount}
                  onChange={(e) => handleParamChange('collectorCount', parseInt(e.target.value))}
                  className="w-full px-3 py-2 border border-arc-border-2 rounded-md focus:outline-none focus:ring-2 focus:ring-arc-gold-1"
                  disabled={isRunning}
                />
              </div>
            </div>
          </>
        )}

        {/* Action Buttons */}
        <div className="flex items-center gap-3 pt-4 border-t border-arc-border-1">
          <button
            onClick={handleRun}
            disabled={isRunning}
            className={`flex-1 px-6 py-2.5 rounded-[var(--arc-radius-button)] font-semibold transition ${
              isRunning
                ? 'bg-arc-border-2 text-arc-text-2 cursor-not-allowed'
                : 'bg-arc-info text-white hover:bg-arc-info active:bg-arc-info'
            }`}
          >
            {isRunning ? (
              <>
                <span className="inline-block animate-spin mr-2">⏳</span>
                Running {batchCount > 1 ? `(Batch ${batchCount})` : ''}...
              </>
            ) : (
              <>
                ▶️ Run{batchCount > 1 ? ` ${batchCount} Simulations` : ' Simulation'}
              </>
            )}
          </button>

          {showAdvanced && (
            <button
              onClick={resetToDefaults}
              disabled={isRunning}
              className="px-4 py-2.5 border border-arc-border-2 rounded-[var(--arc-radius-button)] font-medium text-arc-text-2 hover:bg-arc-bg-1 transition disabled:opacity-50 disabled:cursor-not-allowed"
            >
              Reset
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
