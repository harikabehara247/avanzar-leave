/**
 * Safe versioned localStorage wrapper. This build holds sample records only;
 * the production build replaces it with the server API behind the same repositories.
 */

export const SCHEMA_VERSION = 4;
const PREFIX = 'avanzar_sample_v4_';

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem' | 'key'> & { readonly length: number };

/** Used when the browser blocks saved data (some private windows): the app still works until the page closes. */
function createMemoryStore(): Store {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => void map.set(k, v),
    removeItem: (k) => void map.delete(k),
    key: (i) => [...map.keys()][i] ?? null,
  };
}

const store: Store = (() => {
  try {
    const probe = `${PREFIX}probe`;
    window.localStorage.setItem(probe, '1');
    window.localStorage.removeItem(probe);
    return window.localStorage;
  } catch {
    return createMemoryStore();
  }
})();

export interface ScopedStorageKeys {
  schemaVersion: string;
  roles: string;
  employees: string;
  sessions: string;
  approvals: string;
  notifications: string;
  audit: string;
  portalSettings: string;
  leaveRequests: string;
  leaveTypeConfigs: string;
  holidayLists: string;
  policyVersions: string;
  openingBalances: string;
  confirmations: string;
  attendanceRecords: string;
  attendancePolicies: string;
  attendanceCorrections: string;
  tasks: string;
  documents: string;
  profileChangeRequests: string;
  payrollAdjustments: string;
  payrollReviews: string;
  attendanceFilledThrough: string;
  historicalArchive: string;
}

export function getStorageKeys(): ScopedStorageKeys {
  const prefix = PREFIX;
  return {
    schemaVersion: `${prefix}schema_version`,
    roles: `${prefix}roles`,
    employees: `${prefix}employees`,
    sessions: `${prefix}signed_in`,
    approvals: `${prefix}approvals`,
    notifications: `${prefix}notifications`,
    audit: `${prefix}audit`,
    portalSettings: `${prefix}portal_settings`,
    leaveRequests: `${prefix}leave_requests`,
    leaveTypeConfigs: `${prefix}leave_type_configs`,
    holidayLists: `${prefix}holiday_lists`,
    policyVersions: `${prefix}policy_versions`,
    openingBalances: `${prefix}opening_balances`,
    confirmations: `${prefix}confirmations`,
    attendanceRecords: `${prefix}attendance_records`,
    attendancePolicies: `${prefix}attendance_policies`,
    attendanceCorrections: `${prefix}attendance_corrections`,
    tasks: `${prefix}tasks`,
    documents: `${prefix}documents`,
    profileChangeRequests: `${prefix}profile_change_requests`,
    payrollAdjustments: `${prefix}payroll_adjustments`,
    payrollReviews: `${prefix}payroll_reviews`,
    attendanceFilledThrough: `${prefix}attendance_filled_through`,
    historicalArchive: `${prefix}historical_archive`,
  };
}

/** Removes records saved by earlier versions of the prototype. */
export function clearOldSchemaVersions(): void {
  try {
    const stale: string[] = [];
    for (let i = 0; i < store.length; i++) {
      const k = store.key(i);
      if (k && k.startsWith('avanzar_') && !k.startsWith(PREFIX)) stale.push(k);
    }
    stale.forEach((k) => store.removeItem(k));
  } catch {
    // ignore in non-browser environments
  }
}

export function readStorage<T>(key: string, fallback: T): T {
  try {
    const raw = store.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function writeStorage<T>(key: string, value: T): void {
  try {
    store.setItem(key, JSON.stringify(value));
  } catch (err) {
    console.error('Failed to write localStorage key:', key, err);
  }
}

export function clearAppStorage(): void {
  Object.values(getStorageKeys()).forEach((key) => {
    try {
      store.removeItem(key);
    } catch {
      // ignore
    }
  });
}

export function createId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}
