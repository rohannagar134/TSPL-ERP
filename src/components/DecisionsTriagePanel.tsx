import React, { useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, ListChecks, Loader2, ShieldCheck } from 'lucide-react';
import {
  CohortDecisionTriageResponse,
  CohortTriagePayload,
  ExitNoteDecisionResponse,
} from '../types/hr';

interface DecisionsTriagePanelProps {
  cohortPayload: CohortTriagePayload;
}

const LEVER_LABELS: Record<string, string> = {
  compensation_benchmarking: 'Compensation Benchmarking',
  manager_coaching: 'Manager Coaching & Skip-Levels',
  monitor_steady_state: 'Quarterly Steady-State Monitoring',
  promotion_and_career_pathing: 'Promotion & Career Pathing',
  workload_and_overtime_cap: 'Workload & Overtime Cap',
};

const EXIT_CATEGORY_LABELS: Record<string, string> = {
  career_growth: 'Career Growth & Promotion Gap',
  compensation: 'Compensation & Pay Parity',
  manager_relationship: 'Manager Relationship',
  other: 'Personal / Other',
  role_mismatch: 'Role Scope Mismatch',
  workload_burnout: 'Workload & Burnout',
};

const SAMPLE_NOTES = [
  {
    label: 'High-Performer Promotion Stagnation',
    department: 'Engineering',
    jobLevel: 'L2 Senior Associate',
    text: 'Consistent top ratings for three consecutive cycles without a promotion path or band adjustment, alongside recurring weekend deployment rotations over the last two quarters.',
  },
  {
    label: 'Manager & Workload Strain',
    department: 'Sales',
    jobLevel: 'L1 Associate',
    text: 'Weekly overtime exceeding 12 hours to meet territory quotas combined with zero structured 1-on-1 coaching from the regional lead during the past four months.',
  },
  {
    label: 'Personal Relocation',
    department: 'Operations',
    jobLevel: 'L3 Manager',
    text: 'Leaving solely due to spouse relocating to another city; expressed strong satisfaction with team leadership, compensation, and hybrid schedule.',
  },
];

