import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import type { AppDb } from '../db/connection.ts';
import { withTransaction } from '../db/connection.ts';
import {
  generateSequentialCode,
  recordAuditLog,
  requireAuth,
  requirePermission,
} from '../middleware/auth.ts';
import { asyncHandler, HttpError } from '../middleware/errorHandler.ts';
import { parseSpreadsheetBuffer } from '../security/spreadsheet.ts';

const researchUploadDir = path.join(os.tmpdir(), 'qpstempc-research-uploads');
fs.mkdirSync(researchUploadDir, { recursive: true });

const diskUpload = multer({
  dest: researchUploadDir,
  limits: { fileSize: 10 * 1024 * 1024 },
});

interface ColumnAnalysis {
  column: string;
  dataType: 'numeric' | 'categorical';
  nonNullCount: number;
  missingCount: number;
  mean?: number;
  median?: number;
  min?: number;
  max?: number;
  stdDev?: number;
  topValues?: Array<{ value: string; count: number }>;
}

function analyzeDatasetRows(rows: Array<Record<string, unknown>>): {
  columns: string[];
  validation: { totalRows: number; duplicateRows: number; columnsWithMissing: number };
  statistics: ColumnAnalysis[];
} {
  if (rows.length === 0) {
    return {
      columns: [],
      validation: { totalRows: 0, duplicateRows: 0, columnsWithMissing: 0 },
      statistics: [],
    };
  }

  const columns = Array.from(new Set(rows.flatMap((r) => Object.keys(r))));
  const seenHashes = new Set<string>();
  let duplicateRows = 0;
  for (const r of rows) {
    const key = JSON.stringify(r);
    if (seenHashes.has(key)) duplicateRows++;
    else seenHashes.add(key);
  }

  let columnsWithMissing = 0;
  const statistics: ColumnAnalysis[] = [];

  for (const col of columns) {
    const rawValues = rows.map((r) => r[col]);
    const nonNull = rawValues.filter((v) => v !== null && v !== undefined && String(v).trim() !== '');
    const missingCount = rows.length - nonNull.length;
    if (missingCount > 0) columnsWithMissing++;

    const numericVals = nonNull
      .map((v) => Number(v))
      .filter((n) => Number.isFinite(n));

    if (nonNull.length > 0 && numericVals.length === nonNull.length) {
      const sorted = [...numericVals].sort((a, b) => a - b);
      const sum = numericVals.reduce((acc, v) => acc + v, 0);
      const mean = sum / numericVals.length;
      const mid = Math.floor(sorted.length / 2);
      const median = sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
      const variance = numericVals.reduce((acc, v) => acc + (v - mean) ** 2, 0) / numericVals.length;

      statistics.push({
        column: col,
        dataType: 'numeric',
        nonNullCount: nonNull.length,
        missingCount,
        mean: Number(mean.toFixed(4)),
        median: Number(median.toFixed(4)),
        min: sorted[0],
        max: sorted[sorted.length - 1],
        stdDev: Number(Math.sqrt(variance).toFixed(4)),
      });
    } else {
      const freq = new Map<string, number>();
      for (const v of nonNull) {
        const s = String(v).trim();
        freq.set(s, (freq.get(s) || 0) + 1);
      }
      const topValues = Array.from(freq.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 8)
        .map(([value, count]) => ({ value, count }));

      statistics.push({
        column: col,
        dataType: 'categorical',
        nonNullCount: nonNull.length,
        missingCount,
        topValues,
      });
    }
  }

  return {
    columns,
    validation: {
      totalRows: rows.length,
      duplicateRows,
      columnsWithMissing,
    },
    statistics,
  };
}

