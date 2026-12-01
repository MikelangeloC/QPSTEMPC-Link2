import { Router } from 'express';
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
import {
  canAccessDepartmentOperations,
  canManageDepartmentInventory,
  canManageDepartmentRecords,
  getUserDepartmentIds,
  isOrgWideElevated,
} from '../security/rbac.ts';

export function createDepartmentsRouter(db: AppDb): Router {
  const router = Router();
  router.use(requireAuth(db));

  // Complete workspace bundle for any of the 12 departments
  router.get(
    '/:id/workspace',
    requirePermission('departments.workspace'),
    asyncHandler((req, res) => {
      const deptId = Number(req.params.id);
      const dept = db
        .prepare(
          `SELECT d.*, h.full_name as head_name, h.employee_code as head_code
           FROM departments d
           LEFT JOIN users h ON h.id = d.head_user_id
           WHERE d.id = ?`
        )
        .get(deptId) as { id: number; code: string; name: string } | undefined;

      if (!dept) throw new HttpError(404, 'Department not found', 'NOT_FOUND');

      const u = req.user!;
      const isElevated = isOrgWideElevated(u);
      const isDeptMember = canAccessDepartmentOperations(u, deptId);
      const canViewOperational = isDeptMember;

      const members = db
        .prepare(
          `SELECT u.id, u.employee_code, u.full_name, u.email, u.status, p.title as position_title, r.name as role_name
           FROM users u
           JOIN roles r ON r.id = u.role_id
           LEFT JOIN positions p ON p.id = u.position_id
           WHERE u.primary_department_id = ? AND u.status != 'deactivated'
           ORDER BY u.full_name ASC`
        )
        .all(deptId);

      const tasks = canViewOperational
        ? db
            .prepare(
              `SELECT t.*, a.full_name as assignee_name
               FROM tasks t
               LEFT JOIN users a ON a.id = t.assignee_id
               WHERE t.department_id = ? AND t.deleted_at IS NULL
               ORDER BY t.created_at DESC LIMIT 40`
            )
            .all(deptId)
        : [];

      const incomingRequests = canViewOperational
        ? db
            .prepare(
              `SELECT r.*, od.name as originating_department_name, u.full_name as requester_name, a.full_name as assigned_to_name
               FROM requests r
               JOIN departments od ON od.id = r.originating_department_id
               JOIN users u ON u.id = r.requester_id
               LEFT JOIN users a ON a.id = r.assigned_to_id
               WHERE r.receiving_department_id = ?
               ORDER BY r.created_at DESC LIMIT 30`
            )
            .all(deptId)
        : [];

      const outgoingRequests = canViewOperational
        ? db
            .prepare(
              `SELECT r.*, rd.name as receiving_department_name, u.full_name as requester_name
               FROM requests r
               JOIN departments rd ON rd.id = r.receiving_department_id
               JOIN users u ON u.id = r.requester_id
               WHERE r.originating_department_id = ?
               ORDER BY r.created_at DESC LIMIT 30`
            )
            .all(deptId)
        : [];

      const records = canViewOperational
        ? db
            .prepare(
              `SELECT dr.*, u.full_name as owner_name
               FROM department_records dr
               JOIN users u ON u.id = dr.owner_id
               WHERE dr.department_id = ? AND dr.deleted_at IS NULL
               ORDER BY dr.updated_at DESC LIMIT 50`
            )
            .all(deptId)
        : [];

      const userDeptIds = getUserDepartmentIds(u);
      const deptPlaceholders = userDeptIds.length > 0 ? userDeptIds.map(() => '?').join(', ') : '-1';
      const documents = db
        .prepare(
          `SELECT doc.*, u.full_name as owner_name
           FROM documents doc
           JOIN users u ON u.id = doc.owner_id
           WHERE doc.department_id = ? AND doc.deleted_at IS NULL
             AND (
               doc.access_level = 'public_internal'
               OR doc.owner_id = ?
               OR ? = 'sys_admin'
               OR (doc.access_level = 'department' AND doc.department_id IN (${deptPlaceholders}))
               OR EXISTS (SELECT 1 FROM document_access_grants dag WHERE dag.document_id = doc.id AND dag.user_id = ?)
             )
           ORDER BY doc.updated_at DESC LIMIT 25`
        )
        .all(deptId, u.id, u.roleCode, ...userDeptIds, u.id);

      const meetings = canViewOperational
        ? db
            .prepare(
              `SELECT m.*, u.full_name as organizer_name
               FROM meetings m
               JOIN users u ON u.id = m.organizer_id
               WHERE m.department_id = ?
               ORDER BY m.scheduled_start DESC LIMIT 15`
            )
            .all(deptId)
        : [];

      const channel = db
        .prepare(`SELECT * FROM channels WHERE department_id = ? AND channel_type = 'department' LIMIT 1`)
        .get(deptId) as { id: number; name: string } | undefined;

      const canViewChannel =
        canViewOperational ||
        (channel
          ? Boolean(
              db
                .prepare('SELECT 1 FROM channel_members WHERE channel_id = ? AND user_id = ?')
                .get(channel.id, u.id)
            )
          : false);

      const discussions =
        channel && canViewChannel
          ? db
              .prepare(
                `SELECT m.*, u.full_name as sender_name
                 FROM messages m
                 JOIN users u ON u.id = m.sender_id
                 WHERE m.channel_id = ?
                 ORDER BY m.created_at DESC LIMIT 20`
              )
              .all(channel.id)
          : [];

      const activityHistory = isElevated
        ? db
            .prepare(
              `SELECT id, actor_email, action, entity_type, entity_id, created_at
               FROM audit_logs
               WHERE entity_type IN ('task', 'request', 'department_record', 'document')
               ORDER BY created_at DESC LIMIT 20`
            )
            .all()
        : isDeptMember
          ? db
              .prepare(
                `SELECT a.id, a.actor_email, a.action, a.entity_type, a.entity_id, a.created_at
                 FROM audit_logs a
                 JOIN users act ON act.id = a.actor_id
                 WHERE a.entity_type IN ('task', 'request', 'department_record', 'document')
                   AND act.primary_department_id = ?
                 ORDER BY a.created_at DESC LIMIT 20`
              )
              .all(deptId)
          : [];

      // Specialized inventories for SUP, MIS, MNT (scoped to authorized department staff/leadership)
      const suppliesItems =
        canViewOperational && dept.code === 'SUP'
          ? db.prepare('SELECT * FROM supplies_items ORDER BY name ASC').all()
          : [];
      const suppliesMovements =
        canViewOperational && dept.code === 'SUP'
          ? db
              .prepare(
                `SELECT sm.*, si.sku, si.name as item_name, d.name as department_name, u.full_name as requested_by_name
                 FROM supplies_movements sm
                 JOIN supplies_items si ON si.id = sm.item_id
                 LEFT JOIN departments d ON d.id = sm.department_id
                 LEFT JOIN users u ON u.id = sm.requested_by
                 ORDER BY sm.created_at DESC LIMIT 30`
              )
              .all()
          : [];
      const misAssets =
        canViewOperational && dept.code === 'MIS'
          ? db
              .prepare(
                `SELECT a.*, d.name as department_name, u.full_name as assigned_to_name
                 FROM mis_assets a
                 LEFT JOIN departments d ON d.id = a.department_id
                 LEFT JOIN users u ON u.id = a.assigned_to
                 ORDER BY a.asset_tag ASC`
              )
              .all()
          : [];
      const maintenanceEquipment =
        canViewOperational && dept.code === 'MNT'
          ? db.prepare('SELECT * FROM maintenance_equipment ORDER BY next_service_date ASC').all()
          : [];

      // Real KPIs computed from DB (zeroed for private operational metrics when outside department)
      const openTasksCount = canViewOperational
        ? (
            db
              .prepare(
                `SELECT COUNT(*) as c FROM tasks WHERE department_id = ? AND deleted_at IS NULL AND status NOT IN ('completed', 'cancelled')`
              )
              .get(deptId) as { c: number }
          ).c
        : 0;
      const completedTasksCount = canViewOperational
        ? (
            db
              .prepare(`SELECT COUNT(*) as c FROM tasks WHERE department_id = ? AND deleted_at IS NULL AND status = 'completed'`)
              .get(deptId) as { c: number }
          ).c
        : 0;
      const overdueTasksCount = canViewOperational
        ? (
            db
              .prepare(
                `SELECT COUNT(*) as c FROM tasks WHERE department_id = ? AND deleted_at IS NULL AND due_date < datetime('now') AND status NOT IN ('completed', 'cancelled')`
              )
              .get(deptId) as { c: number }
          ).c
        : 0;
      const pendingIncomingCount = canViewOperational
        ? (
            db
              .prepare(
                `SELECT COUNT(*) as c FROM requests WHERE receiving_department_id = ? AND status NOT IN ('completed', 'closed', 'rejected')`
              )
              .get(deptId) as { c: number }
          ).c
        : 0;

      res.json({
        department: dept,
        isScopedOverview: !canViewOperational,
        kpis: {
          memberCount: members.length,
          openTasksCount,
          completedTasksCount,
          overdueTasksCount,
          pendingIncomingCount,
          recordsCount: records.length,
        },
        members,
        tasks,
        incomingRequests,
        outgoingRequests,
        records,
        documents,
        meetings,
        channel: canViewChannel ? channel : null,
        discussions,
        activityHistory,
        specialized: {
          suppliesItems,
          suppliesMovements,
          misAssets,
          maintenanceEquipment,
        },
      });
    })
  );

  // Create specialized departmental operational record
  router.post(
    '/:id/records',
    requirePermission('departments.workspace'),
    asyncHandler((req, res) => {
      const deptId = Number(req.params.id);
      const dept = db.prepare('SELECT id, code FROM departments WHERE id = ?').get(deptId) as
        | { id: number; code: string }
        | undefined;
      if (!dept) throw new HttpError(404, 'Department not found', 'NOT_FOUND');

      const schema = z.object({
        recordType: z.string().trim().min(2).max(80),
        title: z.string().trim().min(2).max(200),
        summary: z.string().trim().max(4000).default(''),
        status: z.string().trim().min(2).max(40).default('open'),
        priority: z.enum(['low', 'medium', 'high', 'critical']).default('medium'),
        dueDate: z.string().nullable().optional(),
        referenceCode: z.string().trim().max(80).default(''),
        metadata: z.record(z.string(), z.unknown()).default({}),
      });
      const input = schema.parse(req.body);
      const u = req.user!;
      if (!canManageDepartmentRecords(u, deptId)) {
        throw new HttpError(403, 'You can only create records inside your own department.', 'FORBIDDEN');
      }

      const recordCode = generateSequentialCode(db, dept.code, 'department_records', 'record_code');
      const info = db
        .prepare(
          `INSERT INTO department_records (record_code, department_id, record_type, title, summary, status, priority, owner_id, due_date, reference_code, metadata_json)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          recordCode,
          deptId,
          input.recordType,
          input.title,
          input.summary,
          input.status,
          input.priority,
          u.id,
          input.dueDate ?? null,
          input.referenceCode,
          JSON.stringify(input.metadata)
        );

      recordAuditLog(db, {
        actorId: u.id,
        actorEmail: u.email,
        action: 'DEPARTMENT_RECORD_CREATED',
        entityType: 'department_record',
        entityId: Number(info.lastInsertRowid),
        details: { deptCode: dept.code, recordType: input.recordType, recordCode },
        ipAddress: req.clientIp,
      });

      res.status(201).json({ id: Number(info.lastInsertRowid), recordCode });
    })
  );

  router.patch(
    '/:deptId/records/:recordId',
    requirePermission('departments.workspace'),
    asyncHandler((req, res) => {
      const deptId = Number(req.params.deptId);
      const recordId = Number(req.params.recordId);
      const schema = z.object({
        title: z.string().trim().min(2).max(200).optional(),
        summary: z.string().trim().max(4000).optional(),
        status: z.string().trim().min(2).max(40).optional(),
        priority: z.enum(['low', 'medium', 'high', 'critical']).optional(),
        dueDate: z.string().nullable().optional(),
      });
      const input = schema.parse(req.body);
      const u = req.user!;
      const existingRec = db
        .prepare('SELECT id, owner_id FROM department_records WHERE id = ? AND department_id = ? AND deleted_at IS NULL')
        .get(recordId, deptId) as { id: number; owner_id: number } | undefined;
      if (!existingRec) throw new HttpError(404, 'Department record not found', 'NOT_FOUND');

      if (!canManageDepartmentRecords(u, deptId)) {
        throw new HttpError(403, 'Not authorized to modify records for this department.', 'FORBIDDEN');
      }

      const info = db
        .prepare(
          `UPDATE department_records
           SET title = COALESCE(?, title),
               summary = COALESCE(?, summary),
               status = COALESCE(?, status),
               priority = COALESCE(?, priority),
               due_date = CASE WHEN ? THEN ? ELSE due_date END,
               updated_at = datetime('now')
           WHERE id = ? AND department_id = ? AND deleted_at IS NULL`
        )
        .run(
          input.title ?? null,
          input.summary ?? null,
          input.status ?? null,
          input.priority ?? null,
          input.dueDate !== undefined ? 1 : 0,
          input.dueDate ?? null,
          recordId,
          deptId
        );

      if (info.changes === 0) throw new HttpError(404, 'Department record not found', 'NOT_FOUND');

      recordAuditLog(db, {
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        action: 'DEPARTMENT_RECORD_UPDATED',
        entityType: 'department_record',
        entityId: recordId,
        details: input,
        ipAddress: req.clientIp,
      });

      res.json({ success: true });
    })
  );

  // Supplies inventory & stock movements (atomic stock balance updates)
  router.post(
    '/supplies/items',
    requirePermission('departments.manage_records'),
    asyncHandler((req, res) => {
      if (!canManageDepartmentInventory(req.user!, 'SUP')) {
        throw new HttpError(403, 'Only Supplies department personnel or authorized leadership may manage supplies inventory.', 'FORBIDDEN');
      }
      const schema = z.object({
        sku: z.string().trim().min(2).max(40).toUpperCase(),
        name: z.string().trim().min(2).max(160),
        category: z.string().trim().min(2).max(80),
        unit: z.string().trim().min(1).max(30).default('pcs'),
        currentStock: z.number().int().min(0).default(0),
        reorderLevel: z.number().int().min(0).default(10),
        location: z.string().trim().max(120).default('Main Stockroom'),
      });
      const input = schema.parse(req.body);
      const status =
        input.currentStock === 0 ? 'out_of_stock' : input.currentStock <= input.reorderLevel ? 'low_stock' : 'in_stock';

      const info = db
        .prepare(
          `INSERT INTO supplies_items (sku, name, category, unit, current_stock, reorder_level, location, status)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(input.sku, input.name, input.category, input.unit, input.currentStock, input.reorderLevel, input.location, status);

      recordAuditLog(db, {
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        action: 'SUPPLIES_ITEM_ADDED',
        entityType: 'supplies_item',
        entityId: Number(info.lastInsertRowid),
        details: { sku: input.sku, initialStock: input.currentStock },
        ipAddress: req.clientIp,
      });

      res.status(201).json({ id: Number(info.lastInsertRowid) });
    })
  );

  router.post(
    '/supplies/movements',
    requirePermission('departments.manage_records'),
    asyncHandler((req, res) => {
      if (!canManageDepartmentInventory(req.user!, 'SUP')) {
        throw new HttpError(403, 'Only Supplies department personnel or authorized leadership may record stock movements.', 'FORBIDDEN');
      }
      const schema = z
        .object({
          itemId: z.number().int().positive(),
          movementType: z.enum(['issuance', 'replenishment', 'adjustment']),
          quantity: z.number().int().refine((v) => v !== 0, 'Quantity must be a non-zero integer'),
          departmentId: z.number().int().positive().nullable().optional(),
          referenceCode: z.string().trim().max(80).default(''),
          notes: z.string().trim().max(400).default(''),
        })
        .refine((d) => d.movementType === 'adjustment' || d.quantity > 0, {
          message: 'Quantity must be positive for issuance and replenishment movements.',
          path: ['quantity'],
        });
      const input = schema.parse(req.body);
      const u = req.user!;

      const nextStock = withTransaction(db, () => {
        const item = db
          .prepare('SELECT id, current_stock, reorder_level, name FROM supplies_items WHERE id = ?')
          .get(input.itemId) as { id: number; current_stock: number; reorder_level: number; name: string } | undefined;
        if (!item) throw new HttpError(404, 'Supply item not found', 'NOT_FOUND');

        const updatedStock =
          input.movementType === 'issuance'
            ? item.current_stock - input.quantity
            : item.current_stock + input.quantity;

        if (updatedStock < 0) {
          throw new HttpError(
            400,
            `Insufficient stock for "${item.name}". Available: ${item.current_stock}.`,
            'INSUFFICIENT_STOCK'
          );
        }

        const nextStatus =
          updatedStock === 0 ? 'out_of_stock' : updatedStock <= item.reorder_level ? 'low_stock' : 'in_stock';

        db.prepare(
          `UPDATE supplies_items SET current_stock = ?, status = ?, updated_at = datetime('now') WHERE id = ?`
        ).run(updatedStock, nextStatus, item.id);

        db.prepare(
          `INSERT INTO supplies_movements (item_id, movement_type, quantity, department_id, requested_by, approved_by, reference_code, notes)
           VALUES (?, ?, ?, ?, ?, NULL, ?, ?)`
        ).run(
          item.id,
          input.movementType,
          input.quantity,
          input.departmentId ?? u.primaryDepartmentId,
          u.id,
          input.referenceCode,
          input.notes
        );

        return updatedStock;
      });

      recordAuditLog(db, {
        actorId: u.id,
        actorEmail: u.email,
        action: 'SUPPLIES_MOVEMENT_RECORDED',
        entityType: 'supplies_item',
        entityId: input.itemId,
        details: { ...input, resultingStock: nextStock },
        ipAddress: req.clientIp,
      });

      res.status(201).json({ currentStock: nextStock });
    })
  );

  // MIS Hardware/Software/Service Inventory
  router.post(
    '/mis/assets',
    requirePermission('departments.manage_records'),
    asyncHandler((req, res) => {
      if (!canManageDepartmentInventory(req.user!, 'MIS')) {
        throw new HttpError(403, 'Only MIS department personnel or authorized leadership may manage MIS assets.', 'FORBIDDEN');
      }
      const schema = z.object({
        assetTag: z.string().trim().min(2).max(40).toUpperCase(),
        name: z.string().trim().min(2).max(160),
        assetType: z.enum(['hardware', 'software', 'network', 'service']),
        departmentId: z.number().int().positive().nullable().optional(),
        assignedTo: z.number().int().positive().nullable().optional(),
        serialOrLicense: z.string().trim().max(120).default(''),
        status: z.enum(['operational', 'maintenance', 'degraded', 'retired']).default('operational'),
        uptimePct: z.number().min(0).max(100).default(100),
        notes: z.string().trim().max(500).default(''),
      });
      const input = schema.parse(req.body);
      const info = db
        .prepare(
          `INSERT INTO mis_assets (asset_tag, name, asset_type, department_id, assigned_to, serial_or_license, status, uptime_pct, notes)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          input.assetTag,
          input.name,
          input.assetType,
          input.departmentId ?? null,
          input.assignedTo ?? null,
          input.serialOrLicense,
          input.status,
          input.uptimePct,
          input.notes
        );

      recordAuditLog(db, {
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        action: 'MIS_ASSET_CREATED',
        entityType: 'mis_asset',
        entityId: Number(info.lastInsertRowid),
        details: { assetTag: input.assetTag, status: input.status },
        ipAddress: req.clientIp,
      });

      res.status(201).json({ id: Number(info.lastInsertRowid) });
    })
  );

  router.patch(
    '/mis/assets/:assetId',
    requirePermission('departments.manage_records'),
    asyncHandler((req, res) => {
      if (!canManageDepartmentInventory(req.user!, 'MIS')) {
        throw new HttpError(403, 'Only MIS department personnel or authorized leadership may update MIS assets.', 'FORBIDDEN');
      }
      const assetId = Number(req.params.assetId);
      const schema = z.object({
        status: z.enum(['operational', 'maintenance', 'degraded', 'retired']).optional(),
        uptimePct: z.number().min(0).max(100).optional(),
        notes: z.string().trim().max(500).optional(),
      });
      const input = schema.parse(req.body);
      const info = db
        .prepare(
          `UPDATE mis_assets
           SET status = COALESCE(?, status),
               uptime_pct = COALESCE(?, uptime_pct),
               notes = COALESCE(?, notes),
               last_checked_at = datetime('now')
           WHERE id = ?`
        )
        .run(input.status ?? null, input.uptimePct ?? null, input.notes ?? null, assetId);
      if (info.changes === 0) throw new HttpError(404, 'MIS asset not found', 'NOT_FOUND');
      recordAuditLog(db, {
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        action: 'MIS_ASSET_UPDATED',
        entityType: 'mis_asset',
        entityId: assetId,
        details: input,
        ipAddress: req.clientIp,
      });
      res.json({ success: true });
    })
  );

  // Maintenance Equipment & Preventive Schedule
  router.post(
    '/maintenance/equipment',
    requirePermission('departments.manage_records'),
    asyncHandler((req, res) => {
      if (!canManageDepartmentInventory(req.user!, 'MNT')) {
        throw new HttpError(403, 'Only Maintenance department personnel or authorized leadership may manage equipment records.', 'FORBIDDEN');
      }
      const schema = z.object({
        equipmentCode: z.string().trim().min(2).max(40).toUpperCase(),
        name: z.string().trim().min(2).max(160),
        category: z.string().trim().min(2).max(80),
        location: z.string().trim().min(2).max(120),
        conditionStatus: z.enum(['good', 'needs_service', 'out_of_service']).default('good'),
        lastServiceDate: z.string().nullable().optional(),
        nextServiceDate: z.string().nullable().optional(),
        maintenanceIntervalDays: z.number().int().min(1).max(1095).default(90),
        notes: z.string().trim().max(500).default(''),
      });
      const input = schema.parse(req.body);
      const info = db
        .prepare(
          `INSERT INTO maintenance_equipment (equipment_code, name, category, location, condition_status, last_service_date, next_service_date, maintenance_interval_days, notes)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          input.equipmentCode,
          input.name,
          input.category,
          input.location,
          input.conditionStatus,
          input.lastServiceDate ?? null,
          input.nextServiceDate ?? null,
          input.maintenanceIntervalDays,
          input.notes
        );

      const newId = Number(info.lastInsertRowid);
      recordAuditLog(db, {
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        action: 'MAINTENANCE_EQUIPMENT_CREATED',
        entityType: 'maintenance_equipment',
        entityId: newId,
        details: { equipmentCode: input.equipmentCode, conditionStatus: input.conditionStatus },
        ipAddress: req.clientIp,
      });

      res.status(201).json({ id: newId });
    })
  );

  router.patch(
    '/maintenance/equipment/:equipmentId',
    requirePermission('departments.manage_records'),
    asyncHandler((req, res) => {
      if (!canManageDepartmentInventory(req.user!, 'MNT')) {
        throw new HttpError(403, 'Only Maintenance department personnel or authorized leadership may update equipment records.', 'FORBIDDEN');
      }
      const equipmentId = Number(req.params.equipmentId);
      const schema = z.object({
        location: z.string().trim().min(2).max(120).optional(),
        conditionStatus: z.enum(['good', 'needs_service', 'out_of_service']).optional(),
        lastServiceDate: z.string().nullable().optional(),
        nextServiceDate: z.string().nullable().optional(),
        maintenanceIntervalDays: z.number().int().min(1).max(1095).optional(),
        notes: z.string().trim().max(500).optional(),
      });
      const input = schema.parse(req.body);
      const info = db
        .prepare(
          `UPDATE maintenance_equipment
           SET location = COALESCE(?, location),
               condition_status = COALESCE(?, condition_status),
               last_service_date = CASE WHEN ? THEN ? ELSE last_service_date END,
               next_service_date = CASE WHEN ? THEN ? ELSE next_service_date END,
               maintenance_interval_days = COALESCE(?, maintenance_interval_days),
               notes = COALESCE(?, notes)
           WHERE id = ?`
        )
        .run(
          input.location ?? null,
          input.conditionStatus ?? null,
          input.lastServiceDate !== undefined ? 1 : 0,
          input.lastServiceDate ?? null,
          input.nextServiceDate !== undefined ? 1 : 0,
          input.nextServiceDate ?? null,
          input.maintenanceIntervalDays ?? null,
          input.notes ?? null,
          equipmentId
        );
      if (info.changes === 0) throw new HttpError(404, 'Maintenance equipment record not found', 'NOT_FOUND');

      recordAuditLog(db, {
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        action: 'MAINTENANCE_EQUIPMENT_UPDATED',
        entityType: 'maintenance_equipment',
        entityId: equipmentId,
        details: input,
        ipAddress: req.clientIp,
      });

      res.json({ success: true });
    })
  );

  return router;
}
