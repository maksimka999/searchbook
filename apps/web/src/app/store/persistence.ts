import { ActionReducer, INIT, UPDATE } from '@ngrx/store';
import { POLYGONS_FEATURE_KEY } from '../features/annotation/data-access/polygons.reducer';
import { QUERIES_FEATURE_KEY } from '../features/search/data-access/queries.reducer';

const STORAGE_KEY = 'task-store-v3';

type Dict = Record<string, unknown>;

const PERSISTED_SLICES: Record<string, (value: unknown) => boolean> = {
  [QUERIES_FEATURE_KEY]: looksLikeEntityState,
  [POLYGONS_FEATURE_KEY]: (value) =>
    looksLikeEntityState(value) && hasStringArray(value, 'images'),
};

const PERSISTED_KEYS = Object.keys(PERSISTED_SLICES);

function readStored(): Dict | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : null;
    return parsed && typeof parsed === 'object' ? (parsed as Dict) : null;
  } catch {
    return null;
  }
}

function writeStored(slice: Dict): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(slice));
  } catch {
    return;
  }
}

function pickPersisted(state: Dict): Dict {
  const out: Dict = {};
  for (const key of PERSISTED_KEYS) out[key] = state[key];
  return out;
}

function looksLikeEntityState(value: unknown): boolean {
  if (!value || typeof value !== 'object') return false;
  const { ids, entities } = value as { ids?: unknown; entities?: unknown };
  return (
    Array.isArray(ids) &&
    ids.every((id) => typeof id === 'string') &&
    !!entities &&
    typeof entities === 'object' &&
    ids.every((id) => !!(entities as Dict)[id as string])
  );
}

function hasStringArray(value: unknown, field: string): boolean {
  const candidate = (value as Dict)[field];
  return (
    Array.isArray(candidate) && candidate.every((it) => typeof it === 'string')
  );
}

export function hydrationMetaReducer<T>(
  reducer: ActionReducer<T>,
): ActionReducer<T> {
  return (state, action) => {
    const next = reducer(state, action);
    if (action.type === INIT || action.type === UPDATE) {
      const stored = readStored();
      if (stored) {
        const merged = { ...(next as Dict) };
        for (const [key, isValid] of Object.entries(PERSISTED_SLICES)) {
          if (isValid(stored[key])) merged[key] = stored[key];
        }
        return merged as T;
      }
    }
    return next;
  };
}

export function persistenceMetaReducer<T>(
  reducer: ActionReducer<T>,
): ActionReducer<T> {
  return (state, action) => {
    const next = reducer(state, action);
    if (state) {
      const prev = state as Dict;
      const curr = next as Dict;
      if (PERSISTED_KEYS.some((key) => prev[key] !== curr[key])) {
        writeStored(pickPersisted(curr));
      }
    }
    return next;
  };
}
