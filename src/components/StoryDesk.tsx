import React, { useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { StoryNarrative } from '../types/hr';

interface StoryDeskProps {
  story: StoryNarrative;
  scopeLabel: string;
}

export const StoryDesk: React.FC<StoryDeskProps> = ({ story, scopeLabel }) => {
  const [showQuestions, setShowQuestions] = useState(true);

  return (
    <section id="story" className="space-y-6">
      {/* Primary Story Narrative: Headline, Context, Insight, Action */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 sm:p-7 print-break-inside-avoid">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 mb-3">
          <span>Executive Story Brief · {scopeLabel}</span>
          <span>Rule-based live synthesis · Numbers match active charts</span>
        </div>

        <h2
          className="text-2xl sm:text-[1.65rem] font-bold tracking-tight text-slate-900 leading-snug max-w-4xl"
          style={{ textWrap: 'balance' }}
        >
          {story.headline}
        </h2>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mt-6 pt-6 border-t border-slate-100">
          <div className="space-y-2">
            <h3 className="text-xs font-semibold tracking-wide text-blue-700">
              01. Context
            </h3>
            <p className="text-sm sm:text-[15px] text-slate-700 leading-relaxed">
              {story.context}
            </p>
          </div>

          <div className="space-y-2">
            <h3 className="text-xs font-semibold tracking-wide text-rose-700">
              02. Insight
            </h3>
            <p className="text-sm sm:text-[15px] text-slate-700 leading-relaxed">
              {story.insight}
            </p>
          </div>
        </div>

        <div className="mt-6 pt-6 border-t border-slate-100">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <h3 className="text-xs font-semibold tracking-wide text-emerald-700">
              03. Recommended Action & Success Measures
            </h3>
            <span className="text-xs text-slate-500">
              Structural interventions only · No individual profiling
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {story.actions.map((action) => (
              <div
                key={action.priority}
                className="bg-slate-50/80 border border-slate-200/80 rounded-lg p-4 flex flex-col justify-between gap-3"
              >
                <div>
                  <div className="flex items-center justify-between text-xs text-slate-500 mb-1.5">
                    <span className="font-semibold text-slate-900">{action.priority}</span>
                    <span className="font-mono tabular-nums">{action.timeframe}</span>
                  </div>
                  <h4 className="text-sm font-semibold text-slate-900 leading-snug">
                    {action.actionTitle}
                  </h4>
                  <p className="text-xs text-slate-600 mt-2 leading-relaxed">
                    {action.rationale}
                  </p>
                </div>
                <div className="pt-2.5 border-t border-slate-200/70 text-xs text-slate-700">
                  <span className="font-semibold text-slate-900">Success KPI: </span>
                  {action.successMetric}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Five Core Business Questions Answer Desk */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 print-break-inside-avoid">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h3 className="text-base font-semibold text-slate-900">
              Five Core Business Questions Answered
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Direct live figures for the filtered selection across all five executive rubric questions
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowQuestions((prev) => !prev)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 no-print"
          >
            {showQuestions ? (
              <>
                Collapse <ChevronUp className="w-3.5 h-3.5" />
              </>
            ) : (
              <>
                Expand <ChevronDown className="w-3.5 h-3.5" />
              </>
            )}
          </button>
        </div>

        {showQuestions && story.businessQuestions.length > 0 && (
          <div className="mt-4 divide-y divide-slate-100">
            {story.businessQuestions.map((item) => (
              <div
                key={item.question}
                className="py-3.5 first:pt-2 last:pb-0 flex flex-col lg:flex-row lg:items-start justify-between gap-3"
              >
                <div className="space-y-1 max-w-4xl">
                  <p className="text-sm font-semibold text-slate-900">{item.question}</p>
                  <p className="text-sm text-slate-600 leading-relaxed">{item.answer}</p>
                </div>
                <span className="text-xs font-mono tabular-nums text-slate-700 shrink-0 lg:text-right">
                  {item.supportingFigure}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
};
