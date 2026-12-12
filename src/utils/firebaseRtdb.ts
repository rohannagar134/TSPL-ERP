import { EmployeeRecord } from '../types/hr';
import { normalizeKey, normalizeRawRowsToRecords, ParseDatasetResult } from './excelParser';

export const DEFAULT_RTDB_BASE_URL = 'https://tspl-erp-56e82-default-rtdb.firebaseio.com';
export const DEFAULT_RTDB_NODE = 'Employee_Data';

function cleanBaseUrl(url: string): string {
  return url.trim().replace(/\/+$/, '');
}

function cleanNodePath(node: string): string {
  return node.trim().replace(/^\/+|\/+$/g, '').replace(/\.json$/i, '');
}

function looksLikeEmployeeRow(item: unknown): item is Record<string, unknown> {
  if (!item || typeof item !== 'object' || Array.isArray(item)) return false;
  const keys = Object.keys(item).map(normalizeKey);
  return (
    keys.includes('attrition') ||
    keys.includes('employeeid') ||
    (keys.includes('department') && keys.includes('joblevel'))
  );
}

function extractRowsFromRtdbPayload(
  payload: unknown,
  fallbackLabel: string
): { rows: Record<string, unknown>[]; nodeLabel: string } | null {
  if (!payload) return null;

  if (Array.isArray(payload)) {
    const valid = payload.filter(looksLikeEmployeeRow);
    if (valid.length > 0) return { rows: valid, nodeLabel: fallbackLabel };
    return null;
  }

  if (typeof payload === 'object') {
    const obj = payload as Record<string, unknown>;
    const values = Object.values(obj);

    // Case 1: Object of employee records keyed by Employee_ID or push ID
    const directRows = values.filter(looksLikeEmployeeRow);
    if (directRows.length >= 2 || (directRows.length === 1 && values.length === 1)) {
      return { rows: directRows, nodeLabel: fallbackLabel };
    }

    // Case 2: Nested container key like { Employee_Data: [...], ... }
    const preferredKeys = [
      'Employee_Data',
      'employee_data',
      'hr_attrition',
      'employees',
      'dataset',
      'data',
    ];
    for (const k of preferredKeys) {
      if (obj[k] !== undefined) {
        const nested = extractRowsFromRtdbPayload(obj[k], k);
        if (nested) return nested;
      }
    }

    for (const [k, v] of Object.entries(obj)) {
      const nested = extractRowsFromRtdbPayload(v, k);
      if (nested) return nested;
    }
  }

  return null;
}

export type RtdbFetchResult =
  | { ok: true; data: ParseDatasetResult; resolvedUrl: string }
  | {
      ok: false;
      reason: 'permission_denied' | 'empty' | 'invalid_format' | 'network';
      message: string;
      resolvedUrl: string;
    };

export async function fetchFromFirebaseRtdb(
  baseUrl: string = DEFAULT_RTDB_BASE_URL,
  preferredNode: string = ''
): Promise<RtdbFetchResult> {
  const base = cleanBaseUrl(baseUrl);
  const customNode = cleanNodePath(preferredNode);

  const candidatePaths = customNode
    ? [customNode]
    : ['', 'Employee_Data', 'employee_data', 'hr_attrition', 'employees', 'dataset', 'data'];

  let sawPermissionDenied = false;
  let lastUrl = `${base}/.json`;

  for (const node of candidatePaths) {
    const url = node ? `${base}/${node}.json` : `${base}/.json`;
    lastUrl = url;
    try {
      const res = await fetch(url, { cache: 'no-store' });
      const payload = await res.json().catch(() => null);

      if (
        res.status === 401 ||
        res.status === 403 ||
        (payload && typeof payload === 'object' && 'error' in payload && String((payload as { error?: string }).error).toLowerCase().includes('permission denied'))
      ) {
        sawPermissionDenied = true;
        continue;
      }

      if (!res.ok) {
        continue;
      }

      if (payload === null) {
        continue;
      }

      const extracted = extractRowsFromRtdbPayload(payload, node || 'root');
      if (!extracted) {
        return {
          ok: false,
          reason: 'invalid_format',
          message: `Connected to ${url}, but no HR Attrition employee rows (with Department/Attrition columns) were found.`,
          resolvedUrl: url,
        };
      }

      const parsed = normalizeRawRowsToRecords(extracted.rows, `RTDB/${extracted.nodeLabel}`);
      return { ok: true, data: parsed, resolvedUrl: url };
    } catch {
      // Try next candidate
    }
  }

  if (sawPermissionDenied) {
    return {
      ok: false,
      reason: 'permission_denied',
      message: `Firebase Realtime Database (${base}) returned "Permission denied". Enable public read rules (".read": true) on your dataset node in Firebase Console > Realtime Database > Rules, then click Retry Firebase.`,
      resolvedUrl: lastUrl,
    };
  }

  return {
    ok: false,
    reason: 'empty',
    message: `No employee records found at ${lastUrl}. Upload HR_Attrition_Dataset.xlsx and push it to Firebase RTDB, or verify your node path.`,
    resolvedUrl: lastUrl,
  };
}

export async function pushDatasetToFirebaseRtdb(
  records: EmployeeRecord[],
  baseUrl: string = DEFAULT_RTDB_BASE_URL,
  nodePath: string = DEFAULT_RTDB_NODE
): Promise<{ ok: true; url: string; count: number } | { ok: false; message: string }> {
  const base = cleanBaseUrl(baseUrl);
  const node = cleanNodePath(nodePath) || DEFAULT_RTDB_NODE;
  const targetUrl = `${base}/${node}.json`;

  try {
    const payload = records.map((r) => ({
      ...r,
      Exit_Date: r.Exit_Date ?? '',
      Exit_Type: r.Exit_Type ?? '',
      Exit_Reason: r.Exit_Reason ?? '',
    }));

    const res = await fetch(targetUrl, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

    const data = await res.json().catch(() => null);
    if (!res.ok) {
      const errMsg =
        data && typeof data === 'object' && 'error' in data
          ? String((data as { error?: string }).error)
          : `HTTP ${res.status}`;
      return {
        ok: false,
        message: `Firebase RTDB rejected write to ${targetUrl}: ${errMsg}`,
      };
    }

    return { ok: true, url: targetUrl, count: records.length };
  } catch (err) {
    return {
      ok: false,
      message:
        err instanceof Error
          ? `Network error writing to Firebase RTDB: ${err.message}`
          : 'Network error writing to Firebase RTDB.',
    };
  }
}
