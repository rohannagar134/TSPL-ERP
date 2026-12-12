import { EmployeeRecord } from '../types/hr';

function createRng(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pickWeighted<T>(rng: () => number, items: { value: T; weight: number }[]): T {
  const total = items.reduce((sum, item) => sum + item.weight, 0);
  let r = rng() * total;
  for (const item of items) {
    r -= item.weight;
    if (r <= 0) return item.value;
  }
  return items[items.length - 1].value;
}

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

const DEPARTMENTS = [
  { value: 'Engineering', weight: 28 },
  { value: 'Sales', weight: 22 },
  { value: 'Customer Support', weight: 18 },
  { value: 'Operations', weight: 15 },
  { value: 'Product', weight: 9 },
  { value: 'People & Finance', weight: 8 },
];

const JOB_LEVELS = [
  { value: 'L1 Associate', weight: 30 },
  { value: 'L2 Senior Associate', weight: 36 },
  { value: 'L3 Manager', weight: 22 },
  { value: 'L4 Senior Lead', weight: 12 },
];

const LOCATIONS = [
  { value: 'Bengaluru', weight: 32 },
  { value: 'Gurugram', weight: 22 },
  { value: 'Mumbai', weight: 18 },
  { value: 'Hyderabad', weight: 16 },
  { value: 'Pune', weight: 12 },
];

const GENDERS = [
  { value: 'Female', weight: 43 },
  { value: 'Male', weight: 55 },
  { value: 'Non-Binary', weight: 2 },
];

const WORK_MODES = [
  { value: 'Hybrid', weight: 52 },
  { value: 'Onsite', weight: 33 },
  { value: 'Remote', weight: 15 },
];

const DEPT_ATTRITION_BASE: Record<string, number> = {
  Sales: 0.145,
  'Customer Support': 0.135,
  Engineering: 0.105,
  Operations: 0.085,
  Product: 0.075,
  'People & Finance': 0.055,
};

const LEVEL_ATTRITION_MOD: Record<string, number> = {
  'L1 Associate': 0.04,
  'L2 Senior Associate': 0.055,
  'L3 Manager': -0.015,
  'L4 Senior Lead': -0.035,
};

const LOCATION_ATTRITION_MOD: Record<string, number> = {
  Bengaluru: 0.03,
  Gurugram: 0.025,
  Mumbai: 0.01,
  Hyderabad: -0.015,
  Pune: -0.02,
};

const CTC_BY_LEVEL: Record<string, [number, number]> = {
  'L1 Associate': [4.8, 9.2],
  'L2 Senior Associate': [9.0, 16.5],
  'L3 Manager': [16.0, 27.0],
  'L4 Senior Lead': [26.0, 44.0],
};

// Fiscal year: 2025-04-01 to 2026-03-31 (12 months)
const FISCAL_MONTHS = [
  { year: 2025, month: 4, days: 30, weight: 8 },
  { year: 2025, month: 5, days: 31, weight: 9 },
  { year: 2025, month: 6, days: 30, weight: 11 },
  { year: 2025, month: 7, days: 31, weight: 10 },
  { year: 2025, month: 8, days: 31, weight: 8 },
  { year: 2025, month: 9, days: 30, weight: 9 },
  { year: 2025, month: 10, days: 31, weight: 7 },
  { year: 2025, month: 11, days: 30, weight: 7 },
  { year: 2025, month: 12, days: 31, weight: 6 },
  { year: 2026, month: 1, days: 31, weight: 9 },
  { year: 2026, month: 2, days: 28, weight: 8 },
  { year: 2026, month: 3, days: 31, weight: 10 },
];

export function generateDefaultDataset(): EmployeeRecord[] {
  const rng = createRng(20260401);
  const records: EmployeeRecord[] = [];

  for (let i = 1; i <= 1200; i++) {
    const Employee_ID = `EMP-${String(1000 + i).padStart(4, '0')}`;
    const Department = pickWeighted(rng, DEPARTMENTS);
    const Job_Level = pickWeighted(rng, JOB_LEVELS);
    const Location = pickWeighted(rng, LOCATIONS);
    const Gender = pickWeighted(rng, GENDERS);

    const baseAgeByLevel: Record<string, number> = {
      'L1 Associate': 24,
      'L2 Senior Associate': 28,
      'L3 Manager': 33,
      'L4 Senior Lead': 39,
    };
    const Age = clamp(
      Math.round(baseAgeByLevel[Job_Level] + (rng() - 0.35) * 8),
      21,
      58
    );

    const rawTenure =
      Job_Level === 'L1 Associate'
        ? 0.4 + rng() * 3.2
        : Job_Level === 'L2 Senior Associate'
        ? 0.8 + rng() * 5.2
        : Job_Level === 'L3 Manager'
        ? 2.0 + rng() * 7.5
        : 3.5 + rng() * 9.5;
    const Tenure_Years = Number(rawTenure.toFixed(1));

    const [ctcMin, ctcMax] = CTC_BY_LEVEL[Job_Level];
    const deptPayFactor =
      Department === 'Engineering' || Department === 'Product'
        ? 1.15
        : Department === 'Customer Support'
        ? 0.84
        : 1.0;
    const Annual_CTC_Lakh = Number(
      ((ctcMin + rng() * (ctcMax - ctcMin)) * deptPayFactor).toFixed(1)
    );

    const Work_Mode =
      Department === 'Operations'
        ? pickWeighted(rng, [
            { value: 'Onsite', weight: 65 },
            { value: 'Hybrid', weight: 30 },
            { value: 'Remote', weight: 5 },
          ])
        : pickWeighted(rng, WORK_MODES);

    const Commute_Minutes =
      Work_Mode === 'Remote'
        ? 0
        : Math.round(15 + rng() * (Location === 'Bengaluru' || Location === 'Mumbai' ? 65 : 45));

    const overtimeProb =
      Department === 'Sales' || Department === 'Customer Support'
        ? 0.38
        : Department === 'Engineering'
        ? 0.31
        : 0.18;
    const Overtime: 'Yes' | 'No' = rng() < overtimeProb ? 'Yes' : 'No';

    const Job_Satisfaction = clamp(
      Math.round(
        (Overtime === 'Yes' ? 2.5 : 3.55) + (rng() - 0.5) * 2.6
      ),
      1,
      5
    );

    const Work_Life_Balance = clamp(
      Math.round(
        (Overtime === 'Yes' ? 2.15 : 3.65) + (rng() - 0.5) * 2.2
      ),
      1,
      5
    );

    const Manager_Rating = clamp(
      Math.round(3.35 + (rng() - 0.48) * 2.6),
      1,
      5
    );

    const Performance_Rating = pickWeighted(rng, [
      { value: 1, weight: 4 },
      { value: 2, weight: 11 },
      { value: 3, weight: 46 },
      { value: 4, weight: 28 },
      { value: 5, weight: 11 },
    ]);

    const Years_Since_Promotion = Number(
      clamp(
        rng() * Math.min(Tenure_Years, 5.5) + (Performance_Rating >= 4 && rng() < 0.3 ? 1.2 : 0),
        0,
        6.0
      ).toFixed(1)
    );

    const Training_Hours = Math.round(
      8 + rng() * 48 + (Performance_Rating >= 4 ? 8 : 0)
    );

    // Structural attrition risk model (strictly non-demographic, no age/gender bias)
    let exitProb = DEPT_ATTRITION_BASE[Department] ?? 0.09;
    exitProb += LEVEL_ATTRITION_MOD[Job_Level] ?? 0;
    exitProb += LOCATION_ATTRITION_MOD[Location] ?? 0;

    if (Overtime === 'Yes') exitProb += 0.115;
    if (Job_Satisfaction <= 2) exitProb += 0.125;
    else if (Job_Satisfaction === 3) exitProb += 0.02;
    else if (Job_Satisfaction >= 4) exitProb -= 0.045;

    if (Manager_Rating <= 2) exitProb += 0.095;
    else if (Manager_Rating >= 4) exitProb -= 0.025;

    if (Years_Since_Promotion >= 3.0) exitProb += 0.085;
    else if (Years_Since_Promotion >= 2.0) exitProb += 0.03;

    if (Work_Mode === 'Onsite' && Commute_Minutes > 55) exitProb += 0.035;
    if (Tenure_Years < 1.5) exitProb += 0.04;
    if (Tenure_Years >= 5.0) exitProb -= 0.035;

    // Strong performers (4 or 5) stay when satisfied & promoted, but leave rapidly when promotion gap + overtime + pay lag stack up
    if (Performance_Rating >= 4) {
      if (Years_Since_Promotion >= 2.5 || Overtime === 'Yes' || Annual_CTC_Lakh < (ctcMin + ctcMax) * 0.48) {
        exitProb += 0.055;
      } else {
        exitProb -= 0.045;
      }
    }

    if (Performance_Rating === 1) {
      exitProb += 0.14; // involuntary performance separation risk
    }

    exitProb = clamp(exitProb, 0.02, 0.72);
    const Attrition: 'Yes' | 'No' = rng() < exitProb ? 'Yes' : 'No';

    let Exit_Date: string | null = null;
    let Exit_Type: 'Voluntary' | 'Involuntary' | null = null;
    let Exit_Reason: string | null = null;

    if (Attrition === 'Yes') {
      const mPick = pickWeighted(
        rng,
        FISCAL_MONTHS.map((m) => ({ value: m, weight: m.weight }))
      );
      const day = Math.floor(1 + rng() * mPick.days);
      Exit_Date = `${mPick.year}-${String(mPick.month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;

      const involuntaryProb =
        Performance_Rating <= 1 ? 0.85 : Performance_Rating === 2 ? 0.45 : 0.08;
      Exit_Type = rng() < involuntaryProb ? 'Involuntary' : 'Voluntary';

      if (Exit_Type === 'Involuntary') {
        Exit_Reason =
          Performance_Rating <= 2
            ? pickWeighted(rng, [
                { value: 'Performance Exit', weight: 75 },
                { value: 'Policy / Attendance', weight: 15 },
                { value: 'Restructuring', weight: 10 },
              ])
            : pickWeighted(rng, [
                { value: 'Restructuring', weight: 65 },
                { value: 'Role Elimination', weight: 35 },
              ]);
      } else {
        // Voluntary exit reason aligned with structural experience signals
        const reasonWeights: { value: string; weight: number }[] = [
          {
            value: 'Career Growth & Promotion Gap',
            weight: Years_Since_Promotion >= 2.5 ? 42 : 18,
          },
          {
            value: 'Compensation & Pay Equity',
            weight: Annual_CTC_Lakh < (ctcMin + ctcMax) * 0.52 ? 36 : 16,
          },
          {
            value: 'Workload & Burnout',
            weight: Overtime === 'Yes' || Work_Life_Balance <= 2 ? 38 : 10,
          },
          {
            value: 'Manager Relationship',
            weight: Manager_Rating <= 2 ? 34 : 7,
          },
          {
            value: 'Relocation / Commute',
            weight: Commute_Minutes > 50 ? 18 : 6,
          },
          {
            value: 'Role Mismatch',
            weight: Tenure_Years < 1.5 ? 20 : 6,
          },
        ];
        Exit_Reason = pickWeighted(rng, reasonWeights);
      }
    }

    records.push({
      Employee_ID,
      Department,
      Job_Level,
      Location,
      Gender,
      Age,
      Tenure_Years,
      Annual_CTC_Lakh,
      Work_Mode,
      Commute_Minutes,
      Overtime,
      Job_Satisfaction,
      Work_Life_Balance,
      Manager_Rating,
      Performance_Rating,
      Years_Since_Promotion,
      Training_Hours,
      Attrition,
      Exit_Date,
      Exit_Type,
      Exit_Reason,
    });
  }

  return records;
}

export const DEFAULT_HR_DATASET: EmployeeRecord[] = generateDefaultDataset();
