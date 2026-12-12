import {
  CohortTriagePayload,
  DimensionBreakdown,
  DriverBucket,
  DriverKey,
  EmployeeRecord,
  ExitReasonBreakdown,
  FilterState,
  KpiMetrics,
  MonthlyTrendPoint,
  RecommendedActionItem,
  StoryNarrative,
} from '../types/hr';

export function filterEmployees(
  records: EmployeeRecord[],
  filters: FilterState
): EmployeeRecord[] {
  return records.filter((r) => {
    if (filters.department !== 'All' && r.Department !== filters.department) return false;
    if (filters.jobLevel !== 'All' && r.Job_Level !== filters.jobLevel) return false;
    if (filters.location !== 'All' && r.Location !== filters.location) return false;
    if (filters.workMode !== 'All' && r.Work_Mode !== filters.workMode) return false;
    if (filters.performanceTier === 'Strong (4-5)' && r.Performance_Rating < 4) return false;
    if (filters.performanceTier === 'Core (3)' && r.Performance_Rating !== 3) return false;
    if (filters.performanceTier === 'Developing (1-2)' && r.Performance_Rating > 2) return false;
    return true;
  });
}

function isCountedExit(record: EmployeeRecord, exitTypeScope: FilterState['exitTypeScope']): boolean {
  if (record.Attrition !== 'Yes') return false;
  if (exitTypeScope === 'All') return true;
  return record.Exit_Type === exitTypeScope;
}

export function computeKpis(
  filtered: EmployeeRecord[],
  allRecords: EmployeeRecord[],
  exitTypeScope: FilterState['exitTypeScope']
): KpiMetrics {
  const headcount = filtered.length;
  const exitedRecords = filtered.filter((r) => isCountedExit(r, exitTypeScope));
  const allExitedInSelection = filtered.filter((r) => r.Attrition === 'Yes');
  const activeRecords = filtered.filter((r) => r.Attrition === 'No');

  const voluntaryExits = exitedRecords.filter((r) => r.Exit_Type === 'Voluntary').length;
  const involuntaryExits = exitedRecords.filter((r) => r.Exit_Type === 'Involuntary').length;
  const exits = exitedRecords.length;

  const voluntarySharePct =
    exits > 0 ? Number(((voluntaryExits / exits) * 100).toFixed(1)) : 0;

  const attritionRate =
    headcount > 0 ? Number(((exits / headcount) * 100).toFixed(1)) : 0;

  const baselineExits = allRecords.filter((r) => isCountedExit(r, exitTypeScope)).length;
  const baselineAttritionRate =
    allRecords.length > 0
      ? Number(((baselineExits / allRecords.length) * 100).toFixed(1))
      : 0;

  const avgTenureLeavers =
    exits > 0
      ? Number(
          (
            exitedRecords.reduce((acc, r) => acc + r.Tenure_Years, 0) / exits
          ).toFixed(1)
        )
      : 0;

  const avgTenureActive =
    activeRecords.length > 0
      ? Number(
          (
            activeRecords.reduce((acc, r) => acc + r.Tenure_Years, 0) /
            activeRecords.length
          ).toFixed(1)
        )
      : 0;

  const highPerformers = filtered.filter((r) => r.Performance_Rating >= 4);
  const highPerformerExitsList = exitedRecords.filter((r) => r.Performance_Rating >= 4);
  const highPerformerAttritionRate =
    highPerformers.length > 0
      ? Number(((highPerformerExitsList.length / highPerformers.length) * 100).toFixed(1))
      : 0;
  const highPerformerShareOfExits =
    allExitedInSelection.length > 0
      ? Number(
          (
            (exitedRecords.filter((r) => r.Performance_Rating >= 4).length /
              Math.max(1, exits)) *
            100
          ).toFixed(1)
        )
      : 0;

  return {
    headcount,
    activeCount: activeRecords.length,
    exits,
    voluntaryExits,
    involuntaryExits,
    voluntarySharePct,
    attritionRate,
    baselineAttritionRate,
    avgTenureLeavers,
    avgTenureActive,
    highPerformerHeadcount: highPerformers.length,
    highPerformerExits: highPerformerExitsList.length,
    highPerformerAttritionRate,
    highPerformerShareOfExits,
  };
}

