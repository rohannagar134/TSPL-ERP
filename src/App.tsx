import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Clock,
  RotateCcw,
  TrendingUp,
  Upload,
  UserMinus,
  Users,
} from 'lucide-react';
import { AttritionCharts } from './components/AttritionCharts';
import { DataExportDesk } from './components/DataExportDesk';
import { DecisionsTriagePanel } from './components/DecisionsTriagePanel';
import { StoryDesk } from './components/StoryDesk';
import { DEFAULT_HR_DATASET } from './data/defaultDataset';
import {
  DatasetMeta,
  EmployeeRecord,
  ExitTypeScopeFilter,
  FilterState,
  PerformanceTierFilter,
} from './types/hr';
import {
  buildCohortTriagePayload,
  computeKpis,
  computeScopeLabel,
  filterEmployees,
  generateStoryNarrative,
} from './utils/analytics';
import { parseHrDatasetBuffer, parseHrDatasetFile } from './utils/excelParser';
import {
  DEFAULT_RTDB_BASE_URL,
  DEFAULT_RTDB_NODE,
  fetchFromFirebaseRtdb,
  pushDatasetToFirebaseRtdb,
} from './utils/firebaseRtdb';

const INITIAL_FILTERS: FilterState = {
  department: 'All',
  jobLevel: 'All',
  location: 'All',
  workMode: 'All',
  performanceTier: 'All',
  exitTypeScope: 'All',
};

const INITIAL_META: DatasetMeta = {
  fileName: 'tspl-erp-56e82-default-rtdb.firebaseio.com',
  sourceType: 'firebase',
  sheetName: 'Employee_Data',
  totalRecords: DEFAULT_HR_DATASET.length,
  dateRangeLabel: '1 Apr 2025 – 31 Mar 2026',
  loadedAt: 'Connecting Firebase...',
};

