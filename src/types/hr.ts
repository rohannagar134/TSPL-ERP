export interface EmployeeRecord {
  Employee_ID: string;
  Department: string;
  Job_Level: string;
  Location: string;
  Gender: string;
  Age: number;
  Tenure_Years: number;
  Annual_CTC_Lakh: number;
  Work_Mode: string;
  Commute_Minutes: number;
  Overtime: 'Yes' | 'No';
  Job_Satisfaction: number;
  Work_Life_Balance: number;
  Manager_Rating: number;
  Performance_Rating: number;
  Years_Since_Promotion: number;
  Training_Hours: number;
  Attrition: 'Yes' | 'No';
  Exit_Date: string | null;
  Exit_Type: 'Voluntary' | 'Involuntary' | null;
  Exit_Reason: string | null;
}

export type PerformanceTierFilter = 'All' | 'Strong (4-5)' | 'Core (3)' | 'Developing (1-2)';
export type ExitTypeScopeFilter = 'All' | 'Voluntary' | 'Involuntary';

export interface FilterState {
  department: string;
  jobLevel: string;
  location: string;
  workMode: string;
  performanceTier: PerformanceTierFilter;
  exitTypeScope: ExitTypeScopeFilter;
}

export interface KpiMetrics {
  headcount: number;
  activeCount: number;
  exits: number;
  voluntaryExits: number;
  involuntaryExits: number;
  voluntarySharePct: number;
  attritionRate: number;
  baselineAttritionRate: number;
  avgTenureLeavers: number;
  avgTenureActive: number;
  highPerformerHeadcount: number;
  highPerformerExits: number;
  highPerformerAttritionRate: number;
  highPerformerShareOfExits: number;
}

export interface DimensionBreakdown {
  label: string;
  headcount: number;
  exits: number;
  voluntaryExits: number;
  involuntaryExits: number;
  attritionRate: number;
  avgTenureLeavers: number;
  highPerformerExits: number;
}

export interface MonthlyTrendPoint {
  monthKey: string;
  monthLabel: string;
  totalExits: number;
  voluntaryExits: number;
  involuntaryExits: number;
  cumulativeAttritionRate: number;
}

export interface DriverBucket {
  bucket: string;
  headcount: number;
  exits: number;
  attritionRate: number;
  voluntaryRate: number;
}

export type DriverKey =
  | 'Overtime'
  | 'Job_Satisfaction'
  | 'Manager_Rating'
  | 'Years_Since_Promotion'
  | 'Annual_CTC_Lakh'
  | 'Tenure_Years';

export interface ExitReasonBreakdown {
  reason: string;
  count: number;
  sharePct: number;
  highPerformerCount: number;
  voluntaryCount: number;
}

export interface RecommendedActionItem {
  priority: string;
  actionTitle: string;
  rationale: string;
  successMetric: string;
  timeframe: string;
}

export interface StoryNarrative {
  headline: string;
  context: string;
  insight: string;
  actions: RecommendedActionItem[];
  businessQuestions: {
    question: string;
    answer: string;
    supportingFigure: string;
  }[];
}

export interface CohortTriagePayload {
  scopeLabel: string;
  headcount: number;
  exits: number;
  attritionRatePct: number;
  voluntarySharePct: number;
  highPerformerAttritionRatePct: number;
  highPerformerShareOfExitsPct: number;
  overtimeLeaverPct: number;
  lowSatisfactionLeaverPct: number;
  lowManagerRatingLeaverPct: number;
  promotionGap3PlusLeaverPct: number;
  topDepartment: string;
  topDepartmentRatePct: number;
  topExitReason: string;
}

export interface DecisionNoulResult {
  type: 'noul';
  noul: number;
  confidence: number;
}

export interface DecisionChoiceResult {
  type: 'choice';
  choice: string;
  probabilities: Record<string, number>;
  confidence: number;
}

export interface DecisionScoreResult {
  type: 'score';
  score: number;
  legend: Record<string, string>;
  probabilities: Record<string, number>;
  confidence: number;
}

export interface CohortDecisionTriageResponse {
  model: string;
  evaluatedAt: string;
  totalOutputTokens: number;
  answers: {
    requires_immediate_intervention?: DecisionNoulResult;
    high_performer_drain_flag?: DecisionNoulResult;
    primary_retention_lever?: DecisionChoiceResult;
    attrition_urgency_rubric?: DecisionScoreResult;
  };
}

export interface ExitNoteDecisionResponse {
  model: string;
  evaluatedAt: string;
  totalOutputTokens: number;
  answers: {
    is_systemic_risk?: DecisionNoulResult;
    exit_driver_category?: DecisionChoiceResult;
    intervention_urgency?: DecisionScoreResult;
  };
}

export interface DatasetMeta {
  fileName: string;
  sourceType: 'firebase' | 'xlsx' | 'builtin' | 'uploaded';
  sheetName?: string;
  totalRecords: number;
  dateRangeLabel: string;
  loadedAt: string;
}