export function computeDimensionBreakdown(
  filtered: EmployeeRecord[],
  dimension: 'Department' | 'Job_Level' | 'Location',
  exitTypeScope: FilterState['exitTypeScope']
): DimensionBreakdown[] {
  const groups = new Map<string, EmployeeRecord[]>();
  for (const r of filtered) {
    const key = r[dimension] || 'Unspecified';
    const list = groups.get(key);
    if (list) list.push(r);
    else groups.set(key, [r]);
  }

  const rows: DimensionBreakdown[] = [];
  for (const [label, members] of groups.entries()) {
    const exited = members.filter((r) => isCountedExit(r, exitTypeScope));
    const voluntaryExits = exited.filter((r) => r.Exit_Type === 'Voluntary').length;
    const involuntaryExits = exited.filter((r) => r.Exit_Type === 'Involuntary').length;
    const exits = exited.length;
    const headcount = members.length;
    const attritionRate = headcount > 0 ? Number(((exits / headcount) * 100).toFixed(1)) : 0;
    const avgTenureLeavers =
      exits > 0
        ? Number((exited.reduce((s, r) => s + r.Tenure_Years, 0) / exits).toFixed(1))
        : 0;
    const highPerformerExits = exited.filter((r) => r.Performance_Rating >= 4).length;

    rows.push({
      label,
      headcount,
      exits,
      voluntaryExits,
      involuntaryExits,
      attritionRate,
      avgTenureLeavers,
      highPerformerExits,
    });
  }

  return rows.sort((a, b) => b.attritionRate - a.attritionRate || b.exits - a.exits);
}

const MONTH_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

export function computeMonthlyTrend(
  filtered: EmployeeRecord[],
  exitTypeScope: FilterState['exitTypeScope']
): MonthlyTrendPoint[] {
  const exited = filtered.filter(
    (r) => isCountedExit(r, exitTypeScope) && r.Exit_Date && /^\d{4}-\d{2}/.test(r.Exit_Date)
  );
  const map = new Map<string, { voluntary: number; involuntary: number }>();

  for (const r of exited) {
    const ym = r.Exit_Date!.slice(0, 7);
    const entry = map.get(ym) ?? { voluntary: 0, involuntary: 0 };
    if (r.Exit_Type === 'Involuntary') entry.involuntary += 1;
    else entry.voluntary += 1;
    map.set(ym, entry);
  }

  const keys = Array.from(map.keys()).sort();
  let runningExits = 0;
  const totalHeadcount = Math.max(1, filtered.length);

  return keys.map((ym) => {
    const [yStr, mStr] = ym.split('-');
    const mIdx = clampMonth(Number(mStr) - 1);
    const label = `${MONTH_SHORT[mIdx]} '${yStr.slice(2)}`;
    const counts = map.get(ym)!;
    const totalExits = counts.voluntary + counts.involuntary;
    runningExits += totalExits;
    return {
      monthKey: ym,
      monthLabel: label,
      totalExits,
      voluntaryExits: counts.voluntary,
      involuntaryExits: counts.involuntary,
      cumulativeAttritionRate: Number(((runningExits / totalHeadcount) * 100).toFixed(1)),
    };
  });
}

function clampMonth(idx: number): number {
  if (Number.isNaN(idx) || idx < 0) return 0;
  if (idx > 11) return 11;
  return idx;
}

