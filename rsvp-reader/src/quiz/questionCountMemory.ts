import { clampQuestionCount } from './tierPlanner';

/**
 * Remembers the review-question count picked for each reading, so reopening a
 * reading's quiz keeps the reader's choice instead of the length-based default.
 * Stored locally only (browser localStorage); capped to the most recent readings.
 */
const STORAGE_KEY = 'focalpoint.quizQuestionCountByDoc.v1';
const MAX_REMEMBERED_READINGS = 300;

type CountMap = Record<string, { count: number; at: number }>;

function readMap(): CountMap {
  try {
    if (typeof localStorage === 'undefined') return {};
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as CountMap) : {};
  } catch {
    return {};
  }
}

export function loadQuestionCountForDocument(documentId: string | undefined): number | null {
  if (!documentId) return null;
  const entry = readMap()[documentId];
  if (!entry || !Number.isFinite(entry.count)) return null;
  return clampQuestionCount(entry.count);
}

export function saveQuestionCountForDocument(documentId: string | undefined, count: number): void {
  if (!documentId) return;
  try {
    if (typeof localStorage === 'undefined') return;
    const map = readMap();
    map[documentId] = { count: clampQuestionCount(count), at: Date.now() };
    const ids = Object.keys(map);
    if (ids.length > MAX_REMEMBERED_READINGS) {
      ids
        .sort((a, b) => (map[a].at ?? 0) - (map[b].at ?? 0))
        .slice(0, ids.length - MAX_REMEMBERED_READINGS)
        .forEach((id) => delete map[id]);
    }
    localStorage.setItem(STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Storage full or unavailable: the choice simply isn't remembered.
  }
}
