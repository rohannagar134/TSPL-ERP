import * as XLSX from 'xlsx';
import { EmployeeRecord, FilterState, StoryNarrative } from '../types/hr';
import { computeKpis, computeScopeLabel } from './analytics';

export function normalizeKey(raw: string): string {
  return raw.trim().toLowerCase().replace(/[^a-z0-9]/g, '');
}

const COLUMN_ALIASES: Record<string, keyof EmployeeRecord> = {
  employeeid: 'Employee_ID',
  empid: 'Employee_ID',
  id: 'Employee_ID',
  department: 'Department',
  dept: 'Department',
  joblevel: 'Job_Level',
  level: 'Job_Level',
  location: 'Location',
  city: 'Location',
  gender: 'Gender',
  age: 'Age',
  tenureyears: 'Tenure_Years',
  tenure: 'Tenure_Years',
  annualctclakh: 'Annual_CTC_Lakh',
  annualctc: 'Annual_CTC_Lakh',
  ctc: 'Annual_CTC_Lakh',
  pay: 'Annual_CTC_Lakh',
  workmode: 'Work_Mode',
  commuteminutes: 'Commute_Minutes',
  commute: 'Commute_Minutes',
  overtime: 'Overtime',
  jobsatisfaction: 'Job_Satisfaction',
  worklifebalance: 'Work_Life_Balance',
  managerrating: 'Manager_Rating',
  performancerating: 'Performance_Rating',
  yearssincepromotion: 'Years_Since_Promotion',
  promotiongap: 'Years_Since_Promotion',
  traininghours: 'Training_Hours',
  attrition: 'Attrition',
  exitdate: 'Exit_Date',
  exittype: 'Exit_Type',
  exitreason: 'Exit_Reason',
};

const MONTH_MAP: Record<string, string> = {
  jan: '01',
  feb: '02',
  mar: '03',
  apr: '04',
  may: '05',
  jun: '06',
  jul: '07',
  aug: '08',
  sep: '09',
  oct: '10',
  nov: '11',
  dec: '12',
};

function parseNumber(val: unknown, fallback: number): number {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string') {
    const cleaned = val.replace(/[^0-9.-]/g, '');
    const parsed = Number(cleaned);
    if (Number.isFinite(parsed) && cleaned !== '') return parsed;
  }
  return fallback;
}

function parseYesNo(val: unknown): 'Yes' | 'No' {
  if (typeof val === 'boolean') return val ? 'Yes' : 'No';
  if (typeof val === 'number') return val === 1 ? 'Yes' : 'No';
  const s = String(val ?? '').trim().toLowerCase();
  if (s === 'yes' || s === 'y' || s === 'true' || s === '1' || s === 'exited' || s === 'left') {
    return 'Yes';
  }
  return 'No';
}