export function computeDriverBuckets(
  filtered: EmployeeRecord[],
  driver: DriverKey,
  exitTypeScope: FilterState['exitTypeScope']
): DriverBucket[] {
  const orderedLabels: string[] =
    driver === 'Overtime'
      ? ['Yes', 'No']
      : driver === 'Job_Satisfaction' || driver === 'Manager_Rating'
      ? ['1 (Low)', '2', '3', '4', '5 (High)']
      : driver === 'Years_Since_Promotion'
      ? ['< 1 yr', '1 - 2.4 yrs', '2.5+ yrs']
      : driver === 'Annual_CTC_Lakh'
      ? ['< 9L', '9L - 15.9L', '16L - 24.9L', '25L+']
      : ['< 1.5 yrs', '1.5 - 3.4 yrs', '3.5 - 5.9 yrs', '6+ yrs'];

  const buckets = new Map<string, EmployeeRecord[]>();
  for (const label of orderedLabels) {
    buckets.set(label, []);
  }

  for (const r of filtered) {
    let key = '';
    if (driver === 'Overtime') {
      key = r.Overtime;
    } else if (driver === 'Job_Satisfaction' || driver === 'Manager_Rating') {
      const val = Math.round(r[driver]);
      key = val <= 1 ? '1 (Low)' : val >= 5 ? '5 (High)' : String(val);
    } else if (driver === 'Years_Since_Promotion') {
      key =
        r.Years_Since_Promotion < 1
          ? '< 1 yr'
          : r.Years_Since_Promotion < 2.5
          ? '1 - 2.4 yrs'
          : '2.5+ yrs';
    } else if (driver === 'Annual_CTC_Lakh') {
      key =
        r.Annual_CTC_Lakh < 9
          ? '< 9L'
          : r.Annual_CTC_Lakh < 16
          ? '9L - 15.9L'
          : r.Annual_CTC_Lakh < 25
          ? '16L - 24.9L'
          : '25L+';
    } else {
      key =
        r.Tenure_Years < 1.5
          ? '< 1.5 yrs'
          : r.Tenure_Years < 3.5
          ? '1.5 - 3.4 yrs'
          : r.Tenure_Years < 6
          ? '3.5 - 5.9 yrs'
          : '6+ yrs';
    }
    buckets.get(key)?.push(r);
  }

  return orderedLabels.map((label) => {
    const members = buckets.get(label) ?? [];
    const exited = members.filter((r) => isCountedExit(r, exitTypeScope));
    const vol = exited.filter((r) => r.Exit_Type === 'Voluntary').length;
    const headcount = members.length;
    return {
      bucket: label,
      headcount,
      exits: exited.length,
      attritionRate: headcount > 0 ? Number(((exited.length / headcount) * 100).toFixed(1)) : 0,
      voluntaryRate: headcount > 0 ? Number(((vol / headcount) * 100).toFixed(1)) : 0,
    };
  });
}

export function computeExitReasons(
  filtered: EmployeeRecord[],
  exitTypeScope: FilterState['exitTypeScope']
): ExitReasonBreakdown[] {
  const exited = filtered.filter((r) => isCountedExit(r, exitTypeScope));
  const totalExits = exited.length;
  const groups = new Map<string, EmployeeRecord[]>();

  for (const r of exited) {
    const reason = r.Exit_Reason || 'Unspecified';
    const arr = groups.get(reason);
    if (arr) arr.push(r);
    else groups.set(reason, [r]);
  }

  return Array.from(groups.entries())
    .map(([reason, items]) => ({
      reason,
      count: items.length,
      sharePct: totalExits > 0 ? Number(((items.length / totalExits) * 100).toFixed(1)) : 0,
      highPerformerCount: items.filter((r) => r.Performance_Rating >= 4).length,
      voluntaryCount: items.filter((r) => r.Exit_Type === 'Voluntary').length,
    }))
    .sort((a, b) => b.count - a.count);
}

export function computeScopeLabel(filters: FilterState): string {
  const parts: string[] = [];
  if (filters.department !== 'All') parts.push(filters.department);
  if (filters.jobLevel !== 'All') parts.push(filters.jobLevel);
  if (filters.location !== 'All') parts.push(filters.location);
  if (filters.workMode !== 'All') parts.push(filters.workMode);
  if (filters.performanceTier !== 'All') parts.push(`Perf ${filters.performanceTier}`);
  if (filters.exitTypeScope !== 'All') parts.push(`${filters.exitTypeScope} Exits`);
  return parts.length > 0 ? parts.join(' · ') : 'All Employees (Full Organisation)';
}

export function buildCohortTriagePayload(
  filtered: EmployeeRecord[],
  filters: FilterState
): CohortTriagePayload {
  const kpis = computeKpis(filtered, filtered, filters.exitTypeScope);
  const exited = filtered.filter((r) => isCountedExit(r, filters.exitTypeScope));
  const depts = computeDimensionBreakdown(filtered, 'Department', filters.exitTypeScope);
  const reasons = computeExitReasons(filtered, filters.exitTypeScope);

  const denom = Math.max(1, exited.length);
  const overtimeLeaverPct = Number(
    ((exited.filter((r) => r.Overtime === 'Yes').length / denom) * 100).toFixed(1)
  );
  const lowSatisfactionLeaverPct = Number(
    ((exited.filter((r) => r.Job_Satisfaction <= 2).length / denom) * 100).toFixed(1)
  );
  const lowManagerRatingLeaverPct = Number(
    ((exited.filter((r) => r.Manager_Rating <= 2).length / denom) * 100).toFixed(1)
  );
  const promotionGap3PlusLeaverPct = Number(
    ((exited.filter((r) => r.Years_Since_Promotion >= 2.5).length / denom) * 100).toFixed(1)
  );

  return {
    scopeLabel: computeScopeLabel(filters),
    headcount: kpis.headcount,
    exits: kpis.exits,
    attritionRatePct: kpis.attritionRate,
    voluntarySharePct: kpis.voluntarySharePct,
    highPerformerAttritionRatePct: kpis.highPerformerAttritionRate,
    highPerformerShareOfExitsPct: kpis.highPerformerShareOfExits,
    overtimeLeaverPct,
    lowSatisfactionLeaverPct,
    lowManagerRatingLeaverPct,
    promotionGap3PlusLeaverPct,
    topDepartment: depts[0]?.label ?? 'N/A',
    topDepartmentRatePct: depts[0]?.attritionRate ?? 0,
    topExitReason: reasons[0]?.reason ?? 'N/A',
  };
}