export default function App() {
  const [records, setRecords] = useState<EmployeeRecord[]>(DEFAULT_HR_DATASET);
  const [datasetMeta, setDatasetMeta] = useState<DatasetMeta>(INITIAL_META);
  const [filters, setFilters] = useState<FilterState>(INITIAL_FILTERS);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploadNotice, setUploadNotice] = useState<string | null>(null);
  const [rtdbNotice, setRtdbNotice] = useState<string | null>(null);
  const [rtdbBaseUrl, setRtdbBaseUrl] = useState<string>(DEFAULT_RTDB_BASE_URL);
  const [rtdbNode, setRtdbNode] = useState<string>(DEFAULT_RTDB_NODE);
  const [isSyncingRtdb, setIsSyncingRtdb] = useState<boolean>(false);
  const [isUploading, setIsUploading] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  async function loadRepositoryWorkbook() {
    const candidates = ['/data/HR_Attrition_Dataset.xlsx', '/HR_Attrition_Dataset.xlsx'];
    for (const url of candidates) {
      try {
        const res = await fetch(url, { cache: 'no-store' });
        if (!res.ok) continue;
        const contentType = res.headers.get('content-type') || '';
        if (contentType.includes('text/html')) continue;
        const buffer = await res.arrayBuffer();
        const parsed = parseHrDatasetBuffer(buffer, 'HR_Attrition_Dataset.xlsx');
        setRecords(parsed.records);
        setDatasetMeta({
          fileName: `HR_Attrition_Dataset.xlsx (${parsed.sheetName})`,
          sourceType: 'xlsx',
          sheetName: parsed.sheetName,
          totalRecords: parsed.records.length,
          dateRangeLabel: parsed.dateRangeLabel,
          loadedAt: 'Excel Fallback',
        });
        return;
      } catch {
        // Try next candidate path
      }
    }
    setDatasetMeta({
      fileName: 'HR_Attrition_Dataset.xlsx (Built-in)',
      sourceType: 'builtin',
      sheetName: 'Employee_Data',
      totalRecords: DEFAULT_HR_DATASET.length,
      dateRangeLabel: '1 Apr 2025 – 31 Mar 2026',
      loadedAt: 'Built-in Fallback',
    });
  }

  async function loadFromFirebase(customBase?: string, customNode?: string) {
    const base = customBase ?? rtdbBaseUrl;
    const node = customNode ?? rtdbNode;
    setIsSyncingRtdb(true);
    const result = await fetchFromFirebaseRtdb(base, node);
    setIsSyncingRtdb(false);

    if (result.ok) {
      setRecords(result.data.records);
      setDatasetMeta({
        fileName: `Firebase RTDB (${result.data.sheetName})`,
        sourceType: 'firebase',
        sheetName: result.data.sheetName,
        totalRecords: result.data.records.length,
        dateRangeLabel: result.data.dateRangeLabel,
        loadedAt: 'Live Firebase',
      });
      setRtdbNotice(null);
      return { ok: true as const, count: result.data.records.length, url: result.resolvedUrl };
    }

    setRtdbNotice(result.message);
    return { ok: false as const, message: result.message };
  }

  async function pushCurrentToFirebase(customBase?: string, customNode?: string) {
    const base = customBase ?? rtdbBaseUrl;
    const node = customNode ?? rtdbNode;
    setIsSyncingRtdb(true);
    const res = await pushDatasetToFirebaseRtdb(records, base, node);
    setIsSyncingRtdb(false);
    if (res.ok) {
      setRtdbNotice(null);
      setDatasetMeta((prev) => ({
        ...prev,
        fileName: `Firebase RTDB (${node || 'Employee_Data'})`,
        sourceType: 'firebase',
        loadedAt: 'Synced to Firebase',
      }));
    }
    return res;
  }

  useEffect(() => {
    let active = true;
    (async () => {
      const rtdbRes = await fetchFromFirebaseRtdb(DEFAULT_RTDB_BASE_URL, '');
      if (!active) return;
      if (rtdbRes.ok) {
        setRecords(rtdbRes.data.records);
        setDatasetMeta({
          fileName: `Firebase RTDB (${rtdbRes.data.sheetName})`,
          sourceType: 'firebase',
          sheetName: rtdbRes.data.sheetName,
          totalRecords: rtdbRes.data.records.length,
          dateRangeLabel: rtdbRes.data.dateRangeLabel,
          loadedAt: 'Live Firebase',
        });
        setRtdbNotice(null);
      } else {
        setRtdbNotice(rtdbRes.message);
        await loadRepositoryWorkbook();
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const filterOptions = useMemo(() => {
    const depts = Array.from(new Set(records.map((r) => r.Department))).sort();
    const levels = Array.from(new Set(records.map((r) => r.Job_Level))).sort();
    const locations = Array.from(new Set(records.map((r) => r.Location))).sort();
    const workModes = Array.from(new Set(records.map((r) => r.Work_Mode))).sort();
    return { depts, levels, locations, workModes };
  }, [records]);

  const filtered = useMemo(() => filterEmployees(records, filters), [records, filters]);

  const kpis = useMemo(
    () => computeKpis(filtered, records, filters.exitTypeScope),
    [filtered, records, filters.exitTypeScope]
  );

  const scopeLabel = useMemo(() => computeScopeLabel(filters), [filters]);

  const story = useMemo(
    () => generateStoryNarrative(filtered, records, filters, datasetMeta.dateRangeLabel),
    [filtered, records, filters, datasetMeta.dateRangeLabel]
  );

  const cohortPayload = useMemo(
    () => buildCohortTriagePayload(filtered, filters),
    [filtered, filters]
  );

  const hasActiveFilter =
    filters.department !== 'All' ||
    filters.jobLevel !== 'All' ||
    filters.location !== 'All' ||
    filters.workMode !== 'All' ||
    filters.performanceTier !== 'All' ||
    filters.exitTypeScope !== 'All';

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsUploading(true);
    setUploadError(null);
    setUploadNotice(null);
    try {
      const parsed = await parseHrDatasetFile(file);
      setRecords(parsed.records);
      setDatasetMeta({
        fileName: `${file.name} (${parsed.sheetName})`,
        sourceType: 'uploaded',
        sheetName: parsed.sheetName,
        totalRecords: parsed.records.length,
        dateRangeLabel: parsed.dateRangeLabel,
        loadedAt: new Date().toLocaleTimeString(),
      });
      setFilters(INITIAL_FILTERS);
      if (parsed.warnings.length > 0) {
        setUploadNotice(parsed.warnings.join(' '));
      } else {
        setUploadNotice(
          `Loaded ${parsed.records.length.toLocaleString()} employee records from ${file.name} (${parsed.sheetName}).`
        );
      }
    } catch (err) {
      setUploadError(
        err instanceof Error ? err.message : 'Unable to parse the selected Excel/CSV file.'
      );
    } finally {
      setIsUploading(false);
      e.target.value = '';
    }
  }

  async function resetToRepositoryExcel() {
    setFilters(INITIAL_FILTERS);
    setUploadError(null);
    setUploadNotice(null);
    await loadRepositoryWorkbook();
  }

  const deltaBaseline = Number((kpis.attritionRate - kpis.baselineAttritionRate).toFixed(1));

  return (
    <div className="min-h-screen bg-[#F6F8FB] text-slate-900 flex flex-col">
      {/* Hidden Excel/CSV File Input */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".xlsx,.xls,.csv"
        onChange={handleFileChange}
        className="hidden"
        aria-label="Upload HR Attrition Excel or CSV dataset"
      />

      {/* Strict 3-Zone Top Bar */}
      <header className="bg-white/95 backdrop-blur-sm border-b border-slate-200/90 sticky top-0 z-30 no-print">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
          <a
            href="#top"
            className="text-lg font-display font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            AttritionLens
          </a>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600">
            <a
              href="#story"
              className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 py-1 border-b-2 border-transparent hover:border-slate-900"
            >
              Story Brief
            </a>
            <a
              href="#analytics"
              className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 py-1 border-b-2 border-transparent hover:border-slate-900"
            >
              Analytics
            </a>
            <a
              href="#triage"
              className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 py-1 border-b-2 border-transparent hover:border-slate-900"
            >
              Policy Triage
            </a>
            <a
              href="#export"
              className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 py-1 border-b-2 border-transparent hover:border-slate-900"
            >
              Data &amp; Export
            </a>
          </nav>

          <div className="shrink-0">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={isUploading}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-blue-700 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer shadow-xs"
            >
              <Upload className="w-3.5 h-3.5" />
              {isUploading ? 'Parsing...' : 'Upload Dataset'}
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Canvas */}
      <main id="top" className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-7 space-y-8">
        {/* Author & Course Masthead Strip */}
        <section className="space-y-5">
          <div className="bg-slate-900 text-slate-100 rounded-xl px-5 py-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 shadow-xs print:bg-white print:text-slate-900 print:border print:border-slate-300">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs sm:text-[13px] tracking-wide text-slate-300 print:text-slate-700">
              <span className="font-semibold text-white print:text-slate-900">Rohan Nagar</span>
              <span aria-hidden="true" className="text-slate-600 print:text-slate-400">·</span>
              <span>
                Roll No.{' '}
                <span className="font-mono tabular-nums font-medium text-white print:text-slate-900">
                  M24BBAU0134
                </span>
              </span>
              <span aria-hidden="true" className="text-slate-600 print:text-slate-400">·</span>
              <span>BBA, Semester 5</span>
            </div>

            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs sm:text-[13px] tracking-wide text-slate-300 print:text-slate-700">
              <span>
                Course:{' '}
                <span className="font-mono tabular-nums font-medium text-white print:text-slate-900">
                  MBBA 3070L
                </span>{' '}
                — Business Storytelling
              </span>
              <span aria-hidden="true" className="text-slate-600 print:text-slate-400">·</span>
              <span>
                Faculty:{' '}
                <span className="font-medium text-white print:text-slate-900">
                  Dr. Saumendra Mohanty
                </span>
              </span>
            </div>
          </div>

          {/* Desk Title & Inline Unboxed Dataset Metadata */}
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pt-1">
            <div className="space-y-1.5">
              <h1 className="text-2xl sm:text-[2.1rem] font-display font-bold tracking-tight text-slate-900 leading-tight">
                HR Attrition Story Desk
              </h1>
              <p className="text-sm sm:text-[15px] text-slate-600 max-w-2xl leading-relaxed">
                Interactive workforce exit storytelling for HR leadership: who is leaving, from where, why, and what to do first.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-500">
              <span className="font-medium text-slate-800">{datasetMeta.fileName}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                {datasetMeta.totalRecords.toLocaleString()} records
              </span>
              <span aria-hidden="true">·</span>
              <span>{datasetMeta.dateRangeLabel}</span>
              <span aria-hidden="true">·</span>
              <span>{datasetMeta.loadedAt}</span>
              {datasetMeta.sourceType === 'uploaded' && (
                <>
                  <span aria-hidden="true">·</span>
                  <button
                    type="button"
                    onClick={resetToRepositoryExcel}
                    className="text-blue-700 hover:underline font-medium cursor-pointer"
                  >
                    Restore Repository XLSX
                  </button>
                </>
              )}
            </div>
          </div>

          {uploadError && (
            <div className="p-3.5 bg-rose-50 border border-rose-200 rounded-lg flex items-start gap-2.5 text-xs text-rose-800 no-print">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
              <div>
                <p className="font-semibold">Dataset Upload Failed</p>
                <p className="mt-0.5">{uploadError}</p>
              </div>
            </div>
          )}

          {rtdbNotice && (
            <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-amber-900 no-print">
              <div className="space-y-0.5">
                <p className="font-semibold">Firebase RTDB Waiting for Access or Data (Showing Active Workbook Meanwhile)</p>
                <p>{rtdbNotice}</p>
              </div>
              <div className="flex items-center gap-3 shrink-0">
                <button
                  type="button"
                  onClick={() => void loadFromFirebase()}
                  disabled={isSyncingRtdb}
                  className="px-3 py-1.5 font-semibold text-amber-950 bg-amber-100 hover:bg-amber-200 rounded-md transition-colors cursor-pointer"
                >
                  {isSyncingRtdb ? 'Checking...' : 'Retry Firebase'}
                </button>
                <button
                  type="button"
                  onClick={() => setRtdbNotice(null)}
                  className="text-amber-800 hover:underline font-medium cursor-pointer"
                >
                  Dismiss
                </button>
              </div>
            </div>
          )}

          {uploadNotice && (
            <div className="p-3 bg-blue-50 border border-blue-200 rounded-lg flex items-center justify-between gap-3 text-xs text-blue-900 no-print">
              <span>{uploadNotice}</span>
              <button
                type="button"
                onClick={() => setUploadNotice(null)}
                className="text-blue-700 font-medium hover:underline shrink-0 cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          )}

          {/* Interactive Filter Toolbar */}
          <div className="bg-white border border-slate-200/90 rounded-xl p-4 sm:p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)] no-print">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3.5 items-end">
              <label className="block text-xs">
                <span className="block font-medium text-slate-600 mb-1.5">Department</span>
                <select
                  value={filters.department}
                  onChange={(e) =>
                    setFilters((prev) => ({ ...prev, department: e.target.value }))
                  }
                  className="w-full px-3 py-2 text-xs font-medium text-slate-900 bg-slate-50/80 border border-slate-300 rounded-lg hover:border-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:bg-white transition-colors"
                >
                  <option value="All">All Departments</option>
                  {filterOptions.depts.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block text-xs">
                <span className="block font-medium text-slate-600 mb-1.5">Job Level</span>
                <select
                  value={filters.jobLevel}
                  onChange={(e) =>
                    setFilters((prev) => ({ ...prev, jobLevel: e.target.value }))
                  }
                  className="w-full px-3 py-2 text-xs font-medium text-slate-900 bg-slate-50/80 border border-slate-300 rounded-lg hover:border-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:bg-white transition-colors"
                >
                  <option value="All">All Job Levels</option>
                  {filterOptions.levels.map((l) => (
                    <option key={l} value={l}>
                      {l}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block text-xs">
                <span className="block font-medium text-slate-600 mb-1.5">Location</span>
                <select
                  value={filters.location}
                  onChange={(e) =>
                    setFilters((prev) => ({ ...prev, location: e.target.value }))
                  }
                  className="w-full px-3 py-2 text-xs font-medium text-slate-900 bg-slate-50/80 border border-slate-300 rounded-lg hover:border-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:bg-white transition-colors"
                >
                  <option value="All">All Locations</option>
                  {filterOptions.locations.map((loc) => (
                    <option key={loc} value={loc}>
                      {loc}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block text-xs">
                <span className="block font-medium text-slate-600 mb-1.5">Work Mode</span>
                <select
                  value={filters.workMode}
                  onChange={(e) =>
                    setFilters((prev) => ({ ...prev, workMode: e.target.value }))
                  }
                  className="w-full px-3 py-2 text-xs font-medium text-slate-900 bg-slate-50/80 border border-slate-300 rounded-lg hover:border-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:bg-white transition-colors"
                >
                  <option value="All">All Modes</option>
                  {filterOptions.workModes.map((wm) => (
                    <option key={wm} value={wm}>
                      {wm}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block text-xs">
                <span className="block font-medium text-slate-600 mb-1.5">Performance</span>
                <select
                  value={filters.performanceTier}
                  onChange={(e) =>
                    setFilters((prev) => ({
                      ...prev,
                      performanceTier: e.target.value as PerformanceTierFilter,
                    }))
                  }
                  className="w-full px-3 py-2 text-xs font-medium text-slate-900 bg-slate-50/80 border border-slate-300 rounded-lg hover:border-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:bg-white transition-colors"
                >
                  <option value="All">All Ratings (1–5)</option>
                  <option value="Strong (4-5)">Strong Performers (4–5)</option>
                  <option value="Core (3)">Core Performers (3)</option>
                  <option value="Developing (1-2)">Developing (1–2)</option>
                </select>
              </label>

              <div className="flex flex-col gap-1.5">
                <span className="block text-xs font-medium text-slate-600">Exit Scope</span>
                <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                  {(['All', 'Voluntary', 'Involuntary'] as ExitTypeScopeFilter[]).map((scope) => (
                    <button
                      key={scope}
                      type="button"
                      onClick={() =>
                        setFilters((prev) => ({ ...prev, exitTypeScope: scope }))
                      }
                      className={`flex-1 px-2 py-1.5 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                        filters.exitTypeScope === scope
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {scope === 'All' ? 'All' : scope === 'Voluntary' ? 'Vol' : 'Invol'}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {hasActiveFilter && (
              <div className="mt-3.5 pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="text-slate-600">
                  Active filter: <strong className="text-slate-900">{scopeLabel}</strong>
                </span>
                <button
                  type="button"
                  onClick={() => setFilters(INITIAL_FILTERS)}
                  className="inline-flex items-center gap-1.5 text-blue-700 hover:text-blue-900 font-medium cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Reset All Filters
                </button>
              </div>
            )}
          </div>

          {/* Full-Width 4-Column KPI Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white border border-slate-200/90 hover:border-slate-300 transition-colors rounded-xl p-5 sm:p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04)] print-break-inside-avoid">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-medium text-slate-500">Headcount</p>
                <Users className="w-4 h-4 text-slate-400" aria-hidden="true" />
              </div>
              <p className="text-3xl font-mono font-bold tabular-nums text-slate-900 mt-2">
                {kpis.headcount.toLocaleString()}
              </p>
              <p className="text-xs text-slate-500 mt-2.5 font-mono tabular-nums">
                {kpis.activeCount.toLocaleString()} active · {kpis.exits.toLocaleString()} exited
              </p>
            </div>

            <div className="bg-white border border-slate-200/90 hover:border-slate-300 transition-colors rounded-xl p-5 sm:p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04)] print-break-inside-avoid">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-medium text-slate-500">Total Exits</p>
                <UserMinus className="w-4 h-4 text-blue-600" aria-hidden="true" />
              </div>
              <p className="text-3xl font-mono font-bold tabular-nums text-slate-900 mt-2">
                {kpis.exits.toLocaleString()}
              </p>
              <p className="text-xs text-slate-600 mt-2.5 font-mono tabular-nums">
                <span className="font-semibold text-blue-700">{kpis.voluntarySharePct}% voluntary</span>{' '}
                ({kpis.voluntaryExits}) · {kpis.involuntaryExits} invol.
              </p>
            </div>

            <div className="bg-white border border-slate-200/90 hover:border-slate-300 transition-colors rounded-xl p-5 sm:p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04)] print-break-inside-avoid">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-medium text-slate-500">Attrition Rate</p>
                <TrendingUp
                  className={`w-4 h-4 ${
                    kpis.attritionRate > kpis.baselineAttritionRate
                      ? 'text-rose-600'
                      : 'text-emerald-600'
                  }`}
                  aria-hidden="true"
                />
              </div>
              <p
                className={`text-3xl font-mono font-bold tabular-nums mt-2 ${
                  kpis.attritionRate > kpis.baselineAttritionRate
                    ? 'text-rose-700'
                    : 'text-slate-900'
                }`}
              >
                {kpis.attritionRate}%
              </p>
              <p className="text-xs text-slate-500 mt-2.5 font-mono tabular-nums">
                Org baseline {kpis.baselineAttritionRate}% ·{' '}
                <span
                  className={
                    deltaBaseline > 0
                      ? 'text-rose-700 font-medium'
                      : deltaBaseline < 0
                      ? 'text-emerald-700 font-medium'
                      : 'text-slate-600'
                  }
                >
                  {deltaBaseline > 0 ? `+${deltaBaseline}` : deltaBaseline} pp
                </span>
              </p>
            </div>

            <div className="bg-white border border-slate-200/90 hover:border-slate-300 transition-colors rounded-xl p-5 sm:p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04)] print-break-inside-avoid">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-medium text-slate-500">Avg. Tenure of Leavers</p>
                <Clock className="w-4 h-4 text-slate-400" aria-hidden="true" />
              </div>
              <p className="text-3xl font-mono font-bold tabular-nums text-slate-900 mt-2">
                {kpis.avgTenureLeavers} <span className="text-lg font-normal text-slate-500">yrs</span>
              </p>
              <p className="text-xs text-slate-500 mt-2.5 font-mono tabular-nums">
                Rating 4–5 exit rate:{' '}
                <strong className="text-slate-800">{kpis.highPerformerAttritionRate}%</strong>
              </p>
            </div>
          </div>
        </section>

        {/* Story Desk (Context -> Insight -> Action + 5 Business Questions) */}
        <StoryDesk story={story} scopeLabel={scopeLabel} />

        {/* 4 Distinct Chart Visuals */}
        <AttritionCharts filtered={filtered} filters={filters} kpis={kpis} />

        {/* Gemini Decision 1 Calibrated Policy Triage */}
        <DecisionsTriagePanel cohortPayload={cohortPayload} />

        {/* Audit Table, Downloads & Make.com Human-Approved Webhook */}
        <DataExportDesk
          filtered={filtered}
          allRecords={records}
          filters={filters}
          kpis={kpis}
          story={story}
          scopeLabel={scopeLabel}
          dateRangeLabel={datasetMeta.dateRangeLabel}
          rtdbBaseUrl={rtdbBaseUrl}
          rtdbNode={rtdbNode}
          onRtdbBaseUrlChange={setRtdbBaseUrl}
          onRtdbNodeChange={setRtdbNode}
          onPullFirebase={loadFromFirebase}
          onPushFirebase={pushCurrentToFirebase}
          isSyncingRtdb={isSyncingRtdb}
        />
      </main>

      <footer className="bg-white border-t border-slate-200 mt-10 no-print">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-slate-500">
          <span>AttritionLens · HR Attrition Story Desk</span>
          <span>
            Reports cohort associations only, not proven single causes. Structural interventions only; never judge individuals by gender or age.
          </span>
        </div>
      </footer>
    </div>
  );
}
