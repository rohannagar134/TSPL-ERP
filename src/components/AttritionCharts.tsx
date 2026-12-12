import React, { useMemo, useState } from 'react';
import {
  DimensionBreakdown,
  DriverBucket,
  DriverKey,
  EmployeeRecord,
  ExitReasonBreakdown,
  FilterState,
  KpiMetrics,
  MonthlyTrendPoint,
} from '../types/hr';
import {
  computeDimensionBreakdown,
  computeDriverBuckets,
  computeExitReasons,
  computeMonthlyTrend,
} from '../utils/analytics';

interface AttritionChartsProps {
  filtered: EmployeeRecord[];
  filters: FilterState;
  kpis: KpiMetrics;
}

const DRIVER_OPTIONS: { key: DriverKey; label: string }[] = [
  { key: 'Overtime', label: 'Overtime' },
  { key: 'Job_Satisfaction', label: 'Satisfaction' },
  { key: 'Manager_Rating', label: 'Manager' },
  { key: 'Years_Since_Promotion', label: 'Promo Gap' },
  { key: 'Annual_CTC_Lakh', label: 'Pay (CTC)' },
  { key: 'Tenure_Years', label: 'Tenure' },
];

const REASON_PALETTE = [
  '#1E3A8A',
  '#2563EB',
  '#0D9488',
  '#D97706',
  '#DC2626',
  '#64748B',
  '#475569',
];