export function generateStoryNarrative(
  filtered: EmployeeRecord[],
  allRecords: EmployeeRecord[],
  filters: FilterState,
  dateRangeLabel: string
): StoryNarrative {
  const kpis = computeKpis(filtered, allRecords, filters.exitTypeScope);
  const scopeLabel = computeScopeLabel(filters);
  const deptBreakdown = computeDimensionBreakdown(filtered, 'Department', filters.exitTypeScope);
  const levelBreakdown = computeDimensionBreakdown(filtered, 'Job_Level', filters.exitTypeScope);
  const locBreakdown = computeDimensionBreakdown(filtered, 'Location', filters.exitTypeScope);
  const overtimeBuckets = computeDriverBuckets(filtered, 'Overtime', filters.exitTypeScope);
  const satBuckets = computeDriverBuckets(filtered, 'Job_Satisfaction', filters.exitTypeScope);
  const mgrBuckets = computeDriverBuckets(filtered, 'Manager_Rating', filters.exitTypeScope);
  const promoBuckets = computeDriverBuckets(filtered, 'Years_Since_Promotion', filters.exitTypeScope);
  const ctcBuckets = computeDriverBuckets(filtered, 'Annual_CTC_Lakh', filters.exitTypeScope);
  const tenureBuckets = computeDriverBuckets(filtered, 'Tenure_Years', filters.exitTypeScope);
  const reasons = computeExitReasons(filtered, filters.exitTypeScope);

  if (filtered.length === 0) {
    return {
      headline: 'No employee records match the current filter combination.',
      context: `Zero employees fall under ${scopeLabel} for ${dateRangeLabel}.`,
      insight: 'Broaden at least one filter criterion to inspect attrition patterns and driver associations.',
      actions: [
        {
          priority: 'Reset View',
          actionTitle: 'Clear active filter constraints',
          rationale: 'No records are available to evaluate under the current intersection.',
          successMetric: 'Restore full cohort visibility across all departments and levels.',
          timeframe: 'Immediate',
        },
      ],
      businessQuestions: [],
    };
  }

  const topDept = deptBreakdown[0];
  const topLevel = levelBreakdown[0];
  const topLoc = locBreakdown[0];
  const otYes = overtimeBuckets.find((b) => b.bucket === 'Yes');
  const otNo = overtimeBuckets.find((b) => b.bucket === 'No');
  const otRatio =
    otYes && otNo && otNo.attritionRate > 0
      ? Number((otYes.attritionRate / otNo.attritionRate).toFixed(1))
      : 0;

  const lowSat = satBuckets.find((b) => b.bucket === '1 (Low)');
  const highSat = satBuckets.find((b) => b.bucket === '5 (High)');
  const lowMgr = mgrBuckets.find((b) => b.bucket === '1 (Low)');
  const highMgr = mgrBuckets.find((b) => b.bucket === '5 (High)');
  const longPromo = promoBuckets.find((b) => b.bucket === '2.5+ yrs');
  const freshPromo = promoBuckets.find((b) => b.bucket === '< 1 yr');

  const topReason = reasons[0];
  const highPerfReasons = computeExitReasons(
    filtered.filter((r) => r.Performance_Rating >= 4),
    filters.exitTypeScope
  );
  const topHighPerfReason = highPerfReasons[0];

  const deltaVsBaseline = Number((kpis.attritionRate - kpis.baselineAttritionRate).toFixed(1));
  const deltaText =
    filters.department === 'All' &&
    filters.jobLevel === 'All' &&
    filters.location === 'All' &&
    filters.workMode === 'All' &&
    filters.performanceTier === 'All'
      ? 'establishing the organisation-wide benchmark'
      : deltaVsBaseline >= 0
      ? `running ${deltaVsBaseline} percentage points above the ${kpis.baselineAttritionRate}% company baseline`
      : `running ${Math.abs(deltaVsBaseline)} percentage points below the ${kpis.baselineAttritionRate}% company baseline`;

  const headline =
    kpis.exits === 0
      ? `${scopeLabel} recorded 0 exits across ${kpis.headcount} employees during ${dateRangeLabel}.`
      : `${scopeLabel} saw ${kpis.attritionRate}% attrition (${kpis.exits} of ${kpis.headcount}), with ${kpis.voluntarySharePct}% voluntary departures concentrated in ${topDept?.label ?? 'core teams'} and ${topLevel?.label ?? 'key roles'}.`;

  const context = `Across ${kpis.headcount.toLocaleString()} employees in ${scopeLabel} (${dateRangeLabel}), ${kpis.exits.toLocaleString()} employees exited—an attrition rate of ${kpis.attritionRate}% (${deltaText}). Voluntary departures account for ${kpis.voluntaryExits.toLocaleString()} exits (${kpis.voluntarySharePct}% of total exits), compared to ${kpis.involuntaryExits.toLocaleString()} involuntary exits. Leavers averaged ${kpis.avgTenureLeavers} years of tenure versus ${kpis.avgTenureActive} years among retained staff.`;

  const insightParts: string[] = [];
  if (topDept) {
    insightParts.push(
      `Hotspots cluster in ${topDept.label} (${topDept.attritionRate}% attrition, ${topDept.exits} exits)${
        topLevel ? `, ${topLevel.label} (${topLevel.attritionRate}%)` : ''
      }${topLoc ? `, and ${topLoc.label} (${topLoc.attritionRate}%)` : ''}.`
    );
  }
  if (otYes && otNo) {
    insightParts.push(
      `Overtime shows a clear statistical association with turnover: employees working overtime exited at ${otYes.attritionRate}% versus ${otNo.attritionRate}% for non-overtime peers${
        otRatio > 1 ? ` (${otRatio}x higher)` : ''
      }.`
    );
  }
  if (lowSat && highSat && longPromo && freshPromo) {
    insightParts.push(
      `Low job satisfaction (rating 1: ${lowSat.attritionRate}% vs rating 5: ${highSat.attritionRate}%), low manager ratings (${lowMgr?.attritionRate ?? 0}% at rating 1 vs ${highMgr?.attritionRate ?? 0}% at rating 5), and stalled progression (2.5+ years since promotion: ${longPromo.attritionRate}% vs <1 yr: ${freshPromo.attritionRate}%) consistently coincide with elevated exits (associations observed in the cohort, not proven single causes).`
    );
  }
  if (kpis.highPerformerHeadcount > 0) {
    insightParts.push(
      `Strong performers (Performance Rating 4–5) recorded ${kpis.highPerformerAttritionRate}% attrition (${kpis.highPerformerExits} exits, representing ${kpis.highPerformerShareOfExits}% of all exits in this slice)${
        topHighPerfReason ? `, most frequently citing "${topHighPerfReason.reason}" (${topHighPerfReason.count} exits)` : ''
      }.`
    );
  }

  const insight = insightParts.join(' ');

  // Build 3 prioritized practical HR actions tailored to the live drivers
  const actions: RecommendedActionItem[] = [
    {
      priority: 'Action 01',
      actionTitle: `Cap sustained overtime & rebalance workloads in ${topDept?.label ?? 'high-attrition units'}`,
      rationale: `Overtime cohorts exhibit ${otYes?.attritionRate ?? 0}% attrition vs ${otNo?.attritionRate ?? 0}% without overtime, while ${topReason?.reason ?? 'workload/growth'} leads exit reasons.`,
      successMetric: `Reduce overtime headcount share by 25% and cut ${topDept?.label ?? 'department'} voluntary exits by 3 percentage points within 2 quarters.`,
      timeframe: 'Days 1 - 60',
    },
    {
      priority: 'Action 02',
      actionTitle: `Run 90-day career-pathing & market pay calibration for ${topLevel?.label ?? 'mid-level'} strong performers`,
      rationale: `Strong performers (Rating 4–5) exited at ${kpis.highPerformerAttritionRate}%, and employees waiting 2.5+ years without promotion exited at ${longPromo?.attritionRate ?? 0}%.`,
      successMetric: `Review 100% of Rating 4–5 employees with 2.5+ year promotion gaps and improve high-performer retention by 4+ percentage points over 6 months.`,
      timeframe: 'Days 15 - 90',
    },
    {
      priority: 'Action 03',
      actionTitle: `Deploy structured manager coaching & skip-level check-ins in ${topLoc?.label ?? 'hotspot hubs'}`,
      rationale: `Units with Manager Rating 1 experienced ${lowMgr?.attritionRate ?? 0}% attrition compared to ${highMgr?.attritionRate ?? 0}% under top-rated managers.`,
      successMetric: `Lift bottom-quartile Manager Rating teams by +0.6 points and raise quarterly Job Satisfaction scores from ≤2 to ≥3.5.`,
      timeframe: 'Days 30 - 120',
    },
  ];

  const highestPayExit = [...ctcBuckets].sort((a, b) => b.attritionRate - a.attritionRate)[0];
  const highestTenureExit = [...tenureBuckets].sort((a, b) => b.attritionRate - a.attritionRate)[0];

  const businessQuestions = [
    {
      question: '1. What is the overall attrition rate, and how much of it is voluntary?',
      answer: `In ${scopeLabel}, ${kpis.exits} of ${kpis.headcount} employees exited (${kpis.attritionRate}% attrition). ${kpis.voluntaryExits} of those ${kpis.exits} exits (${kpis.voluntarySharePct}%) were voluntary departures, and ${kpis.involuntaryExits} were involuntary.`,
      supportingFigure: `${kpis.attritionRate}% attrition · ${kpis.voluntarySharePct}% voluntary`,
    },
    {
      question: '2. Which departments, job levels and locations have the highest attrition rates?',
      answer: `By department, ${topDept?.label ?? 'N/A'} leads at ${topDept?.attritionRate ?? 0}% (${topDept?.exits ?? 0} exits). By job level, ${topLevel?.label ?? 'N/A'} is highest at ${topLevel?.attritionRate ?? 0}%. By location, ${topLoc?.label ?? 'N/A'} leads at ${topLoc?.attritionRate ?? 0}%.`,
      supportingFigure: `${topDept?.label ?? '-'} ${topDept?.attritionRate ?? 0}% · ${topLevel?.label ?? '-'} ${topLevel?.attritionRate ?? 0}%`,
    },
    {
      question: '3. How are overtime, satisfaction, manager rating, pay, tenure and promotion gap associated with attrition?',
      answer: `Attrition is ${otYes?.attritionRate ?? 0}% with Overtime vs ${otNo?.attritionRate ?? 0}% without; ${lowSat?.attritionRate ?? 0}% at Job Satisfaction 1 vs ${highSat?.attritionRate ?? 0}% at 5; ${lowMgr?.attritionRate ?? 0}% at Manager Rating 1 vs ${highMgr?.attritionRate ?? 0}% at 5; peaks at ${highestPayExit?.attritionRate ?? 0}% in ${highestPayExit?.bucket ?? 'lower'} pay, ${highestTenureExit?.attritionRate ?? 0}% at ${highestTenureExit?.bucket ?? 'early'} tenure, and ${longPromo?.attritionRate ?? 0}% when promotion gap reaches 2.5+ years.`,
      supportingFigure: `OT ${otYes?.attritionRate ?? 0}% vs ${otNo?.attritionRate ?? 0}% · Gap 2.5y+ ${longPromo?.attritionRate ?? 0}%`,
    },
    {
      question: '4. Are strong performers (rating 4 or 5) leaving, and why?',
      answer: `Yes—${kpis.highPerformerExits} of ${kpis.highPerformerHeadcount} strong performers exited (${kpis.highPerformerAttritionRate}% attrition, ${kpis.highPerformerShareOfExits}% of all exits). Their top recorded exit reason is "${topHighPerfReason?.reason ?? 'N/A'}" (${topHighPerfReason?.count ?? 0} exits).`,
      supportingFigure: `${kpis.highPerformerExits} exits (${kpis.highPerformerAttritionRate}%)`,
    },
    {
      question: '5. What three actions should HR take first, and how will success be measured?',
      answer: `1) Cap overtime in ${topDept?.label ?? 'hotspot teams'} (target: -25% OT headcount share); 2) Benchmark pay & unblock promotions for Rating 4–5 talent stuck 2.5+ years (target: +4 pp retention); 3) Coach low-rated managers in ${topLoc?.label ?? 'key hubs'} (target: +0.6 manager score lift).`,
      supportingMetric: '',
      supportingFigure: '3 targeted levers · 60–120d',
    },
  ].map(({ question, answer, supportingFigure }) => ({ question, answer, supportingFigure }));

  return {
    headline,
    context,
    insight,
    actions,
    businessQuestions,
  };
}
