import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Database,
  Download,
  FileSpreadsheet,
  FileText,
  Printer,
  RefreshCw,
  Search,
  Send,
  UploadCloud,
} from 'lucide-react';
import { EmployeeRecord, FilterState, KpiMetrics, StoryNarrative } from '../types/hr';
import {
  exportRecordsToCsv,
  exportRecordsToXlsx,
  exportStoryBriefTxt,
} from '../utils/excelParser';

interface DataExportDeskProps {
  filtered: EmployeeRecord[];
  allRecords: EmployeeRecord[];
  filters: FilterState;
  kpis: KpiMetrics;
  story: StoryNarrative;
  scopeLabel: string;
  dateRangeLabel: string;
  rtdbBaseUrl: string;
  rtdbNode: string;
  onRtdbBaseUrlChange: (val: string) => void;
  onRtdbNodeChange: (val: string) => void;
  onPullFirebase: (
    base?: string,
    node?: string
  ) => Promise<{ ok: true; count: number; url: string } | { ok: false; message: string }>;
  onPushFirebase: (
    base?: string,
    node?: string
  ) => Promise<{ ok: true; url: string; count: number } | { ok: false; message: string }>;
  isSyncingRtdb: boolean;
}

const PAGE_SIZE = 12;

export const DataExportDesk: React.FC<DataExportDeskProps> = ({
  filtered,
  allRecords,
  filters,
  kpis,
  story,
  scopeLabel,
  dateRangeLabel,
  rtdbBaseUrl,
  rtdbNode,
  onRtdbBaseUrlChange,
  onRtdbNodeChange,
  onPullFirebase,
  onPushFirebase,
  isSyncingRtdb,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [attritionView, setAttritionView] = useState<'All' | 'Yes' | 'No'>('Yes');
  const [page, setPage] = useState(1);
  const [rtdbSyncFeedback, setRtdbSyncFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  // Optional Make.com Human-in-the-Loop Retention Note State
  const [webhookUrl, setWebhookUrl] = useState('');
  const [approvedToSend, setApprovedToSend] = useState(false);
  const [noteDraft, setNoteDraft] = useState('');
  const [webhookStatus, setWebhookStatus] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);
  const [sendingWebhook, setSendingWebhook] = useState(false);

  const defaultDraft = useMemo(() => {
    return [
      `HR Retention Brief — ${scopeLabel} (${dateRangeLabel})`,
      `Headline: ${story.headline}`,
      `Key Numbers: ${kpis.headcount} employees | ${kpis.exits} exits (${kpis.attritionRate}% attrition, ${kpis.voluntarySharePct}% voluntary) | Strong Performers (4-5): ${kpis.highPerformerAttritionRate}%`,
      `Top Actions:`,
      ...story.actions.map((a, idx) => `${idx + 1}. ${a.actionTitle} (${a.timeframe}) — Measure: ${a.successMetric}`),
    ].join('\n');
  }, [scopeLabel, dateRangeLabel, story, kpis]);

  const effectiveDraft = noteDraft || defaultDraft;

  const visibleRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return filtered.filter((r) => {
      if (attritionView !== 'All' && r.Attrition !== attritionView) return false;
      if (!q) return true;
      return (
        r.Employee_ID.toLowerCase().includes(q) ||
        r.Department.toLowerCase().includes(q) ||
        r.Job_Level.toLowerCase().includes(q) ||
        r.Location.toLowerCase().includes(q) ||
        (r.Exit_Reason ?? '').toLowerCase().includes(q)
      );
    });
  }, [filtered, attritionView, searchQuery]);

  const totalPages = Math.max(1, Math.ceil(visibleRows.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageRows = visibleRows.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  async function handleSendToMake(e: React.FormEvent) {
    e.preventDefault();
    if (!approvedToSend || !webhookUrl.trim()) return;
    setSendingWebhook(true);
    setWebhookStatus(null);
    try {
      const response = await fetch(webhookUrl.trim(), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          source: 'AttritionLens HR Story Desk',
          scope: scopeLabel,
          period: dateRangeLabel,
          approvedByHuman: true,
          kpis: {
            headcount: kpis.headcount,
            exits: kpis.exits,
            attritionRatePct: kpis.attritionRate,
            voluntarySharePct: kpis.voluntarySharePct,
            avgTenureLeaversYears: kpis.avgTenureLeavers,
          },
          retentionNote: effectiveDraft,
          sentAt: new Date().toISOString(),
        }),
      });
      if (!response.ok) {
        throw new Error(`Webhook returned HTTP ${response.status}`);
      }
      setWebhookStatus({
        type: 'success',
        message: 'Approved retention note sent to Make.com webhook.',
      });
    } catch (err) {
      setWebhookStatus({
        type: 'error',
        message:
          err instanceof Error
            ? `Failed to send webhook: ${err.message}`
            : 'Unable to reach Make.com webhook URL.',
      });
    } finally {
      setSendingWebhook(false);
    }
  }

  return (
    <section id="export" className="space-y-6 no-print">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 border-b border-slate-200 pb-3">
        <div>
          <h2 className="text-xl font-semibold tracking-tight text-slate-900">
            Data Audit & Export Desk
          </h2>
          <p className="text-sm text-slate-600 mt-0.5">
            Download the filtered slice, export the Context–Insight–Action brief, or inspect individual records behind the charts.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => exportRecordsToXlsx(filtered, 'AttritionLens_Filtered_Data.xlsx')}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700" />
            Export Excel (.xlsx)
          </button>
          <button
            type="button"
            onClick={() => exportRecordsToCsv(filtered, 'AttritionLens_Filtered_Data.csv')}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-blue-700" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={() => exportStoryBriefTxt(filtered, allRecords, filters, story, dateRangeLabel)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            <FileText className="w-3.5 h-3.5 text-slate-700" />
            Story Brief (.txt)
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            Print / PDF Brief
          </button>
        </div>
      </div>

      {/* Workforce Data Table */}
      <div className="bg-white border border-slate-200/90 rounded-xl overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
        <div className="p-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setPage(1);
                }}
                placeholder="Search ID, dept, location, reason..."
                className="pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-300 rounded-lg w-64 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:bg-white"
              />
            </div>

            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {(['All', 'Yes', 'No'] as const).map((opt) => (
                <button
                  key={opt}
                  type="button"
                  onClick={() => {
                    setAttritionView(opt);
                    setPage(1);
                  }}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    attritionView === opt
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {opt === 'All' ? 'All Staff' : opt === 'Yes' ? 'Leavers Only' : 'Retained Only'}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-3 text-xs text-slate-500">
            <span className="font-mono tabular-nums">
              {visibleRows.length.toLocaleString()} matching records
            </span>
            <button
              type="button"
              onClick={() =>
                exportRecordsToXlsx(allRecords, 'HR_Attrition_Dataset.xlsx')
              }
              className="text-blue-700 hover:underline font-medium whitespace-nowrap cursor-pointer"
            >
              Download Active Workbook (.xlsx)
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-600">
                <th className="py-2.5 px-4">Employee ID</th>
                <th className="py-2.5 px-3">Department</th>
                <th className="py-2.5 px-3">Job Level</th>
                <th className="py-2.5 px-3">Location</th>
                <th className="py-2.5 px-3 text-right">Tenure (Yrs)</th>
                <th className="py-2.5 px-3 text-right">CTC (L)</th>
                <th className="py-2.5 px-3 text-center">Overtime</th>
                <th className="py-2.5 px-3 text-right">Perf</th>
                <th className="py-2.5 px-3 text-right">Promo Gap</th>
                <th className="py-2.5 px-3">Attrition</th>
                <th className="py-2.5 px-4">Exit Type & Reason</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {pageRows.length === 0 ? (
                <tr>
                  <td colSpan={11} className="py-8 text-center text-slate-500">
                    No records match your search or filter combination.
                  </td>
                </tr>
              ) : (
                pageRows.map((row) => (
                  <tr key={row.Employee_ID} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-2.5 px-4 font-mono tabular-nums font-medium text-slate-900 whitespace-nowrap">
                      {row.Employee_ID}
                    </td>
                    <td className="py-2.5 px-3 text-slate-700 whitespace-nowrap">
                      {row.Department}
                    </td>
                    <td className="py-2.5 px-3 text-slate-600 whitespace-nowrap">
                      {row.Job_Level}
                    </td>
                    <td className="py-2.5 px-3 text-slate-600 whitespace-nowrap">
                      {row.Location}
                    </td>
                    <td className="py-2.5 px-3 font-mono tabular-nums text-right text-slate-700">
                      {row.Tenure_Years.toFixed(1)}
                    </td>
                    <td className="py-2.5 px-3 font-mono tabular-nums text-right text-slate-700">
                      {row.Annual_CTC_Lakh.toFixed(1)}
                    </td>
                    <td className="py-2.5 px-3 text-center">
                      <span
                        className={
                          row.Overtime === 'Yes'
                            ? 'text-amber-700 font-medium'
                            : 'text-slate-500'
                        }
                      >
                        {row.Overtime}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 font-mono tabular-nums text-right text-slate-800">
                      {row.Performance_Rating}/5
                    </td>
                    <td className="py-2.5 px-3 font-mono tabular-nums text-right text-slate-600">
                      {row.Years_Since_Promotion.toFixed(1)}y
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      <span
                        className={
                          row.Attrition === 'Yes'
                            ? 'font-semibold text-rose-700'
                            : 'text-emerald-700'
                        }
                      >
                        {row.Attrition === 'Yes' ? 'Exited' : 'Active'}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 text-slate-600 max-w-xs truncate">
                      {row.Attrition === 'Yes'
                        ? `${row.Exit_Type ?? 'Voluntary'} · ${row.Exit_Reason ?? 'Unspecified'}`
                        : '—'}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        <div className="px-4 py-3 border-t border-slate-200 flex items-center justify-between text-xs text-slate-600">
          <span className="font-mono tabular-nums">
            Page {safePage} of {totalPages}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="px-3 py-1 bg-white border border-slate-300 rounded-md hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
            >
              Previous
            </button>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="px-3 py-1 bg-white border border-slate-300 rounded-md hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
            >
              Next
            </button>
          </div>
        </div>
      </div>

      {/* Firebase Realtime Database Sync Panel */}
      <div className="bg-white border border-slate-200/90 hover:border-slate-300 transition-colors rounded-xl p-5 sm:p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04)] space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-semibold text-slate-900 flex items-center gap-2">
              <Database className="w-4 h-4 text-blue-700" />
              Firebase Realtime Database Dataset Sync
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Connect, pull live records, or upload the active Excel dataset directly into your Firebase RTDB node.
            </p>
          </div>
          <span className="text-xs font-mono text-slate-500">
            {allRecords.length.toLocaleString()} active rows
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
          <label className="md:col-span-5 block text-xs">
            <span className="block font-medium text-slate-700 mb-1">Firebase RTDB URL</span>
            <input
              type="url"
              value={rtdbBaseUrl}
              onChange={(e) => onRtdbBaseUrlChange(e.target.value)}
              className="w-full px-3 py-2 text-xs font-mono text-slate-900 bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 focus:bg-white"
            />
          </label>
          <label className="md:col-span-3 block text-xs">
            <span className="block font-medium text-slate-700 mb-1">Node Path</span>
            <input
              type="text"
              value={rtdbNode}
              onChange={(e) => onRtdbNodeChange(e.target.value)}
              placeholder="Employee_Data"
              className="w-full px-3 py-2 text-xs font-mono text-slate-900 bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 focus:bg-white"
            />
          </label>
          <div className="md:col-span-4 flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={isSyncingRtdb}
              onClick={async () => {
                setRtdbSyncFeedback(null);
                const res = await onPullFirebase(rtdbBaseUrl, rtdbNode);
                if (res.ok) {
                  setRtdbSyncFeedback({
                    type: 'success',
                    message: `Loaded ${res.count.toLocaleString()} live records from ${res.url}`,
                  });
                } else {
                  setRtdbSyncFeedback({ type: 'error', message: res.message });
                }
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isSyncingRtdb ? 'animate-spin' : ''}`} />
              Pull from Firebase
            </button>
            <button
              type="button"
              disabled={isSyncingRtdb || allRecords.length === 0}
              onClick={async () => {
                setRtdbSyncFeedback(null);
                const res = await onPushFirebase(rtdbBaseUrl, rtdbNode);
                if (res.ok) {
                  setRtdbSyncFeedback({
                    type: 'success',
                    message: `Pushed ${res.count.toLocaleString()} records to ${res.url}`,
                  });
                } else {
                  setRtdbSyncFeedback({ type: 'error', message: res.message });
                }
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <UploadCloud className="w-3.5 h-3.5" />
              Push Active Dataset
            </button>
          </div>
        </div>

        <div className="p-3 bg-slate-50 border border-slate-200/80 rounded-lg text-xs text-slate-600 space-y-1">
          <p className="font-medium text-slate-800">
            Required Firebase Realtime Database Rules (for open Netlify grading link):
          </p>
          <pre className="text-[11px] font-mono text-slate-700 overflow-x-auto">
{`{ "rules": { "${rtdbNode || 'Employee_Data'}": { ".read": true, ".write": false } } }`}
          </pre>
          <p className="text-[11px] text-slate-500">
            Tip: Set <code>&quot;.write&quot;: true</code> temporarily if pushing from this browser, then switch <code>&quot;.write&quot;: false</code> before submitting your Netlify URL.
          </p>
        </div>

        {rtdbSyncFeedback && (
          <div
            className={`p-3 rounded-lg text-xs flex items-center gap-2 ${
              rtdbSyncFeedback.type === 'success'
                ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                : 'bg-rose-50 text-rose-800 border border-rose-200'
            }`}
          >
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{rtdbSyncFeedback.message}</span>
          </div>
        )}
      </div>

      {/* Optional Make.com Human-Approved Retention Note Connector */}
      <div className="bg-white border border-slate-200/90 hover:border-slate-300 transition-colors rounded-xl p-5 sm:p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-3">
          <div>
            <h3 className="text-base font-semibold text-slate-900">
              Optional Make.com Retention Note Dispatch
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Review and approve the retention note before dispatching it to an external Make.com scenario webhook.
            </p>
          </div>
          <span className="text-xs text-slate-500">Human approval required before send</span>
        </div>

        <form onSubmit={handleSendToMake} className="space-y-3">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-7">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Draft Retention Note (Editable)
              </label>
              <textarea
                rows={4}
                value={effectiveDraft}
                onChange={(e) => setNoteDraft(e.target.value)}
                className="w-full px-3 py-2 text-xs text-slate-800 bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 focus:bg-white font-mono leading-relaxed"
              />
            </div>
            <div className="lg:col-span-5 flex flex-col justify-between gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Make.com Webhook URL
                </label>
                <input
                  type="url"
                  value={webhookUrl}
                  onChange={(e) => setWebhookUrl(e.target.value)}
                  placeholder="https://hook.eu2.make.com/..."
                  className="w-full px-3 py-2 text-xs text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <label className="flex items-start gap-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={approvedToSend}
                  onChange={(e) => setApprovedToSend(e.target.checked)}
                  className="mt-0.5 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
                />
                <span>
                  I have verified the filtered attrition figures and approve dispatching this retention note.
                </span>
              </label>

              <button
                type="submit"
                disabled={!approvedToSend || !webhookUrl.trim() || sendingWebhook}
                className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-40 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                {sendingWebhook ? 'Dispatching...' : 'Approve & Send to Make.com'}
              </button>
            </div>
          </div>

          {webhookStatus && (
            <div
              className={`p-3 rounded-lg text-xs flex items-center gap-2 ${
                webhookStatus.type === 'success'
                  ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                  : 'bg-rose-50 text-rose-800 border border-rose-200'
              }`}
            >
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{webhookStatus.message}</span>
            </div>
          )}
        </form>
      </div>
    </section>
  );
};