export function createResearchRouter(db: AppDb): Router {
  const router = Router();
  router.use(requireAuth(db));

  router.get(
    '/',
    requirePermission('research.read'),
    asyncHandler((req, res) => {
      const status = req.query.status ? String(req.query.status) : null;
      const category = req.query.category ? String(req.query.category) : null;
      const search = String(req.query.search || '').trim().toLowerCase();

      let sql = `
        SELECT rp.*, u.full_name as lead_researcher_name, d.name as department_name,
               (SELECT COUNT(*) FROM research_surveys rs WHERE rs.research_project_id = rp.id) as survey_count,
               (SELECT COUNT(*) FROM research_datasets rd WHERE rd.research_project_id = rp.id) as dataset_count
        FROM research_projects rp
        JOIN users u ON u.id = rp.lead_researcher_id
        JOIN departments d ON d.id = rp.department_id
        WHERE 1 = 1
      `;
      const params: Array<string> = [];
      if (status) {
        sql += ' AND rp.status = ?';
        params.push(status);
      }
      if (category) {
        sql += ' AND rp.category = ?';
        params.push(category);
      }
      if (search) {
        sql += ' AND (LOWER(rp.title) LIKE ? OR LOWER(rp.project_code) LIKE ?)';
        params.push(`%${search}%`, `%${search}%`);
      }
      sql += ' ORDER BY rp.created_at DESC';

      const projects = db.prepare(sql).all(...params);
      res.json({ projects });
    })
  );

  router.post(
    '/',
    requirePermission('research.write'),
    asyncHandler((req, res) => {
      const schema = z.object({
        title: z.string().trim().min(3).max(200),
        category: z.enum(['research', 'innovation']).default('research'),
        objectives: z.string().trim().max(4000).default(''),
        researchQuestions: z.string().trim().max(4000).default(''),
        scopeLimitations: z.string().trim().max(4000).default(''),
        methodology: z.string().trim().max(4000).default(''),
        departmentId: z.number().int().positive().optional(),
        startDate: z.string().nullable().optional(),
        targetEndDate: z.string().nullable().optional(),
        teamMemberIds: z.array(z.number().int().positive()).optional(),
      });
      const input = schema.parse(req.body);
      const u = req.user!;
      const rniDept = db.prepare("SELECT id FROM departments WHERE code = 'RNI'").get() as { id: number } | undefined;
      const deptId = input.departmentId ?? u.primaryDepartmentId ?? rniDept?.id;
      if (!deptId) throw new HttpError(400, 'Department ID is required', 'DEPT_REQUIRED');

      const newId = withTransaction(db, () => {
        const code = generateSequentialCode(db, 'RES', 'research_projects', 'project_code');
        const info = db
          .prepare(
            `INSERT INTO research_projects (project_code, title, category, objectives, research_questions, scope_limitations, methodology, lead_researcher_id, department_id, start_date, target_end_date)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .run(
            code,
            input.title,
            input.category,
            input.objectives,
            input.researchQuestions,
            input.scopeLimitations,
            input.methodology,
            u.id,
            deptId,
            input.startDate ?? null,
            input.targetEndDate ?? null
          );

        const projectId = Number(info.lastInsertRowid);
        db.prepare(
          `INSERT OR IGNORE INTO research_team_members (research_project_id, user_id, role_in_team) VALUES (?, ?, 'Lead Researcher')`
        ).run(projectId, u.id);

        if (input.teamMemberIds?.length) {
          const addMem = db.prepare(
            `INSERT OR IGNORE INTO research_team_members (research_project_id, user_id, role_in_team) VALUES (?, ?, 'Co-Researcher')`
          );
          for (const uid of input.teamMemberIds) addMem.run(projectId, uid);
        }

        recordAuditLog(db, {
          actorId: u.id,
          actorEmail: u.email,
          action: 'RESEARCH_PROJECT_REGISTERED',
          entityType: 'research_project',
          entityId: projectId,
          details: { code, title: input.title },
          ipAddress: req.clientIp,
        });

        return projectId;
      });

      const project = db.prepare('SELECT * FROM research_projects WHERE id = ?').get(newId);
      res.status(201).json({ project });
    })
  );

  router.get(
    '/:id',
    requirePermission('research.read'),
    asyncHandler((req, res) => {
      const id = Number(req.params.id);
      const project = db
        .prepare(
          `SELECT rp.*, u.full_name as lead_researcher_name, d.name as department_name
           FROM research_projects rp
           JOIN users u ON u.id = rp.lead_researcher_id
           JOIN departments d ON d.id = rp.department_id
           WHERE rp.id = ?`
        )
        .get(id);
      if (!project) throw new HttpError(404, 'Research project not found', 'NOT_FOUND');

      const team = db
        .prepare(
          `SELECT rtm.role_in_team, u.id, u.full_name, u.employee_code
           FROM research_team_members rtm
           JOIN users u ON u.id = rtm.user_id
           WHERE rtm.research_project_id = ?`
        )
        .all(id);

      const surveys = db
        .prepare(
          `SELECT s.*,
                  (SELECT COUNT(*) FROM research_survey_responses r WHERE r.survey_id = s.id) as response_count
           FROM research_surveys s
           WHERE s.research_project_id = ?
           ORDER BY s.created_at DESC`
        )
        .all(id) as Array<Record<string, unknown>>;

      const surveysWithQuestions = surveys.map((s) => ({
        ...s,
        questions: db
          .prepare('SELECT * FROM research_survey_questions WHERE survey_id = ? ORDER BY sort_order ASC, id ASC')
          .all(Number(s.id)),
        responses: db
          .prepare(
            `SELECT r.id, r.respondent_ref, r.answers_json, r.submitted_at, u.full_name as submitted_by_name
             FROM research_survey_responses r
             LEFT JOIN users u ON u.id = r.submitted_by
             WHERE r.survey_id = ? ORDER BY r.submitted_at DESC`
          )
          .all(Number(s.id)),
      }));

      const datasets = db
        .prepare(
          `SELECT d.id, d.research_project_id, d.name, d.source_type, d.row_count, d.columns_json, d.validation_summary_json, d.data_json, d.created_at,
                  u.full_name as uploaded_by_name
           FROM research_datasets d
           JOIN users u ON u.id = d.uploaded_by
           WHERE d.research_project_id = ?
           ORDER BY d.created_at DESC`
        )
        .all(id);

      res.json({
        project,
        team,
        surveys: surveysWithQuestions,
        datasets,
        methodologicalNote:
          'Statistical summaries are descriptive metrics calculated from recorded datasets. Formal conclusions require peer and management validation.',
      });
    })
  );

  router.patch(
    '/:id',
    requirePermission('research.write'),
    asyncHandler((req, res) => {
      const id = Number(req.params.id);
      const schema = z.object({
        status: z
          .enum(['registered', 'proposal', 'approved', 'data_collection', 'analysis', 'completed', 'archived'])
          .optional(),
        objectives: z.string().max(4000).optional(),
        researchQuestions: z.string().max(4000).optional(),
        scopeLimitations: z.string().max(4000).optional(),
        methodology: z.string().max(4000).optional(),
        executiveSummary: z.string().max(6000).optional(),
        findings: z.string().max(8000).optional(),
        recommendations: z.string().max(6000).optional(),
      });
      const input = schema.parse(req.body);
      const u = req.user!;

      if (input.status === 'approved' && !u.permissions.has('research.approve')) {
        throw new HttpError(403, 'Research approval requires research.approve authorization.', 'FORBIDDEN');
      }

      const info = db
        .prepare(
          `UPDATE research_projects
           SET status = COALESCE(?, status),
               objectives = COALESCE(?, objectives),
               research_questions = COALESCE(?, research_questions),
               scope_limitations = COALESCE(?, scope_limitations),
               methodology = COALESCE(?, methodology),
               executive_summary = COALESCE(?, executive_summary),
               findings = COALESCE(?, findings),
               recommendations = COALESCE(?, recommendations),
               updated_at = datetime('now')
           WHERE id = ?`
        )
        .run(
          input.status ?? null,
          input.objectives ?? null,
          input.researchQuestions ?? null,
          input.scopeLimitations ?? null,
          input.methodology ?? null,
          input.executiveSummary ?? null,
          input.findings ?? null,
          input.recommendations ?? null,
          id
        );

      if (info.changes === 0) throw new HttpError(404, 'Research project not found', 'NOT_FOUND');

      recordAuditLog(db, {
        actorId: u.id,
        actorEmail: u.email,
        action: 'RESEARCH_PROJECT_UPDATED',
        entityType: 'research_project',
        entityId: id,
        details: { status: input.status },
        ipAddress: req.clientIp,
      });

      res.json({ success: true });
    })
  );

  // Survey & Questionnaire Builder
  router.post(
    '/:id/surveys',
    requirePermission('research.write'),
    asyncHandler((req, res) => {
      const researchProjectId = Number(req.params.id);
      const schema = z.object({
        title: z.string().trim().min(2).max(200),
        description: z.string().trim().max(1000).default(''),
        targetRespondents: z.number().int().min(1).max(100000).default(50),
        status: z.enum(['draft', 'active', 'closed']).default('active'),
        questions: z
          .array(
            z.object({
              questionText: z.string().trim().min(2).max(500),
              questionType: z.enum(['text', 'number', 'single_choice', 'rating']).default('text'),
              options: z.array(z.string().trim()).default([]),
              isRequired: z.boolean().default(true),
            })
          )
          .min(1),
      });
      const input = schema.parse(req.body);

      const surveyId = withTransaction(db, () => {
        const info = db
          .prepare(
            `INSERT INTO research_surveys (research_project_id, title, description, status, target_respondents, created_by)
             VALUES (?, ?, ?, ?, ?, ?)`
          )
          .run(researchProjectId, input.title, input.description, input.status, input.targetRespondents, req.user!.id);

        const sId = Number(info.lastInsertRowid);
        const insertQ = db.prepare(
          `INSERT INTO research_survey_questions (survey_id, question_text, question_type, options_json, is_required, sort_order)
           VALUES (?, ?, ?, ?, ?, ?)`
        );
        input.questions.forEach((q, idx) => {
          insertQ.run(sId, q.questionText, q.questionType, JSON.stringify(q.options), q.isRequired ? 1 : 0, idx);
        });
        return sId;
      });

      res.status(201).json({ id: surveyId });
    })
  );

  router.post(
    '/surveys/:surveyId/responses',
    requirePermission('research.read'),
    asyncHandler((req, res) => {
      const surveyId = Number(req.params.surveyId);
      const schema = z.object({
        respondentRef: z.string().trim().min(1).max(80),
        answers: z.record(z.string(), z.union([z.string(), z.number()])),
      });
      const input = schema.parse(req.body);

      const survey = db.prepare('SELECT id, status FROM research_surveys WHERE id = ?').get(surveyId) as
        | { id: number; status: string }
        | undefined;
      if (!survey) throw new HttpError(404, 'Survey not found', 'NOT_FOUND');
      if (survey.status !== 'active') throw new HttpError(400, 'Survey is not currently accepting responses.', 'SURVEY_CLOSED');

      const info = db
        .prepare(
          `INSERT INTO research_survey_responses (survey_id, respondent_ref, submitted_by, answers_json)
           VALUES (?, ?, ?, ?)`
        )
        .run(surveyId, input.respondentRef, req.user!.id, JSON.stringify(input.answers));

      res.status(201).json({ id: Number(info.lastInsertRowid) });
    })
  );

  // Convert survey responses into an analyzable dataset
  router.post(
    '/:id/surveys/:surveyId/materialize-dataset',
    requirePermission('research.write'),
    asyncHandler((req, res) => {
      const projectId = Number(req.params.id);
      const surveyId = Number(req.params.surveyId);
      const survey = db.prepare('SELECT title FROM research_surveys WHERE id = ? AND research_project_id = ?').get(surveyId, projectId) as
        | { title: string }
        | undefined;
      if (!survey) throw new HttpError(404, 'Survey not found for project', 'NOT_FOUND');

      const questions = db
        .prepare('SELECT id, question_text FROM research_survey_questions WHERE survey_id = ?')
        .all(surveyId) as Array<{ id: number; question_text: string }>;
      const qMap = new Map(questions.map((q) => [String(q.id), q.question_text]));

      const responses = db
        .prepare('SELECT respondent_ref, answers_json, submitted_at FROM research_survey_responses WHERE survey_id = ?')
        .all(surveyId) as Array<{ respondent_ref: string; answers_json: string; submitted_at: string }>;

      const rows = responses.map((r) => {
        const parsed = JSON.parse(r.answers_json) as Record<string, unknown>;
        const named: Record<string, unknown> = { respondent_ref: r.respondent_ref };
        for (const [qid, ans] of Object.entries(parsed)) {
          named[qMap.get(qid) || qid] = ans;
        }
        return named;
      });

      const analysis = analyzeDatasetRows(rows);
      const info = db
        .prepare(
          `INSERT INTO research_datasets (research_project_id, name, source_type, row_count, columns_json, validation_summary_json, data_json, uploaded_by)
           VALUES (?, ?, 'survey_export', ?, ?, ?, ?, ?)`
        )
        .run(
          projectId,
          `${survey.title} (Compiled Responses)`,
          rows.length,
          JSON.stringify(analysis.columns),
          JSON.stringify({ ...analysis.validation, statistics: analysis.statistics }),
          JSON.stringify(rows.slice(0, 1000)),
          req.user!.id
        );

      res.status(201).json({ id: Number(info.lastInsertRowid), analysis });
    })
  );

  // Import CSV / XLSX dataset
  router.post(
    '/:id/datasets/upload',
    requirePermission('research.write'),
    diskUpload.single('file'),
    asyncHandler(async (req, res) => {
      const projectId = Number(req.params.id);
      const uploadedFile = req.file;
      if (!uploadedFile) throw new HttpError(400, 'CSV or Excel (.xlsx) spreadsheet file is required.', 'FILE_REQUIRED');

      let rows: Array<Record<string, unknown>>;
      const ext = (uploadedFile.originalname.split('.').pop() || '').toLowerCase();
      try {
        if (!['csv', 'xlsx'].includes(ext)) {
          throw new HttpError(400, 'Only .csv and .xlsx spreadsheet files are supported.', 'INVALID_FILE_TYPE');
        }
        try {
          const buf = fs.readFileSync(uploadedFile.path);
          rows = await parseSpreadsheetBuffer(buf, uploadedFile.originalname, 10_000);
        } catch (err) {
          throw new HttpError(400, err instanceof Error ? err.message : 'Unable to parse spreadsheet.', 'INVALID_SPREADSHEET');
        }
      } finally {
        fs.rmSync(uploadedFile.path, { force: true });
      }
      if (rows.length === 0) throw new HttpError(400, 'Dataset contains zero rows.', 'EMPTY_DATASET');

      const datasetName = String(req.body.name || uploadedFile.originalname).slice(0, 160);
      const analysis = analyzeDatasetRows(rows);
      const sourceType = ext === 'csv' ? 'csv' : 'xlsx';

      const info = db
        .prepare(
          `INSERT INTO research_datasets (research_project_id, name, source_type, row_count, columns_json, validation_summary_json, data_json, uploaded_by)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          projectId,
          datasetName,
          sourceType,
          rows.length,
          JSON.stringify(analysis.columns),
          JSON.stringify({ ...analysis.validation, statistics: analysis.statistics }),
          JSON.stringify(rows.slice(0, 1000)),
          req.user!.id
        );

      recordAuditLog(db, {
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        action: 'RESEARCH_DATASET_IMPORTED',
        entityType: 'research_dataset',
        entityId: Number(info.lastInsertRowid),
        details: { projectId, rowCount: rows.length, sourceType },
        ipAddress: req.clientIp,
      });

      res.status(201).json({
        id: Number(info.lastInsertRowid),
        name: datasetName,
        rowCount: rows.length,
        analysis,
      });
    })
  );

  // Import JSON rows directly (handy for automated validation and structured entry)
  router.post(
    '/:id/datasets/json',
    requirePermission('research.write'),
    asyncHandler((req, res) => {
      const projectId = Number(req.params.id);
      const schema = z.object({
        name: z.string().trim().min(2).max(160),
        rows: z.array(z.record(z.string(), z.unknown())).min(1).max(2000),
      });
      const input = schema.parse(req.body);
      const analysis = analyzeDatasetRows(input.rows);

      const info = db
        .prepare(
          `INSERT INTO research_datasets (research_project_id, name, source_type, row_count, columns_json, validation_summary_json, data_json, uploaded_by)
           VALUES (?, ?, 'manual', ?, ?, ?, ?, ?)`
        )
        .run(
          projectId,
          input.name,
          input.rows.length,
          JSON.stringify(analysis.columns),
          JSON.stringify({ ...analysis.validation, statistics: analysis.statistics }),
          JSON.stringify(input.rows),
          req.user!.id
        );

      res.status(201).json({ id: Number(info.lastInsertRowid), analysis });
    })
  );

  return router;
}
