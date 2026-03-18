'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import { api } from '../../shared/lib/api-client';

export interface ProductionJob {
  job_id: string;
  title: string | null;
  source_file_path: string;
  dpi_x: number;
  dpi_y: number;
  width_px: number | null;
  height_px: number | null;
  status: string;
  created_at: string;
  updated_at: string;
  sublimation_job_id: string | null;
  production_state: string | null;
  material_id: string | null;
  mirror_applied: number | null;
  thermal_compensation_applied: number | null;
  technology: 'sublimation' | 'aqueous';
}

export interface ProductionJobTransition {
  fromState: string;
  toState: string;
}

export interface UseProductionJobsResult {
  jobs: ProductionJob[];
  summary: Record<string, number>;
  isLoading: boolean;
  lastUpdated: Date | null;
  refresh: () => void;
  transitions: Map<string, ProductionJobTransition>;
  technologyFilter: string[];
  setTechnologyFilter: (f: string[]) => void;
  searchQuery: string;
  setSearchQuery: (q: string) => void;
}

const POLL_INTERVAL_MS = 10_000;
const TRANSITION_CLEAR_MS = 700;

function getEffectiveState(job: ProductionJob): string {
  return job.production_state ?? job.status;
}

function computeSummary(jobs: ProductionJob[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const job of jobs) {
    const state = getEffectiveState(job);
    counts[state] = (counts[state] ?? 0) + 1;
  }
  return counts;
}

export function useProductionJobs(): UseProductionJobsResult {
  const [jobs, setJobs] = useState<ProductionJob[]>([]);
  const [summary, setSummary] = useState<Record<string, number>>({});
  const [isLoading, setIsLoading] = useState(true);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const [transitions, setTransitions] = useState<Map<string, ProductionJobTransition>>(new Map());
  const [technologyFilter, setTechnologyFilter] = useState<string[]>([]);
  const [searchQuery, setSearchQuery] = useState('');

  // Track previous states for diffing
  const prevStatesRef = useRef<Map<string, string>>(new Map());
  const transitionTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pollTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const isMountedRef = useRef(true);

  const fetchJobs = useCallback(async () => {
    try {
      const res = await api.eagleProduction.listJobs({
        technology: technologyFilter.length > 0 ? technologyFilter : undefined,
        search: searchQuery || undefined,
      });

      if (!isMountedRef.current) return;

      const newJobs: ProductionJob[] = res?.jobs ?? [];

      // Diff previous states vs new states to detect transitions
      const newTransitions = new Map<string, ProductionJobTransition>();
      const prevStates = prevStatesRef.current;

      for (const job of newJobs) {
        const newState = getEffectiveState(job);
        const prevState = prevStates.get(job.job_id);
        if (prevState !== undefined && prevState !== newState) {
          newTransitions.set(job.job_id, { fromState: prevState, toState: newState });
        }
      }

      // Update previous states map
      const nextPrevStates = new Map<string, string>();
      for (const job of newJobs) {
        nextPrevStates.set(job.job_id, getEffectiveState(job));
      }
      prevStatesRef.current = nextPrevStates;

      setJobs(newJobs);
      setSummary(computeSummary(newJobs));
      setLastUpdated(new Date());
      setIsLoading(false);

      if (newTransitions.size > 0) {
        setTransitions(newTransitions);

        // Clear transitions after 700ms
        if (transitionTimerRef.current) {
          clearTimeout(transitionTimerRef.current);
        }
        transitionTimerRef.current = setTimeout(() => {
          if (isMountedRef.current) {
            setTransitions(new Map());
          }
        }, TRANSITION_CLEAR_MS);
      }
    } catch {
      if (isMountedRef.current) {
        setIsLoading(false);
      }
    }
  }, [technologyFilter, searchQuery]);

  const refresh = useCallback(() => {
    setIsLoading(true);
    fetchJobs();
  }, [fetchJobs]);

  // Initial fetch + set up polling
  useEffect(() => {
    isMountedRef.current = true;
    fetchJobs();

    pollTimerRef.current = setInterval(() => {
      fetchJobs();
    }, POLL_INTERVAL_MS);

    return () => {
      isMountedRef.current = false;
      if (pollTimerRef.current) {
        clearInterval(pollTimerRef.current);
        pollTimerRef.current = null;
      }
      if (transitionTimerRef.current) {
        clearTimeout(transitionTimerRef.current);
        transitionTimerRef.current = null;
      }
    };
  }, [fetchJobs]);

  return {
    jobs,
    summary,
    isLoading,
    lastUpdated,
    refresh,
    transitions,
    technologyFilter,
    setTechnologyFilter,
    searchQuery,
    setSearchQuery,
  };
}