export const AttritionCharts: React.FC<AttritionChartsProps> = ({
  filtered,
  filters,
  kpis,
}) => {
  const [dimension, setDimension] = useState<'Department' | 'Job_Level' | 'Location'>('Department');
  const [hoveredDim, setHoveredDim] = useState<DimensionBreakdown | null>(null);

  const [hoveredMonth, setHoveredMonth] = useState<MonthlyTrendPoint | null>(null);

  const [driverKey, setDriverKey] = useState<DriverKey>('Overtime');
  const [hoveredDriver, setHoveredDriver] = useState<DriverBucket | null>(null);

  const [hoveredReason, setHoveredReason] = useState<ExitReasonBreakdown | null>(null);

  const dimData = useMemo(
    () => computeDimensionBreakdown(filtered, dimension, filters.exitTypeScope),
    [filtered, dimension, filters.exitTypeScope]
  );

  const trendData = useMemo(
    () => computeMonthlyTrend(filtered, filters.exitTypeScope),
    [filtered, filters.exitTypeScope]
  );

  const driverData = useMemo(
    () => computeDriverBuckets(filtered, driverKey, filters.exitTypeScope),
    [filtered, driverKey, filters.exitTypeScope]
  );

  const reasonData = useMemo(
    () => computeExitReasons(filtered, filters.exitTypeScope),
    [filtered, filters.exitTypeScope]
  );

  const highPerfReasons = useMemo(
    () =>
      computeExitReasons(
        filtered.filter((r) => r.Performance_Rating >= 4),
        filters.exitTypeScope
      ),
    [filtered, filters.exitTypeScope]
  );

  const coreDevMetrics = useMemo(() => {
    const others = filtered.filter((r) => r.Performance_Rating < 4);
    const exits = others.filter((r) => {
      if (r.Attrition !== 'Yes') return false;
      if (filters.exitTypeScope === 'All') return true;
      return r.Exit_Type === filters.exitTypeScope;
    });
    const rate = others.length > 0 ? Number(((exits.length / others.length) * 100).toFixed(1)) : 0;
    return { headcount: others.length, exits: exits.length, rate };
  }, [filtered, filters.exitTypeScope]);

  // Dynamic chart takeaways (one clear takeaway per chart)
  const dimTakeaway = useMemo(() => {
    if (dimData.length === 0) return 'No records available in current selection.';
    const top = dimData[0];
    const bottom = dimData[dimData.length - 1];
    return `${top.label} records the highest attrition at ${top.attritionRate}% (${top.exits} exits), compared to ${bottom.label} at ${bottom.attritionRate}%.`;
  }, [dimData]);

  const trendTakeaway = useMemo(() => {
    if (trendData.length === 0) return 'No dated exits recorded in the current selection.';
    const peak = [...trendData].sort((a, b) => b.totalExits - a.totalExits)[0];
    return `Exits peaked in ${peak.monthLabel} (${peak.totalExits} exits; ${peak.voluntaryExits} voluntary), reaching ${kpis.attritionRate}% cumulative attrition.`;
  }, [trendData, kpis.attritionRate]);

  const driverTakeaway = useMemo(() => {
    if (driverData.length === 0) return 'No driver records available.';
    const sorted = [...driverData].filter((d) => d.headcount > 0).sort((a, b) => b.attritionRate - a.attritionRate);
    if (sorted.length < 2) return `Observed attrition in ${sorted[0]?.bucket ?? 'group'}: ${sorted[0]?.attritionRate ?? 0}%.`;
    const high = sorted[0];
    const low = sorted[sorted.length - 1];
    return `Highest turnover appears in "${high.bucket}" (${high.attritionRate}% across ${high.headcount} staff) vs "${low.bucket}" (${low.attritionRate}%).`;
  }, [driverData]);

  const reasonTakeaway = useMemo(() => {
    const top = reasonData[0];
    const topHp = highPerfReasons[0];
    if (!top) return 'No exited employee records match this filter.';
    return `"${top.reason}" accounts for ${top.sharePct}% of exits (${top.count}); strong performers (Rating 4–5) exited at ${kpis.highPerformerAttritionRate}%${
      topHp ? `, led by "${topHp.reason}"` : ''
    }.`;
  }, [reasonData, highPerfReasons, kpis.highPerformerAttritionRate]);

  const maxDimRate = Math.max(25, ...dimData.map((d) => d.attritionRate));
  const maxMonthExits = Math.max(5, ...trendData.map((m) => m.totalExits));
  const maxDriverRate = Math.max(25, ...driverData.map((d) => d.attritionRate));

  // Donut arc calculation
  const donutSegments = useMemo(() => {
    const total = reasonData.reduce((s, r) => s + r.count, 0);
    if (total === 0) return [];
    let cumulativeAngle = 0;
    return reasonData.slice(0, 6).map((item, idx) => {
      const fraction = item.count / total;
      const startAngle = cumulativeAngle;
      const endAngle = cumulativeAngle + fraction * 360;
      cumulativeAngle = endAngle;
      return {
        ...item,
        color: REASON_PALETTE[idx % REASON_PALETTE.length],
        startAngle,
        endAngle,
      };
    });
  }, [reasonData]);

  return (
    <section id="analytics" className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 border-b border-slate-200 pb-3">
        <div>
          <h2 className="text-xl font-semibold tracking-tight text-slate-900">
            Visual Diagnostics
          </h2>
          <p className="text-sm text-slate-600 mt-0.5">
            Four complementary chart views answering where exits concentrate, when they occurred, and which workplace drivers align with departures.
          </p>
        </div>
        <span className="text-xs font-mono text-slate-500 tabular-nums shrink-0">
          {filtered.length.toLocaleString()} employees · {kpis.exits.toLocaleString()} exits
        </span>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Chart 1: Ranked Horizontal Bar Chart */}
        <article className="bg-white border border-slate-200/90 hover:border-slate-300 transition-colors rounded-xl p-5 sm:p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04)] flex flex-col justify-between print-break-inside-avoid">
          <div>
            <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
              <div>
                <h3 className="text-base font-semibold text-slate-900">
                  1. Attrition Hotspots by {dimension.replace('_', ' ')}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Ranked attrition rate (%) with voluntary vs involuntary split
                </p>
              </div>
              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg no-print">
                {(['Department', 'Job_Level', 'Location'] as const).map((dim) => (
                  <button
                    key={dim}
                    type="button"
                    onClick={() => setDimension(dim)}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                      dimension === dim
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {dim.replace('_', ' ')}
                  </button>
                ))}
              </div>
            </div>

            {dimData.length === 0 ? (
              <div className="h-56 flex items-center justify-center text-sm text-slate-500">
                No rows match active filters.
              </div>
            ) : (
              <div className="space-y-3 mt-4">
                {dimData.map((row) => {
                  const barWidthPct = Math.min(100, (row.attritionRate / maxDimRate) * 100);
                  const volPart =
                    row.exits > 0 ? (row.voluntaryExits / row.exits) * barWidthPct : 0;
                  const involPart = barWidthPct - volPart;
                  const isElevated = row.attritionRate > kpis.baselineAttritionRate;

                  return (
                    <div
                      key={row.label}
                      onMouseEnter={() => setHoveredDim(row)}
                      onMouseLeave={() => setHoveredDim(null)}
                      className="group cursor-default"
                    >
                      <div className="flex items-center justify-between text-xs mb-1 gap-2">
                        <span className="font-medium text-slate-800 truncate">
                          {row.label}
                        </span>
                        <span className="font-mono tabular-nums text-slate-600 shrink-0">
                          <strong className={isElevated ? 'text-rose-700' : 'text-slate-900'}>
                            {row.attritionRate}%
                          </strong>{' '}
                          <span className="text-slate-400">
                            ({row.exits}/{row.headcount})
                          </span>
                        </span>
                      </div>
                      <div className="h-5 w-full bg-slate-100 rounded-md overflow-hidden flex items-center">
                        <div
                          className="h-full bg-blue-700 transition-all duration-200"
                          style={{ width: `${volPart}%` }}
                          title={`Voluntary exits: ${row.voluntaryExits}`}
                        />
                        <div
                          className="h-full bg-amber-500 transition-all duration-200"
                          style={{ width: `${involPart}%` }}
                          title={`Involuntary exits: ${row.involuntaryExits}`}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="mt-5 pt-3 border-t border-slate-100 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
              <div className="flex items-center gap-4">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-blue-700 inline-block" />
                  Voluntary
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-amber-500 inline-block" />
                  Involuntary
                </span>
              </div>
              {hoveredDim && (
                <span className="font-mono tabular-nums text-slate-700">
                  {hoveredDim.label}: {hoveredDim.voluntaryExits} vol · {hoveredDim.involuntaryExits} invol · Avg tenure {hoveredDim.avgTenureLeavers}y
                </span>
              )}
            </div>
            <p className="text-xs text-slate-700 bg-slate-50/90 border border-slate-200/70 px-3.5 py-2.5 rounded-lg">
              <strong className="font-semibold text-slate-900">Takeaway:</strong> {dimTakeaway}
            </p>
          </div>
        </article>

        {/* Chart 2: Monthly Area & Line Trend Chart */}
        <article className="bg-white border border-slate-200/90 hover:border-slate-300 transition-colors rounded-xl p-5 sm:p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04)] flex flex-col justify-between print-break-inside-avoid">
          <div>
            <div className="flex items-center justify-between gap-3 mb-3">
              <div>
                <h3 className="text-base font-semibold text-slate-900">
                  2. Monthly Exit Trajectory
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Monthly voluntary & involuntary exits with cumulative attrition curve
                </p>
              </div>
              {hoveredMonth && (
                <span className="text-xs font-mono tabular-nums text-slate-700">
                  {hoveredMonth.monthLabel}: {hoveredMonth.totalExits} exits ({hoveredMonth.cumulativeAttritionRate}% cum.)
                </span>
              )}
            </div>

            {trendData.length === 0 ? (
              <div className="h-56 flex items-center justify-center text-sm text-slate-500">
                No dated exit records match active filters.
              </div>
            ) : (
              <div className="mt-4">
                <svg
                  viewBox="0 0 560 215"
                  className="w-full h-56 overflow-visible"
                  role="img"
                  aria-label="Monthly exits and cumulative attrition trend"
                >
                  {/* Horizontal grid lines */}
                  {[0, 0.25, 0.5, 0.75, 1].map((t) => {
                    const y = 175 - t * 145;
                    const val = Math.round(t * maxMonthExits);
                    return (
                      <g key={t}>
                        <line
                          x1={38}
                          y1={y}
                          x2={540}
                          y2={y}
                          stroke="#E2E8F0"
                          strokeDasharray={t === 0 ? undefined : '3 3'}
                        />
                        <text
                          x={30}
                          y={y + 4}
                          textAnchor="end"
                          className="fill-slate-400 text-[10px] font-mono tabular-nums"
                        >
                          {val}
                        </text>
                      </g>
                    );
                  })}

                  {/* Bars for monthly exits + cumulative line */}
                  {(() => {
                    const count = trendData.length;
                    const plotWidth = 492;
                    const step = plotWidth / Math.max(1, count);
                    const barW = Math.min(26, Math.max(10, step * 0.54));
                    const maxCum = Math.max(
                      10,
                      ...trendData.map((d) => d.cumulativeAttritionRate)
                    );

                    const linePoints = trendData
                      .map((pt, i) => {
                        const cx = 44 + i * step + step / 2;
                        const cy = 175 - (pt.cumulativeAttritionRate / maxCum) * 145;
                        return `${cx},${cy}`;
                      })
                      .join(' ');

                    return (
                      <>
                        {trendData.map((pt, i) => {
                          const cx = 44 + i * step + step / 2;
                          const x = cx - barW / 2;
                          const totalH = (pt.totalExits / maxMonthExits) * 145;
                          const volH = (pt.voluntaryExits / maxMonthExits) * 145;
                          const involH = Math.max(0, totalH - volH);
                          const isHovered = hoveredMonth?.monthKey === pt.monthKey;

                          return (
                            <g
                              key={pt.monthKey}
                              onMouseEnter={() => setHoveredMonth(pt)}
                              onMouseLeave={() => setHoveredMonth(null)}
                              className="cursor-pointer"
                            >
                              <rect
                                x={cx - step / 2}
                                y={20}
                                width={step}
                                height={175}
                                fill={isHovered ? 'rgba(241, 245, 249, 0.7)' : 'transparent'}
                              />
                              {/* Voluntary bottom bar */}
                              <rect
                                x={x}
                                y={175 - volH}
                                width={barW}
                                height={volH}
                                rx={2}
                                fill="#1D4ED8"
                                opacity={isHovered ? 1 : 0.88}
                              />
                              {/* Involuntary stacked top bar */}
                              {involH > 0 && (
                                <rect
                                  x={x}
                                  y={175 - volH - involH}
                                  width={barW}
                                  height={involH}
                                  rx={2}
                                  fill="#D97706"
                                  opacity={isHovered ? 1 : 0.9}
                                />
                              )}
                              <text
                                x={cx}
                                y={194}
                                textAnchor="middle"
                                className="fill-slate-500 text-[9.5px] font-mono"
                              >
                                {pt.monthLabel.replace(" '", "'")}
                              </text>
                            </g>
                          );
                        })}

                        {/* Cumulative Attrition Rate Line */}
                        <polyline
                          fill="none"
                          stroke="#0F172A"
                          strokeWidth={2}
                          points={linePoints}
                        />
                        {trendData.map((pt, i) => {
                          const cx = 44 + i * step + step / 2;
                          const cy = 175 - (pt.cumulativeAttritionRate / maxCum) * 145;
                          return (
                            <circle
                              key={`dot-${pt.monthKey}`}
                              cx={cx}
                              cy={cy}
                              r={hoveredMonth?.monthKey === pt.monthKey ? 4.5 : 3}
                              fill="#0F172A"
                              stroke="#FFFFFF"
                              strokeWidth={1.5}
                              pointerEvents="none"
                            />
                          );
                        })}
                      </>
                    );
                  })()}
                </svg>
              </div>
            )}
          </div>

          <div className="mt-4 pt-3 border-t border-slate-100 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
              <div className="flex items-center gap-4">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-blue-700 inline-block" />
                  Voluntary Exits
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-amber-600 inline-block" />
                  Involuntary Exits
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-3 h-0.5 bg-slate-900 inline-block" />
                  Cumulative Rate
                </span>
              </div>
            </div>
            <p className="text-xs text-slate-700 bg-slate-50/90 border border-slate-200/70 px-3.5 py-2.5 rounded-lg">
              <strong className="font-semibold text-slate-900">Takeaway:</strong> {trendTakeaway}
            </p>
          </div>
        </article>

        {/* Chart 3: Driver Association Vertical Column Chart */}
        <article className="bg-white border border-slate-200/90 hover:border-slate-300 transition-colors rounded-xl p-5 sm:p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04)] flex flex-col justify-between print-break-inside-avoid">
          <div>
            <div className="flex flex-col gap-2 mb-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-base font-semibold text-slate-900">
                  3. Driver Associations with Attrition
                </h3>
                {hoveredDriver && (
                  <span className="text-xs font-mono tabular-nums text-slate-700">
                    {hoveredDriver.bucket}: {hoveredDriver.attritionRate}% ({hoveredDriver.exits}/{hoveredDriver.headcount})
                  </span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg no-print">
                {DRIVER_OPTIONS.map((opt) => (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => setDriverKey(opt.key)}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                      driverKey === opt.key
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {driverData.length === 0 ? (
              <div className="h-56 flex items-center justify-center text-sm text-slate-500">
                No records available.
              </div>
            ) : (
              <div className="mt-4">
                <svg
                  viewBox="0 0 540 210"
                  className="w-full h-52 overflow-visible"
                  role="img"
                  aria-label="Attrition rate across workplace drivers"
                >
                  {[0, 0.25, 0.5, 0.75, 1].map((t) => {
                    const y = 168 - t * 135;
                    const val = Math.round(t * maxDriverRate);
                    return (
                      <g key={t}>
                        <line
                          x1={40}
                          y1={y}
                          x2={525}
                          y2={y}
                          stroke="#E2E8F0"
                          strokeDasharray={t === 0 ? undefined : '3 3'}
                        />
                        <text
                          x={32}
                          y={y + 4}
                          textAnchor="end"
                          className="fill-slate-400 text-[10px] font-mono tabular-nums"
                        >
                          {val}%
                        </text>
                      </g>
                    );
                  })}

                  {/* Baseline dashed reference line */}
                  {(() => {
                    const baseY = 168 - Math.min(1, kpis.baselineAttritionRate / maxDriverRate) * 135;
                    return (
                      <line
                        x1={40}
                        y1={baseY}
                        x2={525}
                        y2={baseY}
                        stroke="#DC2626"
                        strokeWidth={1.25}
                        strokeDasharray="4 4"
                      />
                    );
                  })()}

                  {driverData.map((item, idx) => {
                    const slotW = 480 / driverData.length;
                    const cx = 44 + idx * slotW + slotW / 2;
                    const barW = Math.min(54, slotW * 0.56);
                    const totalH = (item.attritionRate / maxDriverRate) * 135;
                    const volH = (item.voluntaryRate / maxDriverRate) * 135;
                    const isElevated = item.attritionRate > kpis.baselineAttritionRate;

                    return (
                      <g
                        key={item.bucket}
                        onMouseEnter={() => setHoveredDriver(item)}
                        onMouseLeave={() => setHoveredDriver(null)}
                        className="cursor-pointer"
                      >
                        <rect
                          x={cx - barW / 2}
                          y={168 - totalH}
                          width={barW}
                          height={totalH}
                          rx={4}
                          fill={isElevated ? '#DC2626' : '#334155'}
                          opacity={0.88}
                        />
                        <rect
                          x={cx - barW / 2}
                          y={168 - volH}
                          width={barW}
                          height={volH}
                          rx={4}
                          fill={isElevated ? '#B91C1C' : '#1E3A8A'}
                        />
                        <text
                          x={cx}
                          y={Math.max(18, 168 - totalH - 6)}
                          textAnchor="middle"
                          className="fill-slate-900 text-[11px] font-mono font-semibold tabular-nums"
                        >
                          {item.attritionRate}%
                        </text>
                        <text
                          x={cx}
                          y={186}
                          textAnchor="middle"
                          className="fill-slate-700 text-[11px] font-medium"
                        >
                          {item.bucket}
                        </text>
                        <text
                          x={cx}
                          y={201}
                          textAnchor="middle"
                          className="fill-slate-400 text-[10px] font-mono tabular-nums"
                        >
                          n={item.headcount}
                        </text>
                      </g>
                    );
                  })}
                </svg>
              </div>
            )}
          </div>

          <div className="mt-4 pt-3 border-t border-slate-100 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
              <div className="flex items-center gap-4">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-red-700 inline-block" />
                  Above Org Baseline ({kpis.baselineAttritionRate}%)
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-blue-900 inline-block" />
                  At / Below Baseline
                </span>
              </div>
              <span className="text-[11px] text-slate-400">Associations only</span>
            </div>
            <p className="text-xs text-slate-700 bg-slate-50/90 border border-slate-200/70 px-3.5 py-2.5 rounded-lg">
              <strong className="font-semibold text-slate-900">Takeaway:</strong> {driverTakeaway}
            </p>
          </div>
        </article>

        {/* Chart 4: Donut Composition + Strong Performers Comparison */}
        <article className="bg-white border border-slate-200/90 hover:border-slate-300 transition-colors rounded-xl p-5 sm:p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04)] flex flex-col justify-between print-break-inside-avoid">
          <div>
            <div className="flex items-center justify-between gap-3 mb-3">
              <div>
                <h3 className="text-base font-semibold text-slate-900">
                  4. Exit Reasons & Strong Performers (Rating 4–5)
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Distribution of recorded exit reasons alongside high-performer departure rates
                </p>
              </div>
              {hoveredReason && (
                <span className="text-xs font-mono tabular-nums text-slate-700">
                  {hoveredReason.reason}: {hoveredReason.count} ({hoveredReason.sharePct}%)
                </span>
              )}
            </div>

            {reasonData.length === 0 ? (
              <div className="h-56 flex items-center justify-center text-sm text-slate-500">
                No exited employees match active filters.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-5 items-center mt-4">
                {/* Donut Chart */}
                <div className="sm:col-span-5 flex flex-col items-center">
                  <svg viewBox="0 0 180 180" className="w-44 h-44" role="img" aria-label="Exit reasons donut chart">
                    <circle cx="90" cy="90" r="62" fill="none" stroke="#F1F5F9" strokeWidth="24" />
                    {donutSegments.map((seg) => {
                      const r = 62;
                      const circumference = 2 * Math.PI * r;
                      const angleSpan = seg.endAngle - seg.startAngle;
                      const dash = (angleSpan / 360) * circumference;
                      const offset = -((seg.startAngle / 360) * circumference);
                      return (
                        <circle
                          key={seg.reason}
                          cx="90"
                          cy="90"
                          r={r}
                          fill="none"
                          stroke={seg.color}
                          strokeWidth="24"
                          strokeDasharray={`${dash} ${circumference}`}
                          strokeDashoffset={offset}
                          transform="rotate(-90 90 90)"
                          onMouseEnter={() => setHoveredReason(seg)}
                          onMouseLeave={() => setHoveredReason(null)}
                          className="cursor-pointer transition-opacity hover:opacity-80"
                        />
                      );
                    })}
                    <text
                      x="90"
                      y="86"
                      textAnchor="middle"
                      className="fill-slate-900 text-xl font-bold font-mono tabular-nums"
                    >
                      {kpis.exits}
                    </text>
                    <text
                      x="90"
                      y="104"
                      textAnchor="middle"
                      className="fill-slate-500 text-[10px]"
                    >
                      Total Exits
                    </text>
                  </svg>
                </div>

                {/* Exit Reason Legend + Strong Performer Comparison */}
                <div className="sm:col-span-7 space-y-4">
                  <div className="space-y-1.5">
                    {donutSegments.map((seg) => (
                      <div
                        key={seg.reason}
                        onMouseEnter={() => setHoveredReason(seg)}
                        onMouseLeave={() => setHoveredReason(null)}
                        className="flex items-center justify-between text-xs py-0.5 cursor-default"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className="w-2.5 h-2.5 rounded-xs shrink-0"
                            style={{ backgroundColor: seg.color }}
                          />
                          <span className="text-slate-700 truncate">{seg.reason}</span>
                        </div>
                        <span className="font-mono tabular-nums text-slate-900 shrink-0 ml-2">
                          {seg.sharePct}%{' '}
                          <span className="text-slate-400">({seg.count})</span>
                        </span>
                      </div>
                    ))}
                  </div>

                  {/* Strong Performers vs Core/Dev Split */}
                  <div className="pt-3 border-t border-slate-100 space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-slate-800">
                        Strong Performers (Rating 4–5)
                      </span>
                      <span className="font-mono tabular-nums font-semibold text-rose-700">
                        {kpis.highPerformerAttritionRate}%{' '}
                        <span className="text-slate-400 font-normal">
                          ({kpis.highPerformerExits}/{kpis.highPerformerHeadcount})
                        </span>
                      </span>
                    </div>
                    <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-rose-600 rounded-full"
                        style={{ width: `${Math.min(100, kpis.highPerformerAttritionRate * 2.5)}%` }}
                      />
                    </div>
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-slate-700">
                        Core & Developing (Rating 1–3)
                      </span>
                      <span className="font-mono tabular-nums font-semibold text-slate-800">
                        {coreDevMetrics.rate}%{' '}
                        <span className="text-slate-400 font-normal">
                          ({coreDevMetrics.exits}/{coreDevMetrics.headcount})
                        </span>
                      </span>
                    </div>
                    <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-slate-600 rounded-full"
                        style={{ width: `${Math.min(100, coreDevMetrics.rate * 2.5)}%` }}
                      />
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>

          <div className="mt-4 pt-3 border-t border-slate-100">
            <p className="text-xs text-slate-700 bg-slate-50/90 border border-slate-200/70 px-3.5 py-2.5 rounded-lg">
              <strong className="font-semibold text-slate-900">Takeaway:</strong> {reasonTakeaway}
            </p>
          </div>
        </article>
      </div>
    </section>
  );
};