function parseExcelDate(val: unknown): string | null {
  if (val === null || val === undefined || val === '') return null;
  if (typeof val === 'number' && val > 20000 && val < 80000) {
    const utcDays = Math.floor(val - 25569);
    const d = new Date(utcDays * 86400 * 1000);
    if (!Number.isNaN(d.getTime())) {
      const y = d.getUTCFullYear();
      const m = String(d.getUTCMonth() + 1).padStart(2, '0');
      const day = String(d.getUTCDate()).padStart(2, '0');
      return `${y}-${m}-${day}`;
    }
  }
  if (val instanceof Date && !Number.isNaN(val.getTime())) {
    const y = val.getFullYear();
    const m = String(val.getMonth() + 1).padStart(2, '0');
    const day = String(val.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  const str = String(val).trim();
  if (!str || str.toLowerCase() === 'na' || str.toLowerCase() === 'n/a' || str === '-') {
    return null;
  }
  if (/^\d{4}-\d{2}-\d{2}/.test(str)) {
    return str.slice(0, 10);
  }
  const dmyMatch = str.match(/^(\d{1,2})[-/\s]([A-Za-z]{3,9})[-/\s](\d{2,4})$/);
  if (dmyMatch) {
    const day = dmyMatch[1].padStart(2, '0');
    const mon = MONTH_MAP[dmyMatch[2].slice(0, 3).toLowerCase()];
    const yr = dmyMatch[3].length === 2 ? `20${dmyMatch[3]}` : dmyMatch[3];
    if (mon) return `${yr}-${mon}-${day}`;
  }

  const parsed = new Date(str);
  if (!Number.isNaN(parsed.getTime())) {
    const y = parsed.getFullYear();
    const m = String(parsed.getMonth() + 1).padStart(2, '0');
    const day = String(parsed.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }
  return null;
}

function parseExitType(val: unknown, attrition: 'Yes' | 'No'): 'Voluntary' | 'Involuntary' | null {
  if (attrition === 'No') return null;
  const s = String(val ?? '').trim().toLowerCase();
  if (!s || s === 'na' || s === 'n/a' || s === '-') return 'Voluntary';
  if (s.includes('invol') || s.includes('term') || s.includes('layoff') || s.includes('restruct')) {
    return 'Involuntary';
  }
  return 'Voluntary';
}

export interface ParseDatasetResult {
  records: EmployeeRecord[];
  sheetName: string;
  dateRangeLabel: string;
  warnings: string[];
}

export function normalizeRawRowsToRecords(
  rawRows: Record<string, unknown>[],
  sourceLabel: string
): ParseDatasetResult {
  if (rawRows.length === 0) {
    throw new Error(`No employee records found in "${sourceLabel}".`);
  }

  const headerMap = new Map<string, keyof EmployeeRecord>();
  for (const row of rawRows.slice(0, 20)) {
    for (const rawKey of Object.keys(row)) {
      if (!headerMap.has(rawKey)) {
        const mapped = COLUMN_ALIASES[normalizeKey(rawKey)];
        if (mapped) headerMap.set(rawKey, mapped);
      }
    }
  }

  if (!Array.from(headerMap.values()).includes('Attrition')) {
    throw new Error(
      `"${sourceLabel}" is missing an "Attrition" field. Expected columns like Employee_ID, Department, Job_Level, Location, and Attrition.`
    );
  }

  const records: EmployeeRecord[] = rawRows
    .filter((row) => {
      if (!row || typeof row !== 'object') return false;
      const empIdVal = Object.entries(row).find(
        ([k]) => headerMap.get(k) === 'Employee_ID'
      )?.[1];
      const deptVal = Object.entries(row).find(
        ([k]) => headerMap.get(k) === 'Department'
      )?.[1];
      const attVal = Object.entries(row).find(
        ([k]) => headerMap.get(k) === 'Attrition'
      )?.[1];
      return Boolean(
        String(empIdVal ?? '').trim() ||
          String(deptVal ?? '').trim() ||
          String(attVal ?? '').trim()
      );
    })
    .map((row, index) => {
      const mappedObj: Partial<Record<keyof EmployeeRecord, unknown>> = {};
      for (const [rawKey, targetField] of headerMap.entries()) {
        if (row[rawKey] !== undefined) {
          mappedObj[targetField] = row[rawKey];
        }
      }

      const Attrition = parseYesNo(mappedObj.Attrition);
      const Exit_Date = Attrition === 'Yes' ? parseExcelDate(mappedObj.Exit_Date) : null;
      const Exit_Type = parseExitType(mappedObj.Exit_Type, Attrition);
      const rawReason = String(mappedObj.Exit_Reason ?? '').trim();
      const Exit_Reason =
        Attrition === 'Yes'
          ? rawReason && rawReason.toLowerCase() !== 'na' && rawReason !== '-'
            ? rawReason
            : 'Not Specified'
          : null;

      return {
        Employee_ID: String(
          mappedObj.Employee_ID || `EMP${String(index + 1).padStart(4, '0')}`
        ).trim(),
        Department: String(mappedObj.Department || 'General').trim(),
        Job_Level: String(mappedObj.Job_Level || 'Standard').trim(),
        Location: String(mappedObj.Location || 'Headquarters').trim(),
        Gender: String(mappedObj.Gender || 'Unspecified').trim(),
        Age: parseNumber(mappedObj.Age, 30),
        Tenure_Years: Number(parseNumber(mappedObj.Tenure_Years, 2).toFixed(1)),
        Annual_CTC_Lakh: Number(parseNumber(mappedObj.Annual_CTC_Lakh, 12).toFixed(2)),
        Work_Mode: String(mappedObj.Work_Mode || 'Hybrid').trim(),
        Commute_Minutes: Math.round(parseNumber(mappedObj.Commute_Minutes, 30)),
        Overtime: parseYesNo(mappedObj.Overtime),
        Job_Satisfaction: Math.round(parseNumber(mappedObj.Job_Satisfaction, 3)),
        Work_Life_Balance: Math.round(parseNumber(mappedObj.Work_Life_Balance, 3)),
        Manager_Rating: Math.round(parseNumber(mappedObj.Manager_Rating, 3)),
        Performance_Rating: Math.round(parseNumber(mappedObj.Performance_Rating, 3)),
        Years_Since_Promotion: Number(
          parseNumber(mappedObj.Years_Since_Promotion, 1).toFixed(1)
        ),
        Training_Hours: Math.round(parseNumber(mappedObj.Training_Hours, 20)),
        Attrition,
        Exit_Date,
        Exit_Type,
        Exit_Reason,
      };
    });

  const dates = records
    .map((r) => r.Exit_Date)
    .filter((d): d is string => Boolean(d))
    .sort();
  const dateRangeLabel =
    dates.length > 0 ? `${dates[0]} to ${dates[dates.length - 1]}` : '1 Apr 2025 – 31 Mar 2026';

  const warnings: string[] = [];
  if (headerMap.size < 10) {
    warnings.push(
      `Mapped ${headerMap.size} columns from "${sourceLabel}"; missing optional fields defaulted cleanly.`
    );
  }

  return { records, sheetName: sourceLabel, dateRangeLabel, warnings };
}

export function parseHrDatasetBuffer(buffer: ArrayBuffer, fileName: string): ParseDatasetResult {
  const workbook = XLSX.read(buffer, { type: 'array', cellDates: true });

  const orderedSheetNames = [...workbook.SheetNames].sort((a, b) => {
    const aIsEmp = normalizeKey(a) === 'employeedata' ? 0 : 1;
    const bIsEmp = normalizeKey(b) === 'employeedata' ? 0 : 1;
    return aIsEmp - bIsEmp;
  });

  let chosenSheetName = orderedSheetNames[0];
  let rawRows: Record<string, unknown>[] = [];

  for (const sheetName of orderedSheetNames) {
    const sheet = workbook.Sheets[sheetName];
    const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' });
    if (rows.length === 0) continue;
    const keys = Object.keys(rows[0]).map(normalizeKey);
    if (keys.includes('attrition') && (keys.includes('department') || keys.includes('employeeid'))) {
      chosenSheetName = sheetName;
      rawRows = rows;
      break;
    }
    if (rawRows.length === 0 && rows.length > 5) {
      chosenSheetName = sheetName;
      rawRows = rows;
    }
  }

  if (rawRows.length === 0) {
    throw new Error(
      `No employee rows found in "${fileName}". Please ensure the sheet contains headers and records.`
    );
  }

  return normalizeRawRowsToRecords(rawRows, chosenSheetName);
}

export async function parseHrDatasetFile(file: File): Promise<ParseDatasetResult> {
  const buffer = await file.arrayBuffer();
  return parseHrDatasetBuffer(buffer, file.name);
}

export function exportRecordsToXlsx(records: EmployeeRecord[], fileName: string): void {
  const rows = records.map((r) => ({
    ...r,
    Exit_Date: r.Exit_Date ?? '',
    Exit_Type: r.Exit_Type ?? '',
    Exit_Reason: r.Exit_Reason ?? '',
  }));
  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Employee_Data');
  XLSX.writeFile(wb, fileName);
}

export function exportRecordsToCsv(records: EmployeeRecord[], fileName: string): void {
  const rows = records.map((r) => ({
    ...r,
    Exit_Date: r.Exit_Date ?? '',
    Exit_Type: r.Exit_Type ?? '',
    Exit_Reason: r.Exit_Reason ?? '',
  }));
  const ws = XLSX.utils.json_to_sheet(rows);
  const csv = XLSX.utils.sheet_to_csv(ws);
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.click();
  URL.revokeObjectURL(url);
}

export function exportStoryBriefTxt(
  filtered: EmployeeRecord[],
  allRecords: EmployeeRecord[],
  filters: FilterState,
  story: StoryNarrative,
  dateRangeLabel: string
): void {
  const kpis = computeKpis(filtered, allRecords, filters.exitTypeScope);
  const scopeLabel = computeScopeLabel(filters);

  const lines = [
    'ATTRITIONLENS: HR ATTRITION STORY BRIEF',
    '======================================',
    'Submitted by: Rohan Nagar | Roll No.: M24BBAU0134 | Programme: BBA, Semester 5',
    'Course: MBBA 3070L (Business Storytelling) | Faculty: Dr. Saumendra Mohanty',
    `Selection: ${scopeLabel}`,
    `Period: ${dateRangeLabel}`,
    `Headcount: ${kpis.headcount} | Exits: ${kpis.exits} | Attrition Rate: ${kpis.attritionRate}% | Voluntary Share: ${kpis.voluntarySharePct}% | Avg Leaver Tenure: ${kpis.avgTenureLeavers} yrs`,
    '',
    'HEADLINE FINDING',
    story.headline,
    '',
    'CONTEXT',
    story.context,
    '',
    'INSIGHT',
    story.insight,
    '',
    'RECOMMENDED ACTIONS',
    ...story.actions.map(
      (a) =>
        `- [${a.priority} | ${a.timeframe}] ${a.actionTitle}\n  Why: ${a.rationale}\n  Measure of Success: ${a.successMetric}`
    ),
    '',
    'CORE BUSINESS QUESTIONS',
    ...story.businessQuestions.map((bq) => `${bq.question}\n${bq.answer}\n`),
  ];

  const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'AttritionLens_Executive_Story_Brief.txt';
  a.click();
  URL.revokeObjectURL(url);
}
