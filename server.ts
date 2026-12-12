import dotenv from 'dotenv';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);

function getDecisionsClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }
  return new GoogleGenAI({
    apiKey,
    apiVersion: 'v1beta',
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function extractErrorDetails(err: unknown): { status: number; message: string } {
  if (err && typeof err === 'object') {
    const anyErr = err as { status?: number; message?: string };
    const msg = anyErr.message || 'Unknown Gemini Decisions API error.';
    const status =
      typeof anyErr.status === 'number' && anyErr.status >= 400 && anyErr.status < 600
        ? anyErr.status
        : msg.includes('GEMINI_API_KEY')
        ? 503
        : 500;
    return { status, message: msg };
  }
  return { status: 500, message: 'Unexpected server error while calling Decisions API.' };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, decisionsModel: 'gemini-decision-1' });
  });

  app.post('/api/decisions/cohort-triage', async (req, res) => {
    try {
      const cohort = req.body?.cohort;
      if (!cohort || typeof cohort !== 'object' || typeof cohort.headcount !== 'number') {
        res.status(400).json({ error: 'Invalid cohort summary payload.' });
        return;
      }

      if (cohort.headcount <= 0) {
        res.status(400).json({ error: 'Cohort has zero employees; widen filters before scoring.' });
        return;
      }

      const decisionsAi = getDecisionsClient();
      const sanitizedCohort = {
        scopeLabel: String(cohort.scopeLabel ?? 'Filtered Cohort'),
        headcount: Number(cohort.headcount),
        exits: Number(cohort.exits ?? 0),
        attritionRatePct: Number(cohort.attritionRatePct ?? 0),
        voluntarySharePct: Number(cohort.voluntarySharePct ?? 0),
        highPerformerAttritionRatePct: Number(cohort.highPerformerAttritionRatePct ?? 0),
        highPerformerShareOfExitsPct: Number(cohort.highPerformerShareOfExitsPct ?? 0),
        overtimeLeaverPct: Number(cohort.overtimeLeaverPct ?? 0),
        lowSatisfactionLeaverPct: Number(cohort.lowSatisfactionLeaverPct ?? 0),
        lowManagerRatingLeaverPct: Number(cohort.lowManagerRatingLeaverPct ?? 0),
        promotionGap3PlusLeaverPct: Number(cohort.promotionGap3PlusLeaverPct ?? 0),
        topDepartment: String(cohort.topDepartment ?? 'N/A'),
        topDepartmentRatePct: Number(cohort.topDepartmentRatePct ?? 0),
        topExitReason: String(cohort.topExitReason ?? 'N/A'),
      };

      const result = await decisionsAi.decisions.create({
        model: 'gemini-decision-1',
        input: [
          {
            type: 'text',
            text:
              'Aggregated HR workforce cohort summary (strictly anonymised structural metrics, no individual PII, gender, or age):\n' +
              JSON.stringify(sanitizedCohort),
          },
        ],
        questions: {
          requires_immediate_intervention: {
            type: 'noul',
            instructions:
              'Does this workforce cohort show elevated voluntary attrition risk requiring immediate HR leadership intervention?',
            criteria: {
              true_description:
                'High attrition rate (>= 18%), high voluntary share (>= 70%), or severe overtime, satisfaction, or promotion-gap concentrations among leavers.',
              false_description:
                'Contained attrition below 15% with low voluntary concentration and balanced structural drivers.',
            },
          },
          high_performer_drain_flag: {
            type: 'noul',
            instructions:
              'Is attrition among strong performers (Performance Rating 4 or 5) elevated enough to threaten core capability retention in this cohort?',
            criteria: {
              true_description:
                'Strong-performer attrition rate is >= 14% or strong performers represent >= 30% of cohort exits.',
              false_description:
                'Strong-performer attrition is contained below 14% and represents a minor share of exits.',
            },
          },
          primary_retention_lever: {
            type: 'choice',
            instructions:
              'Which primary structural HR retention lever should leadership prioritize first based on the cohort exit drivers?',
            criteria: {
              compensation_benchmarking:
                'Top exit reason centers on compensation or pay equity gaps.',
              manager_coaching:
                'Low manager ratings among leavers or manager relationship exits dominate.',
              monitor_steady_state:
                'Attrition is low and drivers are healthy; maintain routine quarterly monitoring.',
              promotion_and_career_pathing:
                'Long promotion gaps (2.5+ years) or career growth exits dominate, especially among strong performers.',
              workload_and_overtime_cap:
                'High overtime prevalence among leavers or workload and burnout exits dominate.',
            },
          },
          attrition_urgency_rubric: {
            type: 'score',
            instructions:
              'Rate the structural urgency of workforce attrition in this cohort on an ordered 4-level rubric.',
            criteria: [
              'Healthy / Nominal: Attrition is low and voluntary turnover drivers are contained.',
              'Watchlist / Moderate Drift: Localized pockets of turnover or early workload and satisfaction strain.',
              'Elevated Structural Risk: High voluntary exits paired with overtime, manager, or promotion gaps.',
              'Critical Retention Alert: Severe attrition and strong-performer drain demanding immediate intervention.',
            ],
          },
        },
      });

      if (!result.answers) {
        res.status(400).json({
          error: 'Decisions API blocked or omitted answers for this payload.',
          prompt_feedback: result.prompt_feedback ?? null,
        });
        return;
      }

      res.json({
        model: 'gemini-decision-1',
        evaluatedAt: new Date().toISOString(),
        totalOutputTokens: result.usage?.total_output_tokens ?? 0,
        answers: result.answers,
      });
    } catch (err) {
      const { status, message } = extractErrorDetails(err);
      res.status(status).json({ error: message });
    }
  });

  app.post('/api/decisions/exit-note-triage', async (req, res) => {
    try {
      const note = typeof req.body?.note === 'string' ? req.body.note.trim() : '';
      const department =
        typeof req.body?.department === 'string' ? req.body.department.trim() : 'Unspecified';
      const jobLevel =
        typeof req.body?.jobLevel === 'string' ? req.body.jobLevel.trim() : 'Unspecified';

      if (note.length < 10 || note.length > 2000) {
        res.status(400).json({
          error: 'Please enter an anonymized exit note between 10 and 2,000 characters.',
        });
        return;
      }

      const decisionsAi = getDecisionsClient();

      const result = await decisionsAi.decisions.create({
        model: 'gemini-decision-1',
        input: [
          {
            type: 'text',
            text: JSON.stringify({
              context: { department, jobLevel },
              anonymized_exit_note: note,
            }),
          },
        ],
        questions: {
          is_systemic_risk: {
            type: 'noul',
            instructions:
              'Does `anonymized_exit_note` point to a systemic team, manager, workload, or policy issue rather than a purely personal relocation or life event?',
            criteria: {
              true_description:
                'Mentions overtime burnout, stalled promotions, compensation uncompetitiveness, poor management, or team process breakdown.',
              false_description:
                'Purely personal move, family relocation, higher-education sabbatical, or external personal life change.',
            },
          },
          exit_driver_category: {
            type: 'choice',
            instructions:
              'Which primary structural exit driver category does `anonymized_exit_note` describe?',
            criteria: {
              career_growth: 'Lack of advancement, promotion delays, or skill stagnation.',
              compensation: 'Base pay, bonus, or market parity dissatisfaction.',
              manager_relationship: 'Leadership friction, lack of feedback, or manager trust gap.',
              other: 'Personal relocation, health, higher studies, or outside these categories.',
              role_mismatch: 'Expectations gap between hiring scope and day-to-day responsibilities.',
              workload_burnout: 'Chronic overtime, unrealistic targets, or poor work-life balance.',
            },
          },
          intervention_urgency: {
            type: 'score',
            instructions:
              'Rate the HR follow-up urgency indicated by `anonymized_exit_note` on an ordered 4-level rubric.',
            criteria: [
              'Routine / Personal: Isolated personal move or non-actionable life event.',
              'Low / Informational: Minor friction worth logging for quarterly trend review.',
              'Moderate / Team Review: Clear team-level workload, role scope, or coaching signal.',
              'High / Systemic Alert: Acute burnout, manager breakdown, or strong-performer pay loss requiring prompt HR review.',
            ],
          },
        },
      });

      if (!result.answers) {
        res.status(400).json({
          error: 'Decisions API blocked or omitted answers for this note.',
          prompt_feedback: result.prompt_feedback ?? null,
        });
        return;
      }

      res.json({
        model: 'gemini-decision-1',
        evaluatedAt: new Date().toISOString(),
        totalOutputTokens: result.usage?.total_output_tokens ?? 0,
        answers: result.answers,
      });
    } catch (err) {
      const { status, message } = extractErrorDetails(err);
      res.status(status).json({ error: message });
    }
  });

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`AttritionLens server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