export const DecisionsTriagePanel: React.FC<DecisionsTriagePanelProps> = ({
  cohortPayload,
}) => {
  const [cohortResult, setCohortResult] = useState<CohortDecisionTriageResponse | null>(null);
  const [cohortLoading, setCohortLoading] = useState(false);
  const [cohortError, setCohortError] = useState<string | null>(null);

  const [noteText, setNoteText] = useState(SAMPLE_NOTES[0].text);
  const [noteDept, setNoteDept] = useState(SAMPLE_NOTES[0].department);
  const [noteLevel, setNoteLevel] = useState(SAMPLE_NOTES[0].jobLevel);
  const [noteResult, setNoteResult] = useState<ExitNoteDecisionResponse | null>(null);
  const [noteLoading, setNoteLoading] = useState(false);
  const [noteError, setNoteError] = useState<string | null>(null);

  // Clear stale cohort triage when filter selection changes significantly
  useEffect(() => {
    setCohortResult(null);
    setCohortError(null);
  }, [cohortPayload.scopeLabel, cohortPayload.headcount, cohortPayload.exits]);

  async function runCohortTriage() {
    setCohortLoading(true);
    setCohortError(null);
    try {
      const res = await fetch('/api/decisions/cohort-triage', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ cohort: cohortPayload }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || `Request failed with status ${res.status}`);
      }
      setCohortResult(data as CohortDecisionTriageResponse);
    } catch (err) {
      setCohortError(err instanceof Error ? err.message : 'Unable to reach Decisions API.');
    } finally {
      setCohortLoading(false);
    }
  }

  async function runExitNoteTriage(e: React.FormEvent) {
    e.preventDefault();
    setNoteLoading(true);
    setNoteError(null);
    try {
      const res = await fetch('/api/decisions/exit-note-triage', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          note: noteText,
          department: noteDept,
          jobLevel: noteLevel,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || `Request failed with status ${res.status}`);
      }
      setNoteResult(data as ExitNoteDecisionResponse);
    } catch (err) {
      setNoteError(err instanceof Error ? err.message : 'Unable to classify exit note.');
    } finally {
      setNoteLoading(false);
    }
  }

  const intervention = cohortResult?.answers.requires_immediate_intervention;
  const hpDrain = cohortResult?.answers.high_performer_drain_flag;
  const primaryLever = cohortResult?.answers.primary_retention_lever;
  const urgencyScore = cohortResult?.answers.attrition_urgency_rubric;

  const noteSystemic = noteResult?.answers.is_systemic_risk;
  const noteCategory = noteResult?.answers.exit_driver_category;
  const noteUrgency = noteResult?.answers.intervention_urgency;

  return (
    <section id="triage" className="space-y-6 no-print">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 border-b border-slate-200 pb-3">
        <div>
          <h2 className="text-xl font-semibold tracking-tight text-slate-900">
            Calibrated Cohort & Exit-Note Triage
          </h2>
          <p className="text-sm text-slate-600 mt-0.5">
            Fast calibrated yes/no checks, structural lever routing, and rubric scoring over anonymised cohort aggregates (never individual profiles).
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 text-xs text-slate-500 shrink-0">
          <ShieldCheck className="w-3.5 h-3.5 text-slate-600" />
          No individual names, gender, or age evaluated
        </span>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Left: Cohort Structural Triage */}
        <article className="bg-white border border-slate-200/90 hover:border-slate-300 transition-colors rounded-xl p-5 sm:p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04)] flex flex-col justify-between">
          <div>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-semibold text-slate-900">
                  Cohort Retention Priority Rubric
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Scope: <span className="font-medium text-slate-700">{cohortPayload.scopeLabel}</span> ({cohortPayload.headcount} staff, {cohortPayload.attritionRatePct}% attrition)
                </p>
              </div>
              <button
                type="button"
                onClick={runCohortTriage}
                disabled={cohortLoading || cohortPayload.headcount === 0}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {cohortLoading ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    Scoring Cohort...
                  </>
                ) : (
                  <>
                    <ListChecks className="w-3.5 h-3.5" />
                    Score Active Cohort
                  </>
                )}
              </button>
            </div>

            {cohortError && (
              <div className="mt-4 p-3.5 bg-rose-50 border border-rose-200 rounded-lg flex items-start gap-2.5 text-xs text-rose-800">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
                <div>
                  <p className="font-semibold">Decisions API Error</p>
                  <p className="mt-0.5">{cohortError}</p>
                </div>
              </div>
            )}

            {!cohortResult && !cohortError && !cohortLoading && (
              <div className="mt-5 p-4 bg-slate-50 border border-slate-200/80 rounded-lg text-xs text-slate-600 space-y-2">
                <p className="font-medium text-slate-800">
                  Ready to evaluate the current filtered cohort snapshot:
                </p>
                <div className="grid grid-cols-2 gap-x-4 gap-y-1 font-mono tabular-nums text-[11px] text-slate-600">
                  <span>Attrition Rate: {cohortPayload.attritionRatePct}%</span>
                  <span>Voluntary Share: {cohortPayload.voluntarySharePct}%</span>
                  <span>Rating 4–5 Exit Rate: {cohortPayload.highPerformerAttritionRatePct}%</span>
                  <span>Overtime Leavers: {cohortPayload.overtimeLeaverPct}%</span>
                  <span>Promo Gap 2.5y+: {cohortPayload.promotionGap3PlusLeaverPct}%</span>
                  <span>Top Reason: {cohortPayload.topExitReason}</span>
                </div>
              </div>
            )}

            {cohortResult && (
              <div className="mt-5 space-y-4">
                {/* 2 Yes/No Calibrated Checks */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {intervention && (
                    <div className="p-3.5 bg-slate-50 border border-slate-200/80 rounded-lg">
                      <div className="flex items-center justify-between text-xs mb-1.5">
                        <span className="font-medium text-slate-700">Immediate Intervention</span>
                        <span className="font-mono tabular-nums font-semibold text-slate-900">
                          {Math.round(intervention.noul * 100)}% Yes
                        </span>
                      </div>
                      <div className="h-2 bg-slate-200 rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full ${
                            intervention.noul >= 0.6 ? 'bg-rose-600' : 'bg-emerald-600'
                          }`}
                          style={{ width: `${Math.round(intervention.noul * 100)}%` }}
                        />
                      </div>
                      <p className="text-[11px] text-slate-500 mt-1.5 font-mono tabular-nums">
                        {intervention.noul >= 0.5 ? 'Flagged: Action Needed' : 'Within Tolerance'} · Conf {Math.round(intervention.confidence * 100)}%
                      </p>
                    </div>
                  )}

                  {hpDrain && (
                    <div className="p-3.5 bg-slate-50 border border-slate-200/80 rounded-lg">
                      <div className="flex items-center justify-between text-xs mb-1.5">
                        <span className="font-medium text-slate-700">High-Performer Drain</span>
                        <span className="font-mono tabular-nums font-semibold text-slate-900">
                          {Math.round(hpDrain.noul * 100)}% Yes
                        </span>
                      </div>
                      <div className="h-2 bg-slate-200 rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full ${
                            hpDrain.noul >= 0.6 ? 'bg-amber-600' : 'bg-emerald-600'
                          }`}
                          style={{ width: `${Math.round(hpDrain.noul * 100)}%` }}
                        />
                      </div>
                      <p className="text-[11px] text-slate-500 mt-1.5 font-mono tabular-nums">
                        {hpDrain.noul >= 0.5 ? 'Elevated Talent Loss' : 'Contained'} · Conf {Math.round(hpDrain.confidence * 100)}%
                      </p>
                    </div>
                  )}
                </div>

                {/* Single-Select Choice Distribution */}
                {primaryLever && (
                  <div className="p-3.5 bg-slate-50 border border-slate-200/80 rounded-lg space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-medium text-slate-700">
                        Primary Structural Retention Lever
                      </span>
                      <span className="text-xs font-semibold text-blue-800">
                        {LEVER_LABELS[primaryLever.choice] ?? primaryLever.choice}
                      </span>
                    </div>
                    <div className="space-y-1.5 pt-1">
                      {Object.entries(primaryLever.probabilities)
                        .sort(([, a], [, b]) => b - a)
                        .slice(0, 4)
                        .map(([key, prob]) => (
                          <div key={key} className="flex items-center gap-2 text-[11px]">
                            <span className="w-44 truncate text-slate-600">
                              {LEVER_LABELS[key] ?? key}
                            </span>
                            <div className="flex-1 h-1.5 bg-slate-200 rounded-full overflow-hidden">
                              <div
                                className={`h-full rounded-full ${
                                  key === primaryLever.choice ? 'bg-blue-700' : 'bg-slate-400'
                                }`}
                                style={{ width: `${Math.round(prob * 100)}%` }}
                              />
                            </div>
                            <span className="w-10 text-right font-mono tabular-nums text-slate-700">
                              {Math.round(prob * 100)}%
                            </span>
                          </div>
                        ))}
                    </div>
                  </div>
                )}

                {/* Ordered Urgency Rubric Score */}
                {urgencyScore && (
                  <div className="p-3.5 bg-slate-50 border border-slate-200/80 rounded-lg space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-slate-700">
                        Structural Urgency Rubric (0–3 Scale)
                      </span>
                      <span className="font-mono tabular-nums font-bold text-slate-900">
                        {urgencyScore.score.toFixed(2)} / 3.00
                      </span>
                    </div>
                    {(() => {
                      const topIdx = Object.entries(urgencyScore.probabilities).sort(
                        ([, a], [, b]) => b - a
                      )[0]?.[0];
                      return (
                        <p className="text-xs text-slate-600">
                          {topIdx ? urgencyScore.legend[topIdx] : 'Rubric evaluated'}
                        </p>
                      );
                    })()}
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500">
            <span>Model: gemini-decision-1</span>
            {cohortResult && (
              <span className="font-mono tabular-nums">
                Output tokens: {cohortResult.totalOutputTokens} · Evaluated{' '}
                {new Date(cohortResult.evaluatedAt).toLocaleTimeString()}
              </span>
            )}
          </div>
        </article>

        {/* Right: Anonymized Exit-Interview Note Triage */}
        <article className="bg-white border border-slate-200/90 hover:border-slate-300 transition-colors rounded-xl p-5 sm:p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04)] flex flex-col justify-between">
          <div>
            <h3 className="text-base font-semibold text-slate-900">
              Anonymized Exit-Interview Note Classifier
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Categorize qualitative exit feedback into structural retention drivers and urgency levels
            </p>

            <div className="flex flex-wrap gap-1.5 mt-3">
              {SAMPLE_NOTES.map((sample) => (
                <button
                  key={sample.label}
                  type="button"
                  onClick={() => {
                    setNoteText(sample.text);
                    setNoteDept(sample.department);
                    setNoteLevel(sample.jobLevel);
                    setNoteError(null);
                  }}
                  className="px-2.5 py-1 text-[11px] font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors whitespace-nowrap"
                >
                  {sample.label}
                </button>
              ))}
            </div>

            <form onSubmit={runExitNoteTriage} className="mt-3 space-y-3">
              <div className="grid grid-cols-2 gap-2.5">
                <label className="block text-xs text-slate-600">
                  <span className="block mb-1 font-medium text-slate-700">Department Context</span>
                  <input
                    type="text"
                    value={noteDept}
                    onChange={(e) => setNoteDept(e.target.value)}
                    className="w-full px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </label>
                <label className="block text-xs text-slate-600">
                  <span className="block mb-1 font-medium text-slate-700">Job Level Context</span>
                  <input
                    type="text"
                    value={noteLevel}
                    onChange={(e) => setNoteLevel(e.target.value)}
                    className="w-full px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </label>
              </div>

              <label className="block text-xs text-slate-600">
                <span className="block mb-1 font-medium text-slate-700">
                  Anonymized Exit Note Summary
                </span>
                <textarea
                  rows={3}
                  value={noteText}
                  onChange={(e) => setNoteText(e.target.value)}
                  placeholder="Enter anonymized exit feedback without employee names, gender, or age..."
                  className="w-full px-3 py-2 text-xs text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 resize-none"
                />
              </label>

              <div className="flex items-center justify-end">
                <button
                  type="submit"
                  disabled={noteLoading || noteText.trim().length < 10}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {noteLoading ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      Classifying...
                    </>
                  ) : (
                    'Classify Exit Note'
                  )}
                </button>
              </div>
            </form>

            {noteError && (
              <div className="mt-3 p-3 bg-rose-50 border border-rose-200 rounded-lg flex items-start gap-2 text-xs text-rose-800">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
                <span>{noteError}</span>
              </div>
            )}

            {noteResult && (
              <div className="mt-4 p-3.5 bg-slate-50 border border-slate-200/80 rounded-lg space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-slate-900">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                    {noteCategory
                      ? EXIT_CATEGORY_LABELS[noteCategory.choice] ?? noteCategory.choice
                      : 'Classified'}
                  </span>
                  {noteCategory && (
                    <span className="font-mono tabular-nums text-slate-600">
                      Conf {Math.round(noteCategory.confidence * 100)}%
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-3 text-xs pt-1 border-t border-slate-200/70">
                  {noteSystemic && (
                    <div>
                      <span className="text-slate-500 block">Systemic Org Signal</span>
                      <span className="font-mono tabular-nums font-semibold text-slate-900">
                        {Math.round(noteSystemic.noul * 100)}% Yes (
                        {noteSystemic.noul >= 0.5 ? 'Systemic' : 'Personal'})
                      </span>
                    </div>
                  )}
                  {noteUrgency && (
                    <div>
                      <span className="text-slate-500 block">Follow-Up Rubric</span>
                      <span className="font-mono tabular-nums font-semibold text-slate-900">
                        {noteUrgency.score.toFixed(2)} / 3.00
                      </span>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500">
            <span>Calibrated classification · 0 output tokens</span>
            {noteResult && (
              <span className="font-mono tabular-nums">
                Output tokens: {noteResult.totalOutputTokens}
              </span>
            )}
          </div>
        </article>
      </div>
    </section>
  );
};
