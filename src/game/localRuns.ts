import type { SavedRunRecord } from './types';

const HISTORY_KEY = 'tirri_rush_local_runs_v4';
const MAX_LOCAL_RUNS = 10;

export function loadLocalRuns(): SavedRunRecord[] {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((r) => r && typeof r.timeMs === 'number')
      .sort((a, b) => a.timeMs - b.timeMs)
      .slice(0, MAX_LOCAL_RUNS);
  } catch {
    return [];
  }
}

export function saveLocalRun(record: SavedRunRecord): SavedRunRecord[] {
  const existing = loadLocalRuns();
  const merged = [...existing, record]
    .sort((a, b) => a.timeMs - b.timeMs)
    .slice(0, MAX_LOCAL_RUNS);
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(merged));
  } catch {
    // Ignore storage errors in restricted/private mode
  }
  return merged;
}
