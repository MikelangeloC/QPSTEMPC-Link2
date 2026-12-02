import type { AppDb } from './connection.ts';
import { withTransaction } from './connection.ts';

interface Migration {
  version: number;
  name: string;
  sql: string;
}

const MIGRATIONS: Migration[] = [
  {
    version: 1,
    name: 'core_organization_auth_rbac',
    sql: `
      CREATE TABLE IF NOT EXISTS departments (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        code TEXT NOT NULL UNIQUE,
        name TEXT NOT NULL UNIQUE,
        description TEXT NOT NULL DEFAULT '',
        responsibilities TEXT NOT NULL DEFAULT '',
        parent_department_id INTEGER REFERENCES departments(id) ON DELETE SET NULL,
        head_user_id INTEGER,
        status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS positions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        code TEXT NOT NULL UNIQUE,
        title TEXT NOT NULL,
        department_id INTEGER REFERENCES departments(id) ON DELETE CASCADE,
        level INTEGER NOT NULL DEFAULT 1,
        description TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS roles (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        code TEXT NOT NULL UNIQUE,
        name TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        is_system INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS permissions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        code TEXT NOT NULL UNIQUE,
        module TEXT NOT NULL,
        action TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT ''
      );

      CREATE TABLE IF NOT EXISTS role_permissions (
        role_id INTEGER NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
        permission_id INTEGER NOT NULL REFERENCES permissions(id) ON DELETE CASCADE,
        PRIMARY KEY (role_id, permission_id)
      );

      CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        employee_code TEXT NOT NULL UNIQUE,
        full_name TEXT NOT NULL,
        email TEXT NOT NULL UNIQUE,
        password_hash TEXT NOT NULL,
        role_id INTEGER NOT NULL REFERENCES roles(id),
        primary_department_id INTEGER REFERENCES departments(id) ON DELETE SET NULL,
        position_id INTEGER REFERENCES positions(id) ON DELETE SET NULL,
        supervisor_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
        phone TEXT NOT NULL DEFAULT '',
        office_location TEXT NOT NULL DEFAULT 'Main Office',
        status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'pending', 'suspended', 'deactivated')),
        must_change_password INTEGER NOT NULL DEFAULT 0,
        mfa_enabled INTEGER NOT NULL DEFAULT 0,
        mfa_secret_enc TEXT,
        mfa_backup_codes_hash TEXT,
        failed_login_attempts INTEGER NOT NULL DEFAULT 0,
        locked_until TEXT,
        last_login_at TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE INDEX IF NOT EXISTS idx_users_dept ON users(primary_department_id);
      CREATE INDEX IF NOT EXISTS idx_users_status ON users(status);

      CREATE TABLE IF NOT EXISTS user_department_assignments (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        department_id INTEGER NOT NULL REFERENCES departments(id) ON DELETE CASCADE,
        position_id INTEGER REFERENCES positions(id) ON DELETE SET NULL,
        assignment_type TEXT NOT NULL DEFAULT 'primary' CHECK (assignment_type IN ('primary', 'secondary', 'acting')),
        start_date TEXT NOT NULL,
        end_date TEXT,
        is_active INTEGER NOT NULL DEFAULT 1,
        assigned_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        notes TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS user_sessions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        token_hash TEXT NOT NULL UNIQUE,
        device_label TEXT NOT NULL DEFAULT 'Web Browser',
        ip_address TEXT NOT NULL DEFAULT '',
        user_agent TEXT NOT NULL DEFAULT '',
        mfa_verified INTEGER NOT NULL DEFAULT 1,
        expires_at TEXT NOT NULL,
        revoked_at TEXT,
        last_active_at TEXT NOT NULL DEFAULT (datetime('now')),
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE INDEX IF NOT EXISTS idx_sessions_user ON user_sessions(user_id);

      CREATE TABLE IF NOT EXISTS mfa_challenges (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        challenge_token_hash TEXT NOT NULL UNIQUE,
        expires_at TEXT NOT NULL,
        consumed_at TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS password_reset_tokens (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        token_hash TEXT NOT NULL UNIQUE,
        expires_at TEXT NOT NULL,
        used_at TEXT,
        created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS login_history (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
        email_attempted TEXT NOT NULL,
        success INTEGER NOT NULL,
        failure_reason TEXT NOT NULL DEFAULT '',
        ip_address TEXT NOT NULL DEFAULT '',
        user_agent TEXT NOT NULL DEFAULT '',
        mfa_used INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS user_preferences (
        user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
        email_notifications INTEGER NOT NULL DEFAULT 1,
        in_app_notifications INTEGER NOT NULL DEFAULT 1,
        digest_frequency TEXT NOT NULL DEFAULT 'daily',
        compact_tables INTEGER NOT NULL DEFAULT 0,
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS user_favorites (
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        route_path TEXT NOT NULL,
        label TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        PRIMARY KEY (user_id, route_path)
      );

      CREATE TABLE IF NOT EXISTS user_recent_pages (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        route_path TEXT NOT NULL,
        label TEXT NOT NULL,
        visited_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
    `,
  },
  {
    version: 2,
    name: 'tasks_requests_departments_workflows',
    sql: `
      CREATE TABLE IF NOT EXISTS tasks (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        task_code TEXT NOT NULL UNIQUE,
        title TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        task_scope TEXT NOT NULL DEFAULT 'individual' CHECK (task_scope IN ('individual', 'team', 'department')),
        department_id INTEGER NOT NULL REFERENCES departments(id),
        creator_id INTEGER NOT NULL REFERENCES users(id),
        assignee_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
        status TEXT NOT NULL DEFAULT 'todo' CHECK (status IN ('todo', 'in_progress', 'in_review', 'blocked', 'completed', 'cancelled')),
        priority TEXT NOT NULL DEFAULT 'medium' CHECK (priority IN ('low', 'medium', 'high', 'critical')),
        start_date TEXT,
        due_date TEXT,
        completed_at TEXT,
        verified_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        verified_at TEXT,
        is_recurring INTEGER NOT NULL DEFAULT 0,
        recurrence_rule TEXT NOT NULL DEFAULT '',
        parent_task_id INTEGER REFERENCES tasks(id) ON DELETE SET NULL,
        project_id INTEGER,
        request_id INTEGER,
        escalation_level INTEGER NOT NULL DEFAULT 0,
        escalated_at TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now')),
        deleted_at TEXT
      );

      CREATE INDEX IF NOT EXISTS idx_tasks_dept_status ON tasks(department_id, status);
      CREATE INDEX IF NOT EXISTS idx_tasks_assignee ON tasks(assignee_id);
      CREATE INDEX IF NOT EXISTS idx_tasks_due ON tasks(due_date);

      CREATE TABLE IF NOT EXISTS task_checklists (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        task_id INTEGER NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
        label TEXT NOT NULL,
        is_completed INTEGER NOT NULL DEFAULT 0,
        completed_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        completed_at TEXT,
        sort_order INTEGER NOT NULL DEFAULT 0
      );

      CREATE TABLE IF NOT EXISTS task_dependencies (
        task_id INTEGER NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
        depends_on_task_id INTEGER NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
        dependency_type TEXT NOT NULL DEFAULT 'blocks' CHECK (dependency_type IN ('blocks', 'relates_to')),
        PRIMARY KEY (task_id, depends_on_task_id),
        CHECK (task_id != depends_on_task_id)
      );

      CREATE TABLE IF NOT EXISTS task_comments (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        task_id INTEGER NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
        user_id INTEGER NOT NULL REFERENCES users(id),
        body TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS task_history (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        task_id INTEGER NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
        actor_id INTEGER NOT NULL REFERENCES users(id),
        action TEXT NOT NULL,
        field_name TEXT NOT NULL DEFAULT '',
        old_value TEXT NOT NULL DEFAULT '',
        new_value TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS requests (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        request_code TEXT NOT NULL UNIQUE,
        title TEXT NOT NULL,
        category TEXT NOT NULL,
        description TEXT NOT NULL,
        originating_department_id INTEGER NOT NULL REFERENCES departments(id),
        receiving_department_id INTEGER NOT NULL REFERENCES departments(id),
        requester_id INTEGER NOT NULL REFERENCES users(id),
        assigned_to_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
        priority TEXT NOT NULL DEFAULT 'medium' CHECK (priority IN ('low', 'medium', 'high', 'urgent')),
        status TEXT NOT NULL DEFAULT 'submitted' CHECK (status IN ('submitted', 'under_review', 'clarification_needed', 'accepted', 'in_progress', 'rejected', 'escalated', 'completed', 'closed')),
        deadline TEXT,
        resolution_notes TEXT NOT NULL DEFAULT '',
        escalated_at TEXT,
        completed_at TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE INDEX IF NOT EXISTS idx_requests_depts ON requests(originating_department_id, receiving_department_id);
      CREATE INDEX IF NOT EXISTS idx_requests_status ON requests(status);

      CREATE TABLE IF NOT EXISTS request_comments (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        request_id INTEGER NOT NULL REFERENCES requests(id) ON DELETE CASCADE,
        user_id INTEGER NOT NULL REFERENCES users(id),
        comment_type TEXT NOT NULL DEFAULT 'comment' CHECK (comment_type IN ('comment', 'clarification', 'resolution', 'status_note')),
        body TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS request_history (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        request_id INTEGER NOT NULL REFERENCES requests(id) ON DELETE CASCADE,
        actor_id INTEGER NOT NULL REFERENCES users(id),
        from_status TEXT NOT NULL DEFAULT '',
        to_status TEXT NOT NULL,
        notes TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS department_records (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        record_code TEXT NOT NULL UNIQUE,
        department_id INTEGER NOT NULL REFERENCES departments(id) ON DELETE CASCADE,
        record_type TEXT NOT NULL,
        title TEXT NOT NULL,
        summary TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'open',
        priority TEXT NOT NULL DEFAULT 'medium' CHECK (priority IN ('low', 'medium', 'high', 'critical')),
        owner_id INTEGER NOT NULL REFERENCES users(id),
        due_date TEXT,
        reference_code TEXT NOT NULL DEFAULT '',
        metadata_json TEXT NOT NULL DEFAULT '{}',
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now')),
        deleted_at TEXT
      );

      CREATE INDEX IF NOT EXISTS idx_dept_records_dept ON department_records(department_id, record_type);

      CREATE TABLE IF NOT EXISTS department_announcements (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        title TEXT NOT NULL,
        body TEXT NOT NULL,
        department_id INTEGER REFERENCES departments(id) ON DELETE CASCADE,
        author_id INTEGER NOT NULL REFERENCES users(id),
        is_pinned INTEGER NOT NULL DEFAULT 0,
        audience TEXT NOT NULL DEFAULT 'all' CHECK (audience IN ('all', 'department', 'management')),
        expires_at TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS supplies_items (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        sku TEXT NOT NULL UNIQUE,
        name TEXT NOT NULL,
        category TEXT NOT NULL,
        unit TEXT NOT NULL DEFAULT 'pcs',
        current_stock INTEGER NOT NULL DEFAULT 0,
        reorder_level INTEGER NOT NULL DEFAULT 10,
        location TEXT NOT NULL DEFAULT 'Main Stockroom',
        status TEXT NOT NULL DEFAULT 'in_stock' CHECK (status IN ('in_stock', 'low_stock', 'out_of_stock')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS supplies_movements (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        item_id INTEGER NOT NULL REFERENCES supplies_items(id) ON DELETE CASCADE,
        movement_type TEXT NOT NULL CHECK (movement_type IN ('issuance', 'replenishment', 'adjustment')),
        quantity INTEGER NOT NULL,
        department_id INTEGER REFERENCES departments(id) ON DELETE SET NULL,
        requested_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        approved_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        reference_code TEXT NOT NULL DEFAULT '',
        notes TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS mis_assets (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        asset_tag TEXT NOT NULL UNIQUE,
        name TEXT NOT NULL,
        asset_type TEXT NOT NULL CHECK (asset_type IN ('hardware', 'software', 'network', 'service')),
        department_id INTEGER REFERENCES departments(id) ON DELETE SET NULL,
        assigned_to INTEGER REFERENCES users(id) ON DELETE SET NULL,
        serial_or_license TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'operational' CHECK (status IN ('operational', 'maintenance', 'degraded', 'retired')),
        uptime_pct REAL NOT NULL DEFAULT 100.0,
        last_checked_at TEXT NOT NULL DEFAULT (datetime('now')),
        notes TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS maintenance_equipment (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        equipment_code TEXT NOT NULL UNIQUE,
        name TEXT NOT NULL,
        category TEXT NOT NULL,
        location TEXT NOT NULL,
        condition_status TEXT NOT NULL DEFAULT 'good' CHECK (condition_status IN ('good', 'needs_service', 'out_of_service')),
        last_service_date TEXT,
        next_service_date TEXT,
        maintenance_interval_days INTEGER NOT NULL DEFAULT 90,
        notes TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
    `,
  },
  {
    version: 3,
    name: 'research_projects_documents_meetings_approvals',
    sql: `
      CREATE TABLE IF NOT EXISTS research_projects (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        project_code TEXT NOT NULL UNIQUE,
        title TEXT NOT NULL,
        category TEXT NOT NULL DEFAULT 'research' CHECK (category IN ('research', 'innovation')),
        objectives TEXT NOT NULL DEFAULT '',
        research_questions TEXT NOT NULL DEFAULT '',
        scope_limitations TEXT NOT NULL DEFAULT '',
        methodology TEXT NOT NULL DEFAULT '',
        lead_researcher_id INTEGER NOT NULL REFERENCES users(id),
        department_id INTEGER NOT NULL REFERENCES departments(id),
        status TEXT NOT NULL DEFAULT 'registered' CHECK (status IN ('registered', 'proposal', 'approved', 'data_collection', 'analysis', 'completed', 'archived')),
        start_date TEXT,
        target_end_date TEXT,
        executive_summary TEXT NOT NULL DEFAULT '',
        findings TEXT NOT NULL DEFAULT '',
        recommendations TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS research_team_members (
        research_project_id INTEGER NOT NULL REFERENCES research_projects(id) ON DELETE CASCADE,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        role_in_team TEXT NOT NULL DEFAULT 'Researcher',
        PRIMARY KEY (research_project_id, user_id)
      );

      CREATE TABLE IF NOT EXISTS research_surveys (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        research_project_id INTEGER NOT NULL REFERENCES research_projects(id) ON DELETE CASCADE,
        title TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'active', 'closed')),
        target_respondents INTEGER NOT NULL DEFAULT 50,
        created_by INTEGER NOT NULL REFERENCES users(id),
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS research_survey_questions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        survey_id INTEGER NOT NULL REFERENCES research_surveys(id) ON DELETE CASCADE,
        question_text TEXT NOT NULL,
        question_type TEXT NOT NULL DEFAULT 'text' CHECK (question_type IN ('text', 'number', 'single_choice', 'rating')),
        options_json TEXT NOT NULL DEFAULT '[]',
        is_required INTEGER NOT NULL DEFAULT 1,
        sort_order INTEGER NOT NULL DEFAULT 0
      );

      CREATE TABLE IF NOT EXISTS research_survey_responses (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        survey_id INTEGER NOT NULL REFERENCES research_surveys(id) ON DELETE CASCADE,
        respondent_ref TEXT NOT NULL,
        submitted_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        answers_json TEXT NOT NULL,
        submitted_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS research_datasets (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        research_project_id INTEGER NOT NULL REFERENCES research_projects(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        source_type TEXT NOT NULL CHECK (source_type IN ('csv', 'xlsx', 'survey_export', 'manual')),
        row_count INTEGER NOT NULL DEFAULT 0,
        columns_json TEXT NOT NULL DEFAULT '[]',
        validation_summary_json TEXT NOT NULL DEFAULT '{}',
        data_json TEXT NOT NULL DEFAULT '[]',
        uploaded_by INTEGER NOT NULL REFERENCES users(id),
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS projects (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        project_code TEXT NOT NULL UNIQUE,
        title TEXT NOT NULL,
        charter_summary TEXT NOT NULL DEFAULT '',
        objectives TEXT NOT NULL DEFAULT '',
        deliverables TEXT NOT NULL DEFAULT '',
        project_manager_id INTEGER NOT NULL REFERENCES users(id),
        department_id INTEGER NOT NULL REFERENCES departments(id),
        status TEXT NOT NULL DEFAULT 'planning' CHECK (status IN ('planning', 'active', 'on_hold', 'completed', 'closed')),
        start_date TEXT,
        target_end_date TEXT,
        budget_reference TEXT NOT NULL DEFAULT '',
        evaluation_notes TEXT NOT NULL DEFAULT '',
        closure_notes TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS project_members (
        project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        role_label TEXT NOT NULL DEFAULT 'Member',
        PRIMARY KEY (project_id, user_id)
      );

      CREATE TABLE IF NOT EXISTS project_milestones (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        title TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        due_date TEXT,
        status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'in_progress', 'completed', 'delayed')),
        dependency_milestone_id INTEGER REFERENCES project_milestones(id) ON DELETE SET NULL,
        sort_order INTEGER NOT NULL DEFAULT 0
      );

      CREATE TABLE IF NOT EXISTS project_risks_issues (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        entry_type TEXT NOT NULL CHECK (entry_type IN ('risk', 'issue')),
        title TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        severity TEXT NOT NULL DEFAULT 'medium' CHECK (severity IN ('low', 'medium', 'high', 'critical')),
        mitigation_plan TEXT NOT NULL DEFAULT '',
        owner_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
        status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'mitigating', 'resolved', 'closed')),
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS document_folders (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        parent_folder_id INTEGER REFERENCES document_folders(id) ON DELETE CASCADE,
        department_id INTEGER REFERENCES departments(id) ON DELETE SET NULL,
        access_level TEXT NOT NULL DEFAULT 'public_internal' CHECK (access_level IN ('public_internal', 'department', 'restricted')),
        created_by INTEGER NOT NULL REFERENCES users(id),
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS documents (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        doc_code TEXT NOT NULL UNIQUE,
        title TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        category TEXT NOT NULL,
        folder_id INTEGER REFERENCES document_folders(id) ON DELETE SET NULL,
        department_id INTEGER REFERENCES departments(id) ON DELETE SET NULL,
        owner_id INTEGER NOT NULL REFERENCES users(id),
        access_level TEXT NOT NULL DEFAULT 'department' CHECK (access_level IN ('public_internal', 'department', 'restricted')),
        status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'in_review', 'approved', 'archived', 'expired')),
        tags_json TEXT NOT NULL DEFAULT '[]',
        retention_policy TEXT NOT NULL DEFAULT '5 Years Standard',
        expires_at TEXT,
        current_version INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now')),
        deleted_at TEXT
      );

      CREATE TABLE IF NOT EXISTS document_versions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        document_id INTEGER NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
        version_number INTEGER NOT NULL,
        original_filename TEXT NOT NULL,
        stored_filename TEXT NOT NULL,
        mime_type TEXT NOT NULL,
        file_size INTEGER NOT NULL,
        sha256_hash TEXT NOT NULL,
        uploaded_by INTEGER NOT NULL REFERENCES users(id),
        change_notes TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        UNIQUE(document_id, version_number)
      );

      CREATE TABLE IF NOT EXISTS document_access_grants (
        document_id INTEGER NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        can_edit INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY (document_id, user_id)
      );

      CREATE TABLE IF NOT EXISTS meetings (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        meeting_code TEXT NOT NULL UNIQUE,
        title TEXT NOT NULL,
        meeting_type TEXT NOT NULL DEFAULT 'Operational',
        department_id INTEGER REFERENCES departments(id) ON DELETE SET NULL,
        organizer_id INTEGER NOT NULL REFERENCES users(id),
        scheduled_start TEXT NOT NULL,
        scheduled_end TEXT NOT NULL,
        location_or_link TEXT NOT NULL DEFAULT 'Boardroom A',
        agenda TEXT NOT NULL DEFAULT '',
        minutes TEXT NOT NULL DEFAULT '',
        decisions TEXT NOT NULL DEFAULT '',
        resolutions TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled', 'in_progress', 'completed', 'cancelled')),
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS meeting_participants (
        meeting_id INTEGER NOT NULL REFERENCES meetings(id) ON DELETE CASCADE,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        rsvp_status TEXT NOT NULL DEFAULT 'invited' CHECK (rsvp_status IN ('invited', 'accepted', 'declined')),
        attended INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY (meeting_id, user_id)
      );

      CREATE TABLE IF NOT EXISTS meeting_action_items (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        meeting_id INTEGER NOT NULL REFERENCES meetings(id) ON DELETE CASCADE,
        description TEXT NOT NULL,
        assignee_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
        due_date TEXT,
        linked_task_id INTEGER REFERENCES tasks(id) ON DELETE SET NULL,
        status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'completed'))
      );

      CREATE TABLE IF NOT EXISTS approval_routes (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL UNIQUE,
        entity_type TEXT NOT NULL CHECK (entity_type IN ('request', 'document', 'research', 'project', 'supply_replenishment', 'general')),
        department_id INTEGER REFERENCES departments(id) ON DELETE SET NULL,
        is_active INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS approval_route_steps (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        route_id INTEGER NOT NULL REFERENCES approval_routes(id) ON DELETE CASCADE,
        step_order INTEGER NOT NULL,
        step_name TEXT NOT NULL,
        approver_role_id INTEGER REFERENCES roles(id) ON DELETE SET NULL,
        specific_approver_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
        require_separation_of_duties INTEGER NOT NULL DEFAULT 1,
        sla_hours INTEGER NOT NULL DEFAULT 48,
        UNIQUE(route_id, step_order)
      );

      CREATE TABLE IF NOT EXISTS approval_requests (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        approval_code TEXT NOT NULL UNIQUE,
        route_id INTEGER NOT NULL REFERENCES approval_routes(id),
        entity_type TEXT NOT NULL,
        entity_id INTEGER,
        title TEXT NOT NULL,
        summary TEXT NOT NULL DEFAULT '',
        requester_id INTEGER NOT NULL REFERENCES users(id),
        department_id INTEGER REFERENCES departments(id) ON DELETE SET NULL,
        current_step_order INTEGER NOT NULL DEFAULT 1,
        status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'in_review', 'returned', 'approved', 'rejected', 'escalated')),
        deadline TEXT,
        delegated_to_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS approval_actions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        approval_request_id INTEGER NOT NULL REFERENCES approval_requests(id) ON DELETE CASCADE,
        step_order INTEGER NOT NULL,
        actor_id INTEGER NOT NULL REFERENCES users(id),
        decision TEXT NOT NULL CHECK (decision IN ('recommend', 'approve', 'reject', 'return', 'delegate', 'escalate')),
        comments TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
    `,
  },
  {
    version: 4,
    name: 'knowledge_collaboration_inquiries_admin',
    sql: `
      CREATE TABLE IF NOT EXISTS knowledge_articles (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        article_code TEXT NOT NULL UNIQUE,
        title TEXT NOT NULL,
        category TEXT NOT NULL CHECK (category IN ('policy', 'procedure', 'manual', 'work_instruction', 'faq', 'training', 'template', 'decision', 'lesson_learned', 'best_practice')),
        department_id INTEGER REFERENCES departments(id) ON DELETE SET NULL,
        author_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
        approved_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'archived')),
        version INTEGER NOT NULL DEFAULT 1,
        access_level TEXT NOT NULL DEFAULT 'all' CHECK (access_level IN ('all', 'department', 'management')),
        content_markdown TEXT NOT NULL,
        tags_json TEXT NOT NULL DEFAULT '[]',
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS channels (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        channel_type TEXT NOT NULL CHECK (channel_type IN ('department', 'group', 'project', 'direct')),
        department_id INTEGER REFERENCES departments(id) ON DELETE CASCADE,
        project_id INTEGER REFERENCES projects(id) ON DELETE CASCADE,
        created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS channel_members (
        channel_id INTEGER NOT NULL REFERENCES channels(id) ON DELETE CASCADE,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        last_read_at TEXT,
        PRIMARY KEY (channel_id, user_id)
      );

      CREATE TABLE IF NOT EXISTS messages (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        channel_id INTEGER NOT NULL REFERENCES channels(id) ON DELETE CASCADE,
        sender_id INTEGER NOT NULL REFERENCES users(id),
        body TEXT NOT NULL,
        attachment_doc_id INTEGER REFERENCES documents(id) ON DELETE SET NULL,
        mentions_json TEXT NOT NULL DEFAULT '[]',
        linked_entity_type TEXT,
        linked_entity_id INTEGER,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS notifications (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        title TEXT NOT NULL,
        body TEXT NOT NULL,
        category TEXT NOT NULL DEFAULT 'system',
        link_path TEXT NOT NULL DEFAULT '/',
        is_read INTEGER NOT NULL DEFAULT 0,
        read_at TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE INDEX IF NOT EXISTS idx_notifications_user_read ON notifications(user_id, is_read);

      CREATE TABLE IF NOT EXISTS member_inquiries (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        inquiry_code TEXT NOT NULL UNIQUE,
        member_ref TEXT NOT NULL DEFAULT '',
        member_name TEXT NOT NULL,
        channel_source TEXT NOT NULL DEFAULT 'walk_in' CHECK (channel_source IN ('walk_in', 'manual_phone', 'manual_email', 'manual_social', 'csv_import')),
        category TEXT NOT NULL,
        subject TEXT NOT NULL,
        description TEXT NOT NULL,
        assigned_department_id INTEGER REFERENCES departments(id) ON DELETE SET NULL,
        assigned_to_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
        status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'assigned', 'in_progress', 'escalated', 'resolved', 'closed')),
        priority TEXT NOT NULL DEFAULT 'medium' CHECK (priority IN ('low', 'medium', 'high', 'urgent')),
        response_notes TEXT NOT NULL DEFAULT '',
        follow_up_date TEXT,
        resolved_at TEXT,
        created_by INTEGER NOT NULL REFERENCES users(id),
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS member_inquiry_logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        inquiry_id INTEGER NOT NULL REFERENCES member_inquiries(id) ON DELETE CASCADE,
        actor_id INTEGER NOT NULL REFERENCES users(id),
        action TEXT NOT NULL,
        notes TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS audit_logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        actor_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
        actor_email TEXT NOT NULL DEFAULT '',
        action TEXT NOT NULL,
        entity_type TEXT NOT NULL,
        entity_id TEXT NOT NULL DEFAULT '',
        details_json TEXT NOT NULL DEFAULT '{}',
        ip_address TEXT NOT NULL DEFAULT '',
        severity TEXT NOT NULL DEFAULT 'info' CHECK (severity IN ('info', 'warning', 'security')),
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_logs(created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_audit_entity ON audit_logs(entity_type, entity_id);

      CREATE TABLE IF NOT EXISTS integrations (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        code TEXT NOT NULL UNIQUE,
        name TEXT NOT NULL,
        category TEXT NOT NULL,
        description TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'unconfigured' CHECK (status IN ('unconfigured', 'configured_inactive', 'unavailable', 'error')),
        endpoint_url TEXT NOT NULL DEFAULT '',
        config_json TEXT NOT NULL DEFAULT '{}',
        last_checked_at TEXT,
        last_error TEXT NOT NULL DEFAULT 'External credentials not configured',
        updated_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS integration_logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        integration_id INTEGER NOT NULL REFERENCES integrations(id) ON DELETE CASCADE,
        event_type TEXT NOT NULL,
        status TEXT NOT NULL,
        message TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS backup_records (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        backup_filename TEXT NOT NULL UNIQUE,
        file_size INTEGER NOT NULL,
        sha256_hash TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'completed' CHECK (status IN ('completed', 'verified', 'failed')),
        verified_restore_at TEXT,
        verification_notes TEXT NOT NULL DEFAULT '',
        created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS system_config (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL,
        updated_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
    `,
  },
  {
    version: 5,
    name: 'member_portal_and_two_way_messaging',
    sql: `
      CREATE TABLE IF NOT EXISTS member_accounts (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        member_code TEXT NOT NULL UNIQUE,
        mobile_number TEXT NOT NULL UNIQUE,
        email TEXT UNIQUE,
        password_hash TEXT NOT NULL,
        full_name TEXT NOT NULL,
        membership_number TEXT NOT NULL DEFAULT '',
        date_of_birth TEXT NOT NULL DEFAULT '',
        branch_or_office TEXT NOT NULL DEFAULT '',
        address TEXT NOT NULL DEFAULT '',
        occupation_or_agency TEXT NOT NULL DEFAULT '',
        account_status TEXT NOT NULL DEFAULT 'registered' CHECK (
          account_status IN (
            'registered',
            'contact_verified',
            'verification_pending',
            'verified_member',
            'suspended',
            'restricted'
          )
        ),
        mobile_verified INTEGER NOT NULL DEFAULT 0,
        email_verified INTEGER NOT NULL DEFAULT 0,
        terms_accepted_at TEXT,
        privacy_accepted_at TEXT,
        mfa_enabled INTEGER NOT NULL DEFAULT 0,
        mfa_secret_enc TEXT NOT NULL DEFAULT '',
        mfa_backup_codes_hash TEXT NOT NULL DEFAULT '[]',
        storage_used_bytes INTEGER NOT NULL DEFAULT 0,
        storage_quota_bytes INTEGER NOT NULL DEFAULT 52428800,
        verification_submitted_at TEXT,
        verification_notes TEXT NOT NULL DEFAULT '',
        verified_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        verified_at TEXT,
        restriction_reason TEXT NOT NULL DEFAULT '',
        failed_login_attempts INTEGER NOT NULL DEFAULT 0,
        locked_until TEXT,
        last_login_at TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE INDEX IF NOT EXISTS idx_member_accounts_status ON member_accounts(account_status);
      CREATE INDEX IF NOT EXISTS idx_member_accounts_membership_no ON member_accounts(membership_number);

      CREATE TABLE IF NOT EXISTS member_sessions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        member_id INTEGER NOT NULL REFERENCES member_accounts(id) ON DELETE CASCADE,
        token_hash TEXT NOT NULL UNIQUE,
        mfa_verified INTEGER NOT NULL DEFAULT 0,
        ip_address TEXT NOT NULL DEFAULT '',
        user_agent TEXT NOT NULL DEFAULT '',
        expires_at TEXT NOT NULL,
        revoked_at TEXT,
        last_active_at TEXT NOT NULL DEFAULT (datetime('now')),
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE INDEX IF NOT EXISTS idx_member_sessions_member ON member_sessions(member_id);

      CREATE TABLE IF NOT EXISTS member_otp_challenges (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        member_id INTEGER NOT NULL REFERENCES member_accounts(id) ON DELETE CASCADE,
        channel TEXT NOT NULL CHECK (channel IN ('mobile', 'email')),
        target TEXT NOT NULL,
        purpose TEXT NOT NULL CHECK (purpose IN ('contact_verify', 'password_reset', 'mfa_step_up')),
        code_hash TEXT NOT NULL,
        attempts INTEGER NOT NULL DEFAULT 0,
        max_attempts INTEGER NOT NULL DEFAULT 5,
        expires_at TEXT NOT NULL,
        consumed_at TEXT,
        delivery_status TEXT NOT NULL DEFAULT 'provider_unconfigured',
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS member_login_history (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        member_id INTEGER NOT NULL REFERENCES member_accounts(id) ON DELETE CASCADE,
        event_type TEXT NOT NULL,
        ip_address TEXT NOT NULL DEFAULT '',
        user_agent TEXT NOT NULL DEFAULT '',
        risk_flag INTEGER NOT NULL DEFAULT 0,
        details TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE INDEX IF NOT EXISTS idx_member_login_history_member ON member_login_history(member_id, created_at DESC);

      CREATE TABLE IF NOT EXISTS member_account_history (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        member_id INTEGER NOT NULL REFERENCES member_accounts(id) ON DELETE CASCADE,
        actor_type TEXT NOT NULL CHECK (actor_type IN ('member', 'staff', 'system')),
        actor_name TEXT NOT NULL DEFAULT '',
        action TEXT NOT NULL,
        summary TEXT NOT NULL,
        metadata_json TEXT NOT NULL DEFAULT '{}',
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS member_notification_preferences (
        member_id INTEGER PRIMARY KEY REFERENCES member_accounts(id) ON DELETE CASCADE,
        in_app_enabled INTEGER NOT NULL DEFAULT 1,
        email_enabled INTEGER NOT NULL DEFAULT 1,
        sms_enabled INTEGER NOT NULL DEFAULT 1,
        announcements_enabled INTEGER NOT NULL DEFAULT 1,
        security_alerts_enabled INTEGER NOT NULL DEFAULT 1,
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS member_notifications (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        member_id INTEGER NOT NULL REFERENCES member_accounts(id) ON DELETE CASCADE,
        title TEXT NOT NULL,
        body TEXT NOT NULL,
        category TEXT NOT NULL DEFAULT 'general',
        link_path TEXT NOT NULL DEFAULT '/portal',
        is_read INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE INDEX IF NOT EXISTS idx_member_notifications_member ON member_notifications(member_id, is_read, created_at DESC);

      CREATE TABLE IF NOT EXISTS portal_inquiry_categories (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        slug TEXT NOT NULL UNIQUE,
        name TEXT NOT NULL UNIQUE,
        description TEXT NOT NULL DEFAULT '',
        default_department_id INTEGER NOT NULL REFERENCES departments(id) ON DELETE RESTRICT,
        default_assignee_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
        priority_default TEXT NOT NULL DEFAULT 'medium' CHECK (priority_default IN ('low', 'medium', 'high', 'urgent')),
        sla_first_response_hours INTEGER NOT NULL DEFAULT 8,
        sla_resolution_hours INTEGER NOT NULL DEFAULT 48,
        allow_member_reopen INTEGER NOT NULL DEFAULT 1,
        reopen_window_days INTEGER NOT NULL DEFAULT 7,
        requires_verified_member INTEGER NOT NULL DEFAULT 0,
        sort_order INTEGER NOT NULL DEFAULT 10,
        is_active INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS member_conversations (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        conversation_code TEXT NOT NULL UNIQUE,
        member_id INTEGER NOT NULL REFERENCES member_accounts(id) ON DELETE CASCADE,
        category_id INTEGER NOT NULL REFERENCES portal_inquiry_categories(id) ON DELETE RESTRICT,
        subject TEXT NOT NULL,
        assigned_department_id INTEGER NOT NULL REFERENCES departments(id) ON DELETE RESTRICT,
        assigned_employee_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
        status TEXT NOT NULL DEFAULT 'new' CHECK (
          status IN (
            'new',
            'pending_assignment',
            'assigned',
            'in_progress',
            'waiting_for_member',
            'waiting_for_department',
            'resolved',
            'closed',
            'reopened'
          )
        ),
        priority TEXT NOT NULL DEFAULT 'medium' CHECK (priority IN ('low', 'medium', 'high', 'urgent')),
        escalation_level INTEGER NOT NULL DEFAULT 0,
        escalation_reason TEXT NOT NULL DEFAULT '',
        resolution_summary TEXT NOT NULL DEFAULT '',
        resolved_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        first_staff_response_at TEXT,
        resolved_at TEXT,
        closed_at TEXT,
        reopened_at TEXT,
        reopen_count INTEGER NOT NULL DEFAULT 0,
        last_activity_at TEXT NOT NULL DEFAULT (datetime('now')),
        last_member_read_at TEXT,
        last_staff_read_at TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE INDEX IF NOT EXISTS idx_member_conv_member ON member_conversations(member_id, last_activity_at DESC);
      CREATE INDEX IF NOT EXISTS idx_member_conv_dept_status ON member_conversations(assigned_department_id, status, last_activity_at DESC);

      CREATE TABLE IF NOT EXISTS member_conversation_messages (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        conversation_id INTEGER NOT NULL REFERENCES member_conversations(id) ON DELETE CASCADE,
        sender_type TEXT NOT NULL CHECK (sender_type IN ('member', 'staff', 'system')),
        sender_member_id INTEGER REFERENCES member_accounts(id) ON DELETE SET NULL,
        sender_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
        visibility TEXT NOT NULL DEFAULT 'public' CHECK (visibility IN ('public', 'internal_note')),
        body TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE INDEX IF NOT EXISTS idx_member_conv_msgs ON member_conversation_messages(conversation_id, created_at ASC);

      CREATE TABLE IF NOT EXISTS member_conversation_attachments (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        conversation_id INTEGER NOT NULL REFERENCES member_conversations(id) ON DELETE CASCADE,
        message_id INTEGER REFERENCES member_conversation_messages(id) ON DELETE SET NULL,
        uploader_type TEXT NOT NULL CHECK (uploader_type IN ('member', 'staff')),
        uploader_member_id INTEGER REFERENCES member_accounts(id) ON DELETE SET NULL,
        uploader_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
        original_filename TEXT NOT NULL,
        stored_filename TEXT NOT NULL UNIQUE,
        mime_type TEXT NOT NULL,
        file_size INTEGER NOT NULL,
        sha256_hash TEXT NOT NULL,
        scan_status TEXT NOT NULL DEFAULT 'scanner_unavailable' CHECK (scan_status IN ('clean', 'scanner_unavailable', 'quarantined')),
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS member_conversation_history (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        conversation_id INTEGER NOT NULL REFERENCES member_conversations(id) ON DELETE CASCADE,
        actor_type TEXT NOT NULL CHECK (actor_type IN ('member', 'staff', 'system')),
        actor_name TEXT NOT NULL,
        action TEXT NOT NULL,
        from_status TEXT NOT NULL DEFAULT '',
        to_status TEXT NOT NULL DEFAULT '',
        notes TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS portal_help_articles (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        slug TEXT NOT NULL UNIQUE,
        title TEXT NOT NULL,
        category TEXT NOT NULL,
        article_type TEXT NOT NULL DEFAULT 'faq' CHECK (article_type IN ('faq', 'guide')),
        summary TEXT NOT NULL DEFAULT '',
        content_markdown TEXT NOT NULL,
        is_public INTEGER NOT NULL DEFAULT 1,
        approval_status TEXT NOT NULL DEFAULT 'published' CHECK (approval_status IN ('draft', 'pending_approval', 'published', 'archived')),
        sort_order INTEGER NOT NULL DEFAULT 10,
        author_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
        approved_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        approved_at TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS portal_announcements (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        title TEXT NOT NULL,
        summary TEXT NOT NULL DEFAULT '',
        body TEXT NOT NULL,
        audience TEXT NOT NULL DEFAULT 'all' CHECK (audience IN ('all', 'verified_members')),
        priority TEXT NOT NULL DEFAULT 'normal' CHECK (priority IN ('normal', 'important', 'urgent')),
        is_pinned INTEGER NOT NULL DEFAULT 0,
        approval_status TEXT NOT NULL DEFAULT 'published' CHECK (approval_status IN ('draft', 'pending_approval', 'published', 'archived')),
        published_at TEXT DEFAULT (datetime('now')),
        expires_at TEXT,
        author_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
        approved_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS portal_settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL,
        updated_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
    `,
  },
  {
    version: 6,
    name: 'messenger_productivity_suite',
    sql: `
      CREATE TABLE IF NOT EXISTS saved_replies (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        shortcut TEXT NOT NULL UNIQUE,
        title TEXT NOT NULL,
        body TEXT NOT NULL,
        department_id INTEGER REFERENCES departments(id) ON DELETE SET NULL,
        created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        usage_count INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE INDEX IF NOT EXISTS idx_saved_replies_usage ON saved_replies(usage_count DESC, shortcut ASC);

      CREATE TABLE IF NOT EXISTS conversation_labels (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        slug TEXT NOT NULL UNIQUE,
        name TEXT NOT NULL UNIQUE,
        color TEXT NOT NULL DEFAULT '#2E7D32',
        description TEXT NOT NULL DEFAULT '',
        created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS conversation_label_links (
        conversation_id INTEGER NOT NULL REFERENCES member_conversations(id) ON DELETE CASCADE,
        label_id INTEGER NOT NULL REFERENCES conversation_labels(id) ON DELETE CASCADE,
        added_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        PRIMARY KEY (conversation_id, label_id)
      );

      CREATE INDEX IF NOT EXISTS idx_conv_label_links_label ON conversation_label_links(label_id);

      CREATE TABLE IF NOT EXISTS member_crm_notes (
        member_id INTEGER PRIMARY KEY REFERENCES member_accounts(id) ON DELETE CASCADE,
        notes TEXT NOT NULL DEFAULT '',
        updated_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      ALTER TABLE member_conversations ADD COLUMN last_away_notice_at TEXT;
    `,
  },
  {
    version: 7,
    name: 'messenger_delight_csat_sla',
    sql: `
      ALTER TABLE member_conversation_messages
        ADD COLUMN reply_to_message_id INTEGER REFERENCES member_conversation_messages(id) ON DELETE SET NULL;

      CREATE TABLE IF NOT EXISTS message_reactions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        message_id INTEGER NOT NULL REFERENCES member_conversation_messages(id) ON DELETE CASCADE,
        actor_type TEXT NOT NULL CHECK (actor_type IN ('member', 'staff')),
        actor_id INTEGER NOT NULL,
        actor_name TEXT NOT NULL DEFAULT '',
        emoji TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        UNIQUE(message_id, actor_type, actor_id, emoji)
      );

      CREATE INDEX IF NOT EXISTS idx_message_reactions_msg ON message_reactions(message_id);

      CREATE TABLE IF NOT EXISTS conversation_ratings (
        conversation_id INTEGER PRIMARY KEY REFERENCES member_conversations(id) ON DELETE CASCADE,
        member_id INTEGER NOT NULL REFERENCES member_accounts(id) ON DELETE CASCADE,
        rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
        feedback TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE INDEX IF NOT EXISTS idx_conversation_ratings_member ON conversation_ratings(member_id);
    `,
  },
  {
    version: 8,
    name: 'security_integrity_privacy_hardening',
    sql: `
      CREATE TABLE IF NOT EXISTS sequence_counters (
        prefix TEXT NOT NULL,
        year INTEGER NOT NULL,
        last_value INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY (prefix, year)
      );

      CREATE TABLE IF NOT EXISTS member_mfa_challenges (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        member_id INTEGER NOT NULL REFERENCES member_accounts(id) ON DELETE CASCADE,
        challenge_token_hash TEXT NOT NULL UNIQUE,
        attempts INTEGER NOT NULL DEFAULT 0,
        max_attempts INTEGER NOT NULL DEFAULT 5,
        expires_at TEXT NOT NULL,
        consumed_at TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE INDEX IF NOT EXISTS idx_member_mfa_challenges_member ON member_mfa_challenges(member_id);

      ALTER TABLE mfa_challenges ADD COLUMN attempts INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE mfa_challenges ADD COLUMN max_attempts INTEGER NOT NULL DEFAULT 5;

      ALTER TABLE users ADD COLUMN mfa_pending_secret_enc TEXT;
      ALTER TABLE member_accounts ADD COLUMN mfa_pending_secret_enc TEXT NOT NULL DEFAULT '';

      CREATE TABLE IF NOT EXISTS member_privacy_requests (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        request_code TEXT NOT NULL UNIQUE,
        member_id INTEGER NOT NULL REFERENCES member_accounts(id) ON DELETE CASCADE,
        request_type TEXT NOT NULL CHECK (request_type IN ('data_export', 'rectification', 'erasure', 'objection')),
        reason TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'submitted' CHECK (status IN ('submitted', 'in_review', 'completed', 'rejected')),
        handled_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        resolution_notes TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE INDEX IF NOT EXISTS idx_member_privacy_requests_member ON member_privacy_requests(member_id);
      CREATE INDEX IF NOT EXISTS idx_mc_member_dept_status ON member_conversations(member_id, assigned_department_id, status);
      CREATE INDEX IF NOT EXISTS idx_mcm_conv_vis_id ON member_conversation_messages(conversation_id, visibility, id);
      CREATE INDEX IF NOT EXISTS idx_member_sessions_active ON member_sessions(member_id, revoked_at, expires_at);
      CREATE INDEX IF NOT EXISTS idx_user_sessions_active ON user_sessions(user_id, revoked_at, expires_at);
      CREATE INDEX IF NOT EXISTS idx_tasks_dept_del_status ON tasks(department_id, deleted_at, status);
      CREATE INDEX IF NOT EXISTS idx_audit_logs_entity_created ON audit_logs(entity_type, created_at);
    `,
  },
  {
    version: 9,
    name: 'member_broadcasts_and_campaigns',
    sql: `
      CREATE TABLE IF NOT EXISTS broadcast_contacts (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        member_account_id INTEGER REFERENCES member_accounts(id) ON DELETE SET NULL,
        membership_number TEXT NOT NULL DEFAULT '',
        full_name TEXT NOT NULL,
        mobile_number TEXT NOT NULL DEFAULT '',
        email TEXT NOT NULL DEFAULT '',
        membership_status TEXT NOT NULL DEFAULT 'active' CHECK (
          membership_status IN ('active', 'inactive', 'pending', 'retired', 'terminated')
        ),
        area_municipality TEXT NOT NULL DEFAULT '',
        district TEXT NOT NULL DEFAULT '',
        branch TEXT NOT NULL DEFAULT '',
        admission_date TEXT NOT NULL DEFAULT '',
        source TEXT NOT NULL DEFAULT 'portal_sync' CHECK (
          source IN ('portal_sync', 'csv_import', 'xlsx_import', 'manual')
        ),
        is_mobile_valid INTEGER NOT NULL DEFAULT 0,
        is_email_valid INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE INDEX IF NOT EXISTS idx_bc_contacts_member_acct ON broadcast_contacts(member_account_id);
      CREATE INDEX IF NOT EXISTS idx_bc_contacts_membership_no ON broadcast_contacts(membership_number);
      CREATE INDEX IF NOT EXISTS idx_bc_contacts_mobile ON broadcast_contacts(mobile_number);
      CREATE INDEX IF NOT EXISTS idx_bc_contacts_email ON broadcast_contacts(email);
      CREATE INDEX IF NOT EXISTS idx_bc_contacts_filters ON broadcast_contacts(membership_status, branch, district, area_municipality);

      CREATE TABLE IF NOT EXISTS broadcast_imports (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        import_code TEXT NOT NULL UNIQUE,
        filename TEXT NOT NULL,
        source_type TEXT NOT NULL CHECK (source_type IN ('csv', 'xlsx')),
        field_mapping_json TEXT NOT NULL DEFAULT '{}',
        total_rows INTEGER NOT NULL DEFAULT 0,
        imported_count INTEGER NOT NULL DEFAULT 0,
        updated_count INTEGER NOT NULL DEFAULT 0,
        duplicate_count INTEGER NOT NULL DEFAULT 0,
        invalid_contact_count INTEGER NOT NULL DEFAULT 0,
        skipped_opt_out_count INTEGER NOT NULL DEFAULT 0,
        uploaded_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS broadcast_opt_outs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        contact_id INTEGER REFERENCES broadcast_contacts(id) ON DELETE SET NULL,
        member_account_id INTEGER REFERENCES member_accounts(id) ON DELETE SET NULL,
        mobile_number TEXT NOT NULL DEFAULT '',
        email TEXT NOT NULL DEFAULT '',
        category TEXT NOT NULL DEFAULT 'all' CHECK (
          category IN ('all', 'announcements', 'promotions', 'loan_advisories', 'general_assembly', 'status_notices')
        ),
        channel TEXT NOT NULL DEFAULT 'all' CHECK (channel IN ('all', 'sms', 'email', 'portal')),
        reason TEXT NOT NULL DEFAULT '',
        recorded_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE INDEX IF NOT EXISTS idx_bc_opt_outs_mobile ON broadcast_opt_outs(mobile_number, category, channel);
      CREATE INDEX IF NOT EXISTS idx_bc_opt_outs_email ON broadcast_opt_outs(email, category, channel);
      CREATE INDEX IF NOT EXISTS idx_bc_opt_outs_contact ON broadcast_opt_outs(contact_id);

      CREATE TABLE IF NOT EXISTS broadcast_audiences (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL UNIQUE,
        description TEXT NOT NULL DEFAULT '',
        logic_operator TEXT NOT NULL DEFAULT 'AND' CHECK (logic_operator IN ('AND', 'OR')),
        rules_json TEXT NOT NULL DEFAULT '[]',
        created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS broadcast_templates (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        code TEXT NOT NULL UNIQUE,
        name TEXT NOT NULL,
        category TEXT NOT NULL DEFAULT 'announcements' CHECK (
          category IN ('announcements', 'promotions', 'loan_advisories', 'general_assembly', 'status_notices')
        ),
        template_type TEXT NOT NULL DEFAULT 'campaign' CHECK (template_type IN ('campaign', 'status_notice')),
        subject TEXT NOT NULL DEFAULT '',
        sms_body TEXT NOT NULL DEFAULT '',
        email_body TEXT NOT NULL DEFAULT '',
        portal_body TEXT NOT NULL DEFAULT '',
        is_approved INTEGER NOT NULL DEFAULT 1,
        approved_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS broadcast_campaigns (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        campaign_code TEXT NOT NULL UNIQUE,
        title TEXT NOT NULL,
        category TEXT NOT NULL DEFAULT 'announcements' CHECK (
          category IN ('announcements', 'promotions', 'loan_advisories', 'general_assembly', 'status_notices')
        ),
        audience_id INTEGER REFERENCES broadcast_audiences(id) ON DELETE SET NULL,
        audience_logic TEXT NOT NULL DEFAULT 'AND' CHECK (audience_logic IN ('AND', 'OR')),
        audience_rules_json TEXT NOT NULL DEFAULT '[]',
        channels_json TEXT NOT NULL DEFAULT '["portal"]',
        subject TEXT NOT NULL DEFAULT '',
        sms_body TEXT NOT NULL DEFAULT '',
        email_body TEXT NOT NULL DEFAULT '',
        portal_body TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'draft' CHECK (
          status IN ('draft', 'pending_approval', 'approved', 'rejected', 'scheduled', 'sending', 'sent', 'cancelled')
        ),
        scheduled_at TEXT,
        estimated_recipients INTEGER NOT NULL DEFAULT 0,
        sms_segments_per_msg INTEGER NOT NULL DEFAULT 0,
        estimated_sms_credits INTEGER NOT NULL DEFAULT 0,
        estimated_sms_cost_php REAL NOT NULL DEFAULT 0,
        sms_rate_php REAL NOT NULL DEFAULT 0.56,
        creator_id INTEGER NOT NULL REFERENCES users(id),
        approver_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
        approved_at TEXT,
        rejection_reason TEXT NOT NULL DEFAULT '',
        sent_at TEXT,
        sent_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE INDEX IF NOT EXISTS idx_bc_campaigns_status ON broadcast_campaigns(status, created_at DESC);

      CREATE TABLE IF NOT EXISTS broadcast_status_notices (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        notice_code TEXT NOT NULL UNIQUE,
        contact_id INTEGER NOT NULL REFERENCES broadcast_contacts(id) ON DELETE CASCADE,
        member_account_id INTEGER REFERENCES member_accounts(id) ON DELETE SET NULL,
        template_id INTEGER REFERENCES broadcast_templates(id) ON DELETE SET NULL,
        notice_label TEXT NOT NULL,
        channels_json TEXT NOT NULL DEFAULT '["portal"]',
        rendered_message TEXT NOT NULL,
        sent_by INTEGER NOT NULL REFERENCES users(id),
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE INDEX IF NOT EXISTS idx_bc_status_notices_created ON broadcast_status_notices(created_at DESC);

      CREATE TABLE IF NOT EXISTS broadcast_deliveries (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        campaign_id INTEGER REFERENCES broadcast_campaigns(id) ON DELETE CASCADE,
        status_notice_id INTEGER REFERENCES broadcast_status_notices(id) ON DELETE CASCADE,
        contact_id INTEGER REFERENCES broadcast_contacts(id) ON DELETE SET NULL,
        member_account_id INTEGER REFERENCES member_accounts(id) ON DELETE SET NULL,
        recipient_name TEXT NOT NULL DEFAULT '',
        recipient_target TEXT NOT NULL DEFAULT '',
        channel TEXT NOT NULL CHECK (channel IN ('sms', 'email', 'portal')),
        status TEXT NOT NULL CHECK (
          status IN ('queued', 'sent', 'delivered', 'failed', 'suppressed_opt_out', 'provider_unconfigured')
        ),
        sms_segments INTEGER NOT NULL DEFAULT 0,
        cost_php REAL NOT NULL DEFAULT 0,
        provider_message_id TEXT NOT NULL DEFAULT '',
        failure_reason TEXT NOT NULL DEFAULT '',
        is_test INTEGER NOT NULL DEFAULT 0,
        sent_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE INDEX IF NOT EXISTS idx_bc_deliveries_campaign ON broadcast_deliveries(campaign_id, channel, status);
      CREATE INDEX IF NOT EXISTS idx_bc_deliveries_sent_at ON broadcast_deliveries(sent_at DESC);
    `,
  },
  {
    version: 10,
    name: 'sqlite_fts5_full_text_search',
    sql: `
      -- 1. Broadcast Member Contacts FTS5
      CREATE VIRTUAL TABLE IF NOT EXISTS broadcast_contacts_fts USING fts5(
        full_name,
        membership_number,
        mobile_number,
        email,
        area_municipality,
        district,
        branch,
        content='broadcast_contacts',
        content_rowid='id',
        tokenize='unicode61 tokenchars ''@+_.-'''
      );

      CREATE TRIGGER IF NOT EXISTS trg_bc_contacts_fts_ai AFTER INSERT ON broadcast_contacts BEGIN
        INSERT INTO broadcast_contacts_fts(rowid, full_name, membership_number, mobile_number, email, area_municipality, district, branch)
        VALUES (new.id, new.full_name, new.membership_number, new.mobile_number, new.email, new.area_municipality, new.district, new.branch);
      END;
      CREATE TRIGGER IF NOT EXISTS trg_bc_contacts_fts_ad AFTER DELETE ON broadcast_contacts BEGIN
        INSERT INTO broadcast_contacts_fts(broadcast_contacts_fts, rowid, full_name, membership_number, mobile_number, email, area_municipality, district, branch)
        VALUES ('delete', old.id, old.full_name, old.membership_number, old.mobile_number, old.email, old.area_municipality, old.district, old.branch);
      END;
      CREATE TRIGGER IF NOT EXISTS trg_bc_contacts_fts_au AFTER UPDATE ON broadcast_contacts BEGIN
        INSERT INTO broadcast_contacts_fts(broadcast_contacts_fts, rowid, full_name, membership_number, mobile_number, email, area_municipality, district, branch)
        VALUES ('delete', old.id, old.full_name, old.membership_number, old.mobile_number, old.email, old.area_municipality, old.district, old.branch);
        INSERT INTO broadcast_contacts_fts(rowid, full_name, membership_number, mobile_number, email, area_municipality, district, branch)
        VALUES (new.id, new.full_name, new.membership_number, new.mobile_number, new.email, new.area_municipality, new.district, new.branch);
      END;
      INSERT INTO broadcast_contacts_fts(broadcast_contacts_fts) VALUES ('rebuild');

      -- 2. Staff Users FTS5
      CREATE VIRTUAL TABLE IF NOT EXISTS users_fts USING fts5(
        full_name,
        employee_code,
        email,
        content='users',
        content_rowid='id',
        tokenize='unicode61 tokenchars ''@+_.-'''
      );

      CREATE TRIGGER IF NOT EXISTS trg_users_fts_ai AFTER INSERT ON users BEGIN
        INSERT INTO users_fts(rowid, full_name, employee_code, email)
        VALUES (new.id, new.full_name, new.employee_code, new.email);
      END;
      CREATE TRIGGER IF NOT EXISTS trg_users_fts_ad AFTER DELETE ON users BEGIN
        INSERT INTO users_fts(users_fts, rowid, full_name, employee_code, email)
        VALUES ('delete', old.id, old.full_name, old.employee_code, old.email);
      END;
      CREATE TRIGGER IF NOT EXISTS trg_users_fts_au AFTER UPDATE ON users BEGIN
        INSERT INTO users_fts(users_fts, rowid, full_name, employee_code, email)
        VALUES ('delete', old.id, old.full_name, old.employee_code, old.email);
        INSERT INTO users_fts(rowid, full_name, employee_code, email)
        VALUES (new.id, new.full_name, new.employee_code, new.email);
      END;
      INSERT INTO users_fts(users_fts) VALUES ('rebuild');

      -- 3. Documents FTS5
      CREATE VIRTUAL TABLE IF NOT EXISTS documents_fts USING fts5(
        doc_code,
        title,
        description,
        category,
        tags_json,
        content='documents',
        content_rowid='id',
        tokenize='unicode61 tokenchars ''-_'''
      );

      CREATE TRIGGER IF NOT EXISTS trg_documents_fts_ai AFTER INSERT ON documents BEGIN
        INSERT INTO documents_fts(rowid, doc_code, title, description, category, tags_json)
        VALUES (new.id, new.doc_code, new.title, new.description, new.category, new.tags_json);
      END;
      CREATE TRIGGER IF NOT EXISTS trg_documents_fts_ad AFTER DELETE ON documents BEGIN
        INSERT INTO documents_fts(documents_fts, rowid, doc_code, title, description, category, tags_json)
        VALUES ('delete', old.id, old.doc_code, old.title, old.description, old.category, old.tags_json);
      END;
      CREATE TRIGGER IF NOT EXISTS trg_documents_fts_au AFTER UPDATE ON documents BEGIN
        INSERT INTO documents_fts(documents_fts, rowid, doc_code, title, description, category, tags_json)
        VALUES ('delete', old.id, old.doc_code, old.title, old.description, old.category, old.tags_json);
        INSERT INTO documents_fts(rowid, doc_code, title, description, category, tags_json)
        VALUES (new.id, new.doc_code, new.title, new.description, new.category, new.tags_json);
      END;
      INSERT INTO documents_fts(documents_fts) VALUES ('rebuild');

      -- 4. Knowledge Center Articles FTS5
      CREATE VIRTUAL TABLE IF NOT EXISTS knowledge_articles_fts USING fts5(
        article_code,
        title,
        content_markdown,
        category,
        content='knowledge_articles',
        content_rowid='id',
        tokenize='unicode61 tokenchars ''-_'''
      );

      CREATE TRIGGER IF NOT EXISTS trg_kb_fts_ai AFTER INSERT ON knowledge_articles BEGIN
        INSERT INTO knowledge_articles_fts(rowid, article_code, title, content_markdown, category)
        VALUES (new.id, new.article_code, new.title, new.content_markdown, new.category);
      END;
      CREATE TRIGGER IF NOT EXISTS trg_kb_fts_ad AFTER DELETE ON knowledge_articles BEGIN
        INSERT INTO knowledge_articles_fts(knowledge_articles_fts, rowid, article_code, title, content_markdown, category)
        VALUES ('delete', old.id, old.article_code, old.title, old.content_markdown, old.category);
      END;
      CREATE TRIGGER IF NOT EXISTS trg_kb_fts_au AFTER UPDATE ON knowledge_articles BEGIN
        INSERT INTO knowledge_articles_fts(knowledge_articles_fts, rowid, article_code, title, content_markdown, category)
        VALUES ('delete', old.id, old.article_code, old.title, old.content_markdown, old.category);
        INSERT INTO knowledge_articles_fts(rowid, article_code, title, content_markdown, category)
        VALUES (new.id, new.article_code, new.title, new.content_markdown, new.category);
      END;
      INSERT INTO knowledge_articles_fts(knowledge_articles_fts) VALUES ('rebuild');

      -- 5. Portal Member Accounts FTS5
      CREATE VIRTUAL TABLE IF NOT EXISTS member_accounts_fts USING fts5(
        full_name,
        member_code,
        membership_number,
        mobile_number,
        email,
        branch_or_office,
        content='member_accounts',
        content_rowid='id',
        tokenize='unicode61 tokenchars ''@+_.-'''
      );

      CREATE TRIGGER IF NOT EXISTS trg_member_accounts_fts_ai AFTER INSERT ON member_accounts BEGIN
        INSERT INTO member_accounts_fts(rowid, full_name, member_code, membership_number, mobile_number, email, branch_or_office)
        VALUES (new.id, new.full_name, new.member_code, new.membership_number, new.mobile_number, new.email, new.branch_or_office);
      END;
      CREATE TRIGGER IF NOT EXISTS trg_member_accounts_fts_ad AFTER DELETE ON member_accounts BEGIN
        INSERT INTO member_accounts_fts(member_accounts_fts, rowid, full_name, member_code, membership_number, mobile_number, email, branch_or_office)
        VALUES ('delete', old.id, old.full_name, old.member_code, old.membership_number, old.mobile_number, old.email, old.branch_or_office);
      END;
      CREATE TRIGGER IF NOT EXISTS trg_member_accounts_fts_au AFTER UPDATE ON member_accounts BEGIN
        INSERT INTO member_accounts_fts(member_accounts_fts, rowid, full_name, member_code, membership_number, mobile_number, email, branch_or_office)
        VALUES ('delete', old.id, old.full_name, old.member_code, old.membership_number, old.mobile_number, old.email, old.branch_or_office);
        INSERT INTO member_accounts_fts(rowid, full_name, member_code, membership_number, mobile_number, email, branch_or_office)
        VALUES (new.id, new.full_name, new.member_code, new.membership_number, new.mobile_number, new.email, new.branch_or_office);
      END;
      INSERT INTO member_accounts_fts(member_accounts_fts) VALUES ('rebuild');
    `,
  },
  {
    version: 11,
    name: 'loan_calculator_and_products',
    sql: `
      CREATE TABLE IF NOT EXISTS loan_product_configs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        version INTEGER NOT NULL UNIQUE,
        general_rules_json TEXT NOT NULL,
        products_json TEXT NOT NULL,
        updated_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS loan_assessments (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        assessment_code TEXT NOT NULL UNIQUE,
        member_id INTEGER REFERENCES member_accounts(id) ON DELETE SET NULL,
        conversation_id INTEGER REFERENCES member_conversations(id) ON DELETE SET NULL,
        posted_to_conversation_id INTEGER REFERENCES member_conversations(id) ON DELETE SET NULL,
        member_name TEXT NOT NULL,
        borrower_category TEXT NOT NULL DEFAULT 'Member' CHECK (borrower_category IN ('Member', 'Employee', 'Officer')),
        product_id TEXT NOT NULL,
        product_name TEXT NOT NULL,
        config_version INTEGER NOT NULL DEFAULT 1,
        calculation_method TEXT NOT NULL,
        gross_amount REAL NOT NULL DEFAULT 0,
        term_months INTEGER NOT NULL DEFAULT 0,
        annual_rate_percent REAL NOT NULL DEFAULT 0,
        net_proceeds REAL NOT NULL DEFAULT 0,
        monthly_payment REAL NOT NULL DEFAULT 0,
        decision_status TEXT NOT NULL DEFAULT 'review_required' CHECK (decision_status IN ('eligible', 'review_required', 'ineligible')),
        inputs_json TEXT NOT NULL,
        result_summary_json TEXT NOT NULL,
        config_snapshot_json TEXT NOT NULL,
        created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE INDEX IF NOT EXISTS idx_loan_assessments_member ON loan_assessments(member_id, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_loan_assessments_product ON loan_assessments(product_id, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_loan_assessments_created ON loan_assessments(created_at DESC);
    `,
  },
  {
    version: 12,
    name: 'loan_assessment_member_decisions',
    sql: `
      ALTER TABLE loan_assessments ADD COLUMN posted_message_id INTEGER REFERENCES member_conversation_messages(id) ON DELETE SET NULL;
      ALTER TABLE loan_assessments ADD COLUMN member_decision TEXT NOT NULL DEFAULT 'pending' CHECK (member_decision IN ('pending', 'approved', 'declined'));
      ALTER TABLE loan_assessments ADD COLUMN member_decision_at TEXT;
      ALTER TABLE loan_assessments ADD COLUMN member_decision_note TEXT NOT NULL DEFAULT '';

      CREATE INDEX IF NOT EXISTS idx_loan_assessments_posted_msg ON loan_assessments(posted_message_id);
    `,
  },
  {
    version: 13,
    name: 'collection_category_and_subcategories',
    sql: `
      ALTER TABLE member_conversations ADD COLUMN subcategory_slug TEXT NOT NULL DEFAULT '';
      ALTER TABLE member_conversations ADD COLUMN subcategory_name TEXT NOT NULL DEFAULT '';
      ALTER TABLE member_conversations ADD COLUMN intake_data_json TEXT NOT NULL DEFAULT '{}';

      UPDATE portal_inquiry_categories
      SET slug = 'collection',
          name = 'Collection',
          description = 'Excess payment refund (Sukli), share capital, savings, withdrawal, payments, loan balance, ATM card, and special benefits inquiries.',
          default_department_id = COALESCE(
            (SELECT id FROM departments WHERE code = 'COL' LIMIT 1),
            default_department_id
          ),
          updated_at = datetime('now')
      WHERE slug = 'savings';

      UPDATE portal_help_articles
      SET category = 'Collection',
          title = 'Collection, Sukli, Savings, Share Capital & Withdrawals',
          summary = 'How to inquire about excess payment refunds (sukli), withdrawals, share capital, savings, payments, loan balances, ATM cards, and special benefits.',
          content_markdown = 'Choose **Collection** to connect directly with authorized Collection personnel for excess payment refunds (sukli), share capital, savings, withdrawals, payments, loan balances, ATM card concerns, and special benefits. Verified members may upload supporting payslips or payment receipts securely.',
          updated_at = datetime('now')
      WHERE slug = 'savings-and-share-capital';

      UPDATE portal_announcements
      SET summary = REPLACE(summary, 'Loans, Savings, Membership', 'Loans, Collection, Membership')
      WHERE summary LIKE '%Loans, Savings, Membership%';
    `,
  },
  {
    version: 14,
    name: 'employee_number_and_remittance_dispatches',
    sql: `
      ALTER TABLE member_accounts ADD COLUMN employee_number TEXT NOT NULL DEFAULT '';
      CREATE INDEX IF NOT EXISTS idx_member_accounts_employee_no ON member_accounts(employee_number);

      CREATE TABLE IF NOT EXISTS remittance_batches (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        batch_code TEXT NOT NULL UNIQUE,
        filename TEXT NOT NULL,
        total_rows INTEGER NOT NULL DEFAULT 0,
        sent_count INTEGER NOT NULL DEFAULT 0,
        skipped_count INTEGER NOT NULL DEFAULT 0,
        uploaded_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS remittance_confirmations (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        batch_id INTEGER REFERENCES remittance_batches(id) ON DELETE SET NULL,
        conversation_id INTEGER NOT NULL REFERENCES member_conversations(id) ON DELETE CASCADE,
        message_id INTEGER REFERENCES member_conversation_messages(id) ON DELETE SET NULL,
        member_id INTEGER NOT NULL REFERENCES member_accounts(id) ON DELETE CASCADE,
        voucher_number TEXT NOT NULL DEFAULT '',
        gross_amount REAL NOT NULL DEFAULT 0,
        transaction_fee REAL NOT NULL DEFAULT 0,
        net_amount REAL NOT NULL DEFAULT 0,
        reference_number TEXT NOT NULL DEFAULT '',
        recipient_name TEXT NOT NULL DEFAULT '',
        sender_name TEXT NOT NULL DEFAULT '',
        remittance_channel TEXT NOT NULL DEFAULT '',
        notes TEXT NOT NULL DEFAULT '',
        sent_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE INDEX IF NOT EXISTS idx_remittance_conf_msg ON remittance_confirmations(message_id);
      CREATE INDEX IF NOT EXISTS idx_remittance_conf_conv ON remittance_confirmations(conversation_id, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_remittance_conf_member ON remittance_confirmations(member_id, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_remittance_conf_ref ON remittance_confirmations(reference_number);
      CREATE INDEX IF NOT EXISTS idx_remittance_conf_batch ON remittance_confirmations(batch_id);
    `,
  },
  {
    version: 15,
    name: 'audit_logs_immutability_triggers',
    sql: `
      CREATE TRIGGER IF NOT EXISTS trg_audit_logs_no_update
      BEFORE UPDATE ON audit_logs
      BEGIN
        SELECT RAISE(ABORT, 'audit_logs is append-only and cannot be modified');
      END;

      CREATE TRIGGER IF NOT EXISTS trg_audit_logs_no_delete
      BEFORE DELETE ON audit_logs
      BEGIN
        SELECT RAISE(ABORT, 'audit_logs is append-only and cannot be deleted');
      END;
    `,
  },
  {
    version: 16,
    name: 'phase2_messaging_provider_metadata',
    sql: `
      UPDATE integrations
      SET name = 'Philippine SMS OTP & Alert Gateway (PhilSMS / M360)',
          description = 'Dispatches SMS OTP verification codes, member reply alerts, and approved broadcasts via PhilSMS REST API v3 (recommended PH default), M360 Globe Business, or the configured SMS webhook.',
          last_error = CASE
            WHEN status = 'unconfigured' THEN 'Set PHILSMS_API_TOKEN (recommended) or M360_APP_KEY + M360_APP_SECRET to enable live SMS; OTP operates in supervised sandbox mode until configured.'
            ELSE last_error
          END
      WHERE code = 'sms_gateway';

      UPDATE integrations
      SET name = 'Transactional Email Relay (Resend API / SMTP)',
          description = 'Dispatches staff password recovery emails, member OTP emails, and cooperative notices via Resend HTTPS API (recommended) or organizational SMTP relay.',
          last_error = CASE
            WHEN status = 'unconfigured' THEN 'Set RESEND_API_KEY (recommended) or SMTP_HOST to enable live email delivery.'
            ELSE last_error
          END
      WHERE code = 'smtp_mail';
    `,
  },
  {
    version: 17,
    name: 'online_member_services_and_comaker_approvals',
    sql: `
      CREATE TABLE IF NOT EXISTS membership_applications (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        reference_code TEXT NOT NULL UNIQUE,
        full_name TEXT NOT NULL,
        date_of_birth TEXT NOT NULL,
        civil_status TEXT NOT NULL DEFAULT 'Single',
        mobile_number TEXT NOT NULL,
        email TEXT NOT NULL DEFAULT '',
        home_address TEXT NOT NULL,
        employment_type TEXT NOT NULL DEFAULT 'DepEd Teaching',
        employee_number TEXT NOT NULL DEFAULT '',
        school_or_agency TEXT NOT NULL,
        monthly_salary REAL NOT NULL DEFAULT 0,
        preferred_branch TEXT NOT NULL DEFAULT 'Lucena Main Office',
        pmes_schedule_pref TEXT NOT NULL DEFAULT '',
        beneficiaries_json TEXT NOT NULL DEFAULT '[]',
        status TEXT NOT NULL DEFAULT 'submitted' CHECK (
          status IN ('submitted', 'under_review', 'needs_documents', 'pmes_scheduled', 'approved', 'declined')
        ),
        pmes_completed INTEGER NOT NULL DEFAULT 0,
        issued_membership_number TEXT NOT NULL DEFAULT '',
        reviewer_remarks TEXT NOT NULL DEFAULT '',
        internal_notes TEXT NOT NULL DEFAULT '',
        assigned_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
        approved_member_account_id INTEGER REFERENCES member_accounts(id) ON DELETE SET NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE INDEX IF NOT EXISTS idx_membership_apps_status ON membership_applications(status, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_membership_apps_mobile ON membership_applications(mobile_number);

      CREATE TABLE IF NOT EXISTS member_service_applications (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        reference_code TEXT NOT NULL UNIQUE,
        service_type TEXT NOT NULL CHECK (service_type IN ('loan', 'savings_withdrawal', 'sukli_refund')),
        member_id INTEGER NOT NULL REFERENCES member_accounts(id) ON DELETE CASCADE,
        department_id INTEGER NOT NULL REFERENCES departments(id),
        linked_conversation_id INTEGER REFERENCES member_conversations(id) ON DELETE SET NULL,
        linked_assessment_id INTEGER REFERENCES loan_assessments(id) ON DELETE SET NULL,
        linked_remittance_id INTEGER REFERENCES remittance_confirmations(id) ON DELETE SET NULL,
        product_id TEXT NOT NULL DEFAULT '',
        product_name TEXT NOT NULL DEFAULT '',
        requested_amount REAL NOT NULL DEFAULT 0,
        term_months INTEGER NOT NULL DEFAULT 0,
        payout_method TEXT NOT NULL DEFAULT '',
        payout_details TEXT NOT NULL DEFAULT '',
        payload_json TEXT NOT NULL DEFAULT '{}',
        required_comaker_count INTEGER NOT NULL DEFAULT 0,
        approved_comaker_count INTEGER NOT NULL DEFAULT 0,
        status TEXT NOT NULL DEFAULT 'submitted' CHECK (
          status IN ('awaiting_comakers', 'submitted', 'under_review', 'needs_documents', 'approved', 'for_release', 'released', 'declined', 'cancelled')
        ),
        member_notes TEXT NOT NULL DEFAULT '',
        staff_remarks TEXT NOT NULL DEFAULT '',
        internal_notes TEXT NOT NULL DEFAULT '',
        assigned_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE INDEX IF NOT EXISTS idx_service_apps_member ON member_service_applications(member_id, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_service_apps_type_status ON member_service_applications(service_type, status, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_service_apps_dept ON member_service_applications(department_id, status, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_service_apps_conv ON member_service_applications(linked_conversation_id);

      CREATE TABLE IF NOT EXISTS loan_application_comakers (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        application_id INTEGER NOT NULL REFERENCES member_service_applications(id) ON DELETE CASCADE,
        slot_number INTEGER NOT NULL,
        comaker_member_id INTEGER NOT NULL REFERENCES member_accounts(id) ON DELETE CASCADE,
        status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'declined', 'replaced')),
        consent_accepted INTEGER NOT NULL DEFAULT 0,
        decision_note TEXT NOT NULL DEFAULT '',
        consent_ip TEXT NOT NULL DEFAULT '',
        decided_at TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE INDEX IF NOT EXISTS idx_loan_comakers_app ON loan_application_comakers(application_id, slot_number);
      CREATE INDEX IF NOT EXISTS idx_loan_comakers_member ON loan_application_comakers(comaker_member_id, status, created_at DESC);

      CREATE TABLE IF NOT EXISTS application_status_history (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        application_kind TEXT NOT NULL CHECK (application_kind IN ('membership', 'service')),
        application_id INTEGER NOT NULL,
        visibility TEXT NOT NULL DEFAULT 'public' CHECK (visibility IN ('public', 'internal')),
        actor_type TEXT NOT NULL CHECK (actor_type IN ('applicant', 'member', 'comaker', 'staff', 'system')),
        actor_name TEXT NOT NULL DEFAULT '',
        action TEXT NOT NULL,
        from_status TEXT NOT NULL DEFAULT '',
        to_status TEXT NOT NULL DEFAULT '',
        notes TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE INDEX IF NOT EXISTS idx_app_history_lookup ON application_status_history(application_kind, application_id, id ASC);

      CREATE TABLE IF NOT EXISTS application_attachments (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        application_kind TEXT NOT NULL CHECK (application_kind IN ('membership', 'service')),
        application_id INTEGER NOT NULL,
        document_label TEXT NOT NULL DEFAULT 'Supporting Document',
        uploaded_by_type TEXT NOT NULL CHECK (uploaded_by_type IN ('applicant', 'member', 'staff')),
        uploaded_by_id INTEGER,
        original_filename TEXT NOT NULL,
        stored_filename TEXT NOT NULL,
        mime_type TEXT NOT NULL,
        file_size INTEGER NOT NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE INDEX IF NOT EXISTS idx_app_attachments_lookup ON application_attachments(application_kind, application_id);
    `,
  },
  {
    version: 18,
    name: 'tighten_unverified_member_restrictions',
    sql: `
      UPDATE portal_inquiry_categories
      SET requires_verified_member = 1,
          updated_at = datetime('now')
      WHERE slug IN ('loans', 'collection');

      INSERT OR IGNORE INTO portal_settings (key, value) VALUES ('unverified_max_open_conversations', '1');
      INSERT OR IGNORE INTO portal_settings (key, value) VALUES ('unverified_storage_quota_mb', '10');
    `,
  },
  {
    version: 19,
    name: 'dormitel_booking_system',
    sql: `
      CREATE TABLE IF NOT EXISTS dormitel_rooms (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        slug TEXT NOT NULL UNIQUE,
        name TEXT NOT NULL,
        room_category TEXT NOT NULL CHECK (room_category IN ('single', 'twin', 'family', 'dormitory')),
        description TEXT NOT NULL DEFAULT '',
        max_guests INTEGER NOT NULL DEFAULT 2,
        total_units INTEGER NOT NULL DEFAULT 1,
        member_rate_php REAL NOT NULL DEFAULT 0,
        guest_rate_php REAL NOT NULL DEFAULT 0,
        amenities_json TEXT NOT NULL DEFAULT '[]',
        is_active INTEGER NOT NULL DEFAULT 1,
        sort_order INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS dormitel_bookings (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        booking_code TEXT NOT NULL UNIQUE,
        room_id INTEGER NOT NULL REFERENCES dormitel_rooms(id) ON DELETE RESTRICT,
        member_id INTEGER REFERENCES member_accounts(id) ON DELETE SET NULL,
        guest_type TEXT NOT NULL DEFAULT 'public_guest' CHECK (
          guest_type IN ('verified_member', 'member_portal', 'public_guest')
        ),
        guest_name TEXT NOT NULL,
        mobile_number TEXT NOT NULL,
        email TEXT NOT NULL DEFAULT '',
        school_or_organization TEXT NOT NULL DEFAULT '',
        check_in_date TEXT NOT NULL,
        check_out_date TEXT NOT NULL,
        nights INTEGER NOT NULL DEFAULT 1,
        rooms_requested INTEGER NOT NULL DEFAULT 1,
        guests_count INTEGER NOT NULL DEFAULT 1,
        rate_per_night_php REAL NOT NULL DEFAULT 0,
        estimated_total_php REAL NOT NULL DEFAULT 0,
        purpose_of_stay TEXT NOT NULL DEFAULT 'DepEd Seminar / Training',
        special_requests TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'pending' CHECK (
          status IN ('pending', 'confirmed', 'checked_in', 'checked_out', 'cancelled', 'declined')
        ),
        assigned_room_number TEXT NOT NULL DEFAULT '',
        staff_remarks TEXT NOT NULL DEFAULT '',
        internal_notes TEXT NOT NULL DEFAULT '',
        assigned_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE INDEX IF NOT EXISTS idx_dormitel_bookings_dates ON dormitel_bookings(room_id, status, check_in_date, check_out_date);
      CREATE INDEX IF NOT EXISTS idx_dormitel_bookings_member ON dormitel_bookings(member_id, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_dormitel_bookings_status ON dormitel_bookings(status, check_in_date ASC);

      CREATE TABLE IF NOT EXISTS dormitel_booking_history (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        booking_id INTEGER NOT NULL REFERENCES dormitel_bookings(id) ON DELETE CASCADE,
        visibility TEXT NOT NULL DEFAULT 'public' CHECK (visibility IN ('public', 'internal')),
        actor_type TEXT NOT NULL CHECK (actor_type IN ('guest', 'member', 'staff', 'system')),
        actor_name TEXT NOT NULL DEFAULT '',
        action TEXT NOT NULL,
        from_status TEXT NOT NULL DEFAULT '',
        to_status TEXT NOT NULL DEFAULT '',
        notes TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE INDEX IF NOT EXISTS idx_dormitel_history_booking ON dormitel_booking_history(booking_id, id ASC);

      INSERT OR IGNORE INTO dormitel_rooms
        (slug, name, room_category, description, max_guests, total_units, member_rate_php, guest_rate_php, amenities_json, is_active, sort_order)
      VALUES
        (
          'standard-single',
          'Standard Solo / Couple Room',
          'single',
          'Quiet air-conditioned private room suited for solo visiting educators or couples attending Lucena City engagements.',
          2,
          6,
          750,
          950,
          '["Air-Conditioned","Double Bed","Private Bath & Shower","Cable TV","Wi-Fi Access","24-Hour CCTV Security"]',
          1,
          1
        ),
        (
          'twin-sharing',
          'Twin-Sharing Educator Room',
          'twin',
          'Two comfortable single beds with a dedicated study desk—ideal for DepEd teachers attending trainings, workshops, or division meetings.',
          2,
          8,
          1100,
          1350,
          '["Air-Conditioned","Two Single Beds","Study Desk","Private Bath & Shower","Cable TV","Wi-Fi Access","24-Hour CCTV Security"]',
          1,
          2
        ),
        (
          'family-suite',
          'Family / Delegation Suite',
          'family',
          'Spacious multi-bed room with extra seating area for families or small school delegations staying in Lucena City.',
          4,
          4,
          1800,
          2200,
          '["Air-Conditioned","Two Double Beds","Seating Nook","Private Bath & Shower","Cable TV","Wi-Fi Access","24-Hour CCTV Security"]',
          1,
          3
        ),
        (
          'seminar-dorm',
          'Seminar / Group Dormitory Room',
          'dormitory',
          'Budget-friendly shared dormitory suite designed for DepEd district groups, sports delegations, and multi-day seminar teams.',
          6,
          3,
          2400,
          2800,
          '["Air-Conditioned","Six Bed Spaces","Individual Lockers","Private Bath & Shower","Wi-Fi Access","24-Hour CCTV Security"]',
          1,
          4
        );
    `,
  },
  {
    version: 20,
    name: 'dormitel_payment_tracking',
    sql: `
      ALTER TABLE dormitel_bookings
        ADD COLUMN payment_status TEXT NOT NULL DEFAULT 'unpaid'
        CHECK (payment_status IN ('unpaid', 'deposit_paid', 'paid', 'refunded'));
      ALTER TABLE dormitel_bookings
        ADD COLUMN official_receipt_number TEXT NOT NULL DEFAULT '';
    `,
  },
  {
    version: 21,
    name: 'portal_site_content_cms',
    sql: `
      CREATE TABLE IF NOT EXISTS portal_site_content (
        section_key TEXT PRIMARY KEY,
        content_json TEXT NOT NULL,
        updated_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
    `,
  },
  {
    version: 22,
    name: 'dormitel_manage_permission',
    sql: `
      INSERT OR IGNORE INTO permissions (code, module, action, description)
      VALUES (
        'dormitel.manage',
        'Member Services',
        'dormitel_manage',
        'Manage QPSTEMPC Dormitel room reservations, check-ins, payments, and room inventory'
      );

      INSERT OR IGNORE INTO role_permissions (role_id, permission_id)
      SELECT r.id, p.id
      FROM roles r
      JOIN permissions p ON p.code = 'dormitel.manage'
      WHERE r.code IN ('sys_admin', 'management', 'dept_head');
    `,
  },
  {
    version: 23,
    name: 'portal_cms_media_library',
    sql: `
      CREATE TABLE IF NOT EXISTS portal_cms_media (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        filename TEXT NOT NULL UNIQUE,
        original_filename TEXT NOT NULL,
        mime_type TEXT NOT NULL,
        file_size INTEGER NOT NULL,
        alt_text TEXT NOT NULL DEFAULT '',
        slot_hint TEXT NOT NULL DEFAULT 'general',
        uploaded_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE INDEX IF NOT EXISTS idx_portal_cms_media_created ON portal_cms_media(created_at DESC);
    `,
  },
  {
    version: 24,
    name: 'wave2_hardening_privacy_fts_idempotency',
    sql: `
      -- 1. RA 10173 explicit privacy consent audit columns on Dormitel & Public Membership intake (QA-D-003)
      ALTER TABLE dormitel_bookings ADD COLUMN privacy_accepted_at TEXT DEFAULT NULL;
      ALTER TABLE dormitel_bookings ADD COLUMN privacy_notice_version TEXT DEFAULT NULL;
      ALTER TABLE dormitel_bookings ADD COLUMN privacy_consent_ip TEXT DEFAULT NULL;
      ALTER TABLE dormitel_bookings ADD COLUMN privacy_consent_user_agent TEXT DEFAULT NULL;

      ALTER TABLE membership_applications ADD COLUMN privacy_accepted_at TEXT DEFAULT NULL;
      ALTER TABLE membership_applications ADD COLUMN privacy_notice_version TEXT DEFAULT NULL;
      ALTER TABLE membership_applications ADD COLUMN privacy_consent_ip TEXT DEFAULT NULL;
      ALTER TABLE membership_applications ADD COLUMN privacy_consent_user_agent TEXT DEFAULT NULL;

      -- 2. Protected/pinned backup records exempt from automated pruning (QA-D-011 / CTRL-03)
      ALTER TABLE backup_records ADD COLUMN is_protected INTEGER NOT NULL DEFAULT 0;

      -- 3. Integrity hash and malware scan status tracking on application attachments (QA-C-010)
      ALTER TABLE application_attachments ADD COLUMN sha256_hash TEXT NOT NULL DEFAULT '';
      ALTER TABLE application_attachments ADD COLUMN scan_status TEXT NOT NULL DEFAULT 'scanner_unavailable';

      -- 4. Persistent SQLite idempotency store surviving server restarts (QA-B-005)
      CREATE TABLE IF NOT EXISTS idempotency_keys (
        composite_key TEXT PRIMARY KEY,
        status_code INTEGER NOT NULL,
        body_json TEXT NOT NULL,
        expires_at INTEGER NOT NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      CREATE INDEX IF NOT EXISTS idx_idempotency_keys_expires ON idempotency_keys(expires_at);

      -- 5. Full-Text Search index for Tasks (QA-D-010)
      CREATE VIRTUAL TABLE IF NOT EXISTS tasks_fts USING fts5(
        title,
        description,
        task_code,
        content='tasks',
        content_rowid='id'
      );

      CREATE TRIGGER IF NOT EXISTS trg_tasks_fts_insert AFTER INSERT ON tasks BEGIN
        INSERT INTO tasks_fts(rowid, title, description, task_code)
        VALUES (new.id, new.title, new.description, new.task_code);
      END;

      CREATE TRIGGER IF NOT EXISTS trg_tasks_fts_delete AFTER DELETE ON tasks BEGIN
        INSERT INTO tasks_fts(tasks_fts, rowid, title, description, task_code)
        VALUES ('delete', old.id, old.title, old.description, old.task_code);
      END;

      CREATE TRIGGER IF NOT EXISTS trg_tasks_fts_update AFTER UPDATE ON tasks BEGIN
        INSERT INTO tasks_fts(tasks_fts, rowid, title, description, task_code)
        VALUES ('delete', old.id, old.title, old.description, old.task_code);
        INSERT INTO tasks_fts(rowid, title, description, task_code)
        VALUES (new.id, new.title, new.description, new.task_code);
      END;

      INSERT INTO tasks_fts(rowid, title, description, task_code)
      SELECT id, title, description, task_code FROM tasks;
    `,
  },
  {
    version: 25,
    name: 'member_benefits_notices_and_appointments',
    sql: `
      CREATE TABLE IF NOT EXISTS member_announcement_acknowledgments (
        announcement_id INTEGER NOT NULL REFERENCES portal_announcements(id) ON DELETE CASCADE,
        member_id INTEGER NOT NULL REFERENCES member_accounts(id) ON DELETE CASCADE,
        acknowledged_at TEXT NOT NULL DEFAULT (datetime('now')),
        PRIMARY KEY (announcement_id, member_id)
      );

      CREATE INDEX IF NOT EXISTS idx_member_announcement_ack_member
        ON member_announcement_acknowledgments(member_id, acknowledged_at DESC);

      CREATE TABLE IF NOT EXISTS member_appointments (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        appointment_code TEXT NOT NULL UNIQUE,
        member_id INTEGER NOT NULL REFERENCES member_accounts(id) ON DELETE CASCADE,
        department_id INTEGER NOT NULL REFERENCES departments(id) ON DELETE CASCADE,
        staff_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
        appointment_type TEXT NOT NULL DEFAULT 'consultation',
        subject TEXT NOT NULL,
        notes TEXT NOT NULL DEFAULT '',
        appointment_date TEXT NOT NULL,
        appointment_time TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'requested' CHECK (
          status IN ('requested', 'confirmed', 'completed', 'cancelled', 'declined')
        ),
        staff_notes TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE INDEX IF NOT EXISTS idx_member_appointments_member
        ON member_appointments(member_id, appointment_date DESC, appointment_time DESC);
      CREATE INDEX IF NOT EXISTS idx_member_appointments_staff
        ON member_appointments(staff_user_id, appointment_date ASC, status);
      CREATE INDEX IF NOT EXISTS idx_member_appointments_department
        ON member_appointments(department_id, appointment_date ASC, status);
    `,
  },
  {
    version: 26,
    name: 'staff_theme_preferences',
    sql: `
      ALTER TABLE user_preferences ADD COLUMN theme TEXT NOT NULL DEFAULT 'cooperative-green';
    `,
  },
];

const BASELINE_DEPARTMENTS = [
  { code: 'MKT', name: 'Marketing', description: 'Member outreach, campaigns, promotions, content planning, and inquiry coordination.', responsibilities: 'Campaign management, promotional activities, communication coordination, and member outreach reporting.' },
  { code: 'LON', name: 'Loans', description: 'Internal loan coordination, application documentation tracking, and follow-up workflows.', responsibilities: 'Coordinate loan-related internal requests and document tracking alongside core cooperative loan systems.' },
  { code: 'COL', name: 'Collection', description: 'Collection coordination, field assignments, remittance coordination, and reconciliation requests.', responsibilities: 'Coordinate collection assignments, remittance tracking, reconciliation requests, and unresolved concern follow-ups.' },
  { code: 'ACC', name: 'Accounting', description: 'Financial document coordination, reconciliation assignments, and accounting workflow monitoring.', responsibilities: 'Manage accounting requests, financial document coordination, reconciliation tracking, and report coordination.' },
  { code: 'MEM', name: 'Membership', description: 'Member registration coordination, member record updates, and concern resolution.', responsibilities: 'Coordinate membership registration requests, member information updates, and member concern workflows.' },
  { code: 'HRC', name: 'HR / Compliance', description: 'Employee information coordination, training records, regulatory compliance, and policy governance.', responsibilities: 'Coordinate HR requests, training records, compliance activities, and institutional policy documentation.' },
  { code: 'MIS', name: 'MIS', description: 'IT service requests, incident management, hardware/software inventory, and system availability.', responsibilities: 'Manage technical incidents, IT service desk, hardware/software inventory, technical knowledge base, and system health.' },
  { code: 'SAT', name: 'Satellite Office', description: 'Satellite branch operations, branch requests, interdepartmental coordination, and accomplishment reporting.', responsibilities: 'Oversee branch operational tasks, interdepartmental requests, and branch accomplishment reports.' },
  { code: 'CRK', name: 'Credit Risk', description: 'Risk registers, credit risk research coordination, assessment assignments, and risk reporting.', responsibilities: 'Maintain institutional risk registers, assessment assignments, and credit risk documentation without bypassing formal credit committees.' },
  { code: 'RNI', name: 'Research and Innovation', description: 'Cooperative research registry, surveys, dataset analysis, innovation proposals, and knowledge dissemination.', responsibilities: 'Lead institutional research projects, survey design, statistical data summaries, and innovation proposals.' },
  { code: 'MNT', name: 'Maintenance', description: 'Facility maintenance requests, work orders, inspections, equipment records, and preventive schedules.', responsibilities: 'Execute maintenance work orders, facility inspections, preventive maintenance schedules, and equipment upkeep.' },
  { code: 'SUP', name: 'Supplies', description: 'Office and operational supplies inventory, issuance records, replenishment, and procurement coordination.', responsibilities: 'Monitor stock levels, process supply requests and issuances, and coordinate replenishment.' },
];

const BASELINE_PERMISSIONS: Array<{ code: string; module: string; action: string; description: string }> = [
  { code: 'dashboard.view', module: 'Dashboard', action: 'view', description: 'View personal and role-appropriate dashboard' },
  { code: 'dashboard.executive', module: 'Dashboard', action: 'executive', description: 'View consolidated cross-department management overview' },
  { code: 'org.view', module: 'Organization', action: 'view', description: 'View employee directory, departments, and org chart' },
  { code: 'org.manage', module: 'Organization', action: 'manage', description: 'Create/edit departments, positions, and employee assignments' },
  { code: 'tasks.read', module: 'Tasks', action: 'read', description: 'View assigned and departmental tasks' },
  { code: 'tasks.write', module: 'Tasks', action: 'write', description: 'Create, update, and comment on tasks' },
  { code: 'tasks.verify', module: 'Tasks', action: 'verify', description: 'Verify task completion and escalate overdue tasks' },
  { code: 'departments.workspace', module: 'Departments', action: 'workspace', description: 'Access departmental workspaces and operational records' },
  { code: 'departments.manage_records', module: 'Departments', action: 'manage_records', description: 'Manage specialized departmental inventory, assets, and records' },
  { code: 'requests.read', module: 'Requests', action: 'read', description: 'View interdepartmental requests' },
  { code: 'requests.write', module: 'Requests', action: 'write', description: 'Submit and comment on interdepartmental requests' },
  { code: 'requests.manage', module: 'Requests', action: 'manage', description: 'Accept, reject, reassign, escalate, and close incoming requests' },
  { code: 'research.read', module: 'Research', action: 'read', description: 'View research projects, surveys, and reports' },
  { code: 'research.write', module: 'Research', action: 'write', description: 'Register research, build surveys, import datasets, and author findings' },
  { code: 'research.approve', module: 'Research', action: 'approve', description: 'Approve research proposals and formal reports' },
  { code: 'projects.read', module: 'Projects', action: 'read', description: 'View projects, milestones, and risk registers' },
  { code: 'projects.write', module: 'Projects', action: 'write', description: 'Create and manage projects, milestones, and issues' },
  { code: 'documents.read', module: 'Documents', action: 'read', description: 'Preview and download authorized documents' },
  { code: 'documents.write', module: 'Documents', action: 'write', description: 'Upload documents, versions, and manage folders' },
  { code: 'documents.approve', module: 'Documents', action: 'approve', description: 'Approve and archive controlled documents' },
  { code: 'meetings.read', module: 'Meetings', action: 'read', description: 'View meetings, agendas, and minutes' },
  { code: 'meetings.write', module: 'Meetings', action: 'write', description: 'Schedule meetings, record minutes, and assign action items' },
  { code: 'approvals.read', module: 'Approvals', action: 'read', description: 'View approval requests and decision history' },
  { code: 'approvals.submit', module: 'Approvals', action: 'submit', description: 'Submit items for multi-level approval' },
  { code: 'approvals.act', module: 'Approvals', action: 'act', description: 'Review, recommend, approve, reject, or return assigned approval steps' },
  { code: 'approvals.configure', module: 'Approvals', action: 'configure', description: 'Configure approval routes and step rules' },
  { code: 'reports.read', module: 'Reports', action: 'read', description: 'View operational KPIs and department reports' },
  { code: 'reports.export', module: 'Reports', action: 'export', description: 'Export reports to CSV/Excel and print formats' },
  { code: 'knowledge.read', module: 'Knowledge', action: 'read', description: 'Read institutional knowledge base articles' },
  { code: 'knowledge.write', module: 'Knowledge', action: 'write', description: 'Author knowledge base policies, procedures, and manuals' },
  { code: 'knowledge.approve', module: 'Knowledge', action: 'approve', description: 'Publish and approve institutional knowledge articles' },
  { code: 'collab.use', module: 'Collaboration', action: 'use', description: 'Use internal channels and direct messaging' },
  { code: 'inquiries.read', module: 'Inquiries', action: 'read', description: 'View member inquiries' },
  { code: 'inquiries.write', module: 'Inquiries', action: 'write', description: 'Register, assign, import, and resolve member inquiries' },
  { code: 'portal.inbox.read', module: 'Member Portal', action: 'inbox_read', description: 'View Member Communications Center inbox and conversations' },
  { code: 'portal.inbox.reply', module: 'Member Portal', action: 'inbox_reply', description: 'Reply to members, upload attachments, and add internal notes' },
  { code: 'portal.inbox.manage', module: 'Member Portal', action: 'inbox_manage', description: 'Assign, reassign, refer, escalate, resolve, close, and reopen conversations' },
  { code: 'portal.members.verify', module: 'Member Portal', action: 'members_verify', description: 'Verify pending cooperative member accounts and manage account restrictions' },
  { code: 'portal.admin', module: 'Member Portal', action: 'admin', description: 'Configure inquiry categories, routing rules, attachment policies, and SLA settings' },
  { code: 'portal.content.manage', module: 'Member Portal', action: 'content_manage', description: 'Manage Help Center FAQs, guides, and cooperative announcements' },
  { code: 'broadcasts.read', module: 'Member Broadcasts', action: 'read', description: 'View broadcast contacts, audiences, campaigns, opt-outs, and delivery reports' },
  { code: 'broadcasts.write', module: 'Member Broadcasts', action: 'write', description: 'Import member lists, build audiences, draft/test campaigns, manage opt-outs, and send pre-approved status notices' },
  { code: 'broadcasts.approve', module: 'Member Broadcasts', action: 'approve', description: 'Approve, reject, schedule, and dispatch targeted member broadcast campaigns' },
  { code: 'loan_calculator.use', module: 'Member Services', action: 'loan_calculator_use', description: 'Use the Member Services Loan Calculator, save assessment history, export PDF/CSV, and send summaries to Member Comms' },
  { code: 'loan_calculator.admin', module: 'Member Services', action: 'loan_calculator_admin', description: 'Configure QPSTEMPC loan products, interest schedules, general rules, and product lifecycles within DepEd APDS ceilings' },
  { code: 'dormitel.manage', module: 'Member Services', action: 'dormitel_manage', description: 'Manage QPSTEMPC Dormitel room reservations, check-ins, payments, and room inventory' },
  { code: 'admin.users', module: 'Administration', action: 'users', description: 'Create, activate, suspend, deactivate, and reset users' },
  { code: 'admin.roles', module: 'Administration', action: 'roles', description: 'Manage roles and granular permissions' },
  { code: 'admin.audit', module: 'Administration', action: 'audit', description: 'Inspect immutable audit logs and security events' },
  { code: 'admin.backups', module: 'Administration', action: 'backups', description: 'Create and verify database backups' },
  { code: 'admin.integrations', module: 'Administration', action: 'integrations', description: 'Configure external integration boundaries' },
  { code: 'admin.system', module: 'Administration', action: 'system', description: 'View system health and manage system settings' },
];

const BASELINE_ROLES: Array<{ code: string; name: string; description: string; permissions: string[] }> = [
  {
    code: 'sys_admin',
    name: 'System Administrator',
    description: 'Full platform governance, RBAC configuration, user lifecycle, audit inspection, backups, and system health.',
    permissions: BASELINE_PERMISSIONS.map((p) => p.code),
  },
  {
    code: 'management',
    name: 'Management',
    description: 'Executive cooperative oversight across departments, consolidated reporting, projects, approvals, and strategic research.',
    permissions: [
      'dashboard.view', 'dashboard.executive', 'org.view', 'tasks.read', 'tasks.write', 'tasks.verify',
      'departments.workspace', 'requests.read', 'requests.write', 'requests.manage',
      'research.read', 'research.approve', 'projects.read', 'projects.write',
      'documents.read', 'documents.write', 'documents.approve', 'meetings.read', 'meetings.write',
      'approvals.read', 'approvals.submit', 'approvals.act', 'reports.read', 'reports.export',
      'knowledge.read', 'knowledge.write', 'knowledge.approve', 'collab.use', 'inquiries.read',
      'portal.inbox.read', 'portal.inbox.reply', 'portal.inbox.manage', 'portal.members.verify', 'portal.content.manage',
      'broadcasts.read', 'broadcasts.write', 'broadcasts.approve',
      'loan_calculator.use', 'loan_calculator.admin', 'dormitel.manage',
    ],
  },
  {
    code: 'dept_head',
    name: 'Department Head',
    description: 'Leads departmental operations, assigns tasks, coordinates interdepartmental requests, and generates department reports.',
    permissions: [
      'dashboard.view', 'org.view', 'tasks.read', 'tasks.write', 'tasks.verify',
      'departments.workspace', 'departments.manage_records', 'requests.read', 'requests.write', 'requests.manage',
      'research.read', 'research.write', 'projects.read', 'projects.write',
      'documents.read', 'documents.write', 'documents.approve', 'meetings.read', 'meetings.write',
      'approvals.read', 'approvals.submit', 'approvals.act', 'reports.read', 'reports.export',
      'knowledge.read', 'knowledge.write', 'collab.use', 'inquiries.read', 'inquiries.write',
      'portal.inbox.read', 'portal.inbox.reply', 'portal.inbox.manage', 'portal.members.verify', 'portal.content.manage',
      'broadcasts.read', 'broadcasts.write', 'broadcasts.approve',
      'loan_calculator.use', 'loan_calculator.admin', 'dormitel.manage',
    ],
  },
  {
    code: 'research_staff',
    name: 'Research & Innovation Personnel',
    description: 'Registers research projects, builds surveys, imports and analyzes datasets, and prepares research reports.',
    permissions: [
      'dashboard.view', 'org.view', 'tasks.read', 'tasks.write',
      'departments.workspace', 'requests.read', 'requests.write',
      'research.read', 'research.write', 'projects.read', 'projects.write',
      'documents.read', 'documents.write', 'meetings.read', 'meetings.write',
      'approvals.read', 'approvals.submit', 'reports.read', 'reports.export',
      'knowledge.read', 'knowledge.write', 'collab.use', 'inquiries.read',
      'portal.inbox.read', 'portal.inbox.reply',
      'broadcasts.read', 'loan_calculator.use',
    ],
  },
  {
    code: 'employee',
    name: 'Cooperative Employee',
    description: 'Standard departmental employee performing tasks, requests, document collaboration, and inquiries.',
    permissions: [
      'dashboard.view', 'org.view', 'tasks.read', 'tasks.write',
      'departments.workspace', 'requests.read', 'requests.write',
      'research.read', 'projects.read', 'documents.read', 'documents.write',
      'meetings.read', 'approvals.read', 'approvals.submit',
      'reports.read', 'knowledge.read', 'collab.use', 'inquiries.read', 'inquiries.write',
      'portal.inbox.read', 'portal.inbox.reply', 'portal.inbox.manage',
      'broadcasts.read', 'broadcasts.write', 'loan_calculator.use',
    ],
  },
  {
    code: 'auditor',
    name: 'Auditor (Read-Only)',
    description: 'Independent read-only audit oversight across reports, broadcast campaign logs, and security audit trails.',
    permissions: [
      'dashboard.view', 'org.view', 'reports.read', 'reports.export',
      'knowledge.read', 'broadcasts.read', 'admin.audit',
    ],
  },
];

export function runMigrationsAndSeed(db: AppDb): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      applied_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  const appliedRows = db.prepare('SELECT version FROM schema_migrations').all() as Array<{ version: number }>;
  const applied = new Set(appliedRows.map((r) => r.version));

  for (const m of MIGRATIONS) {
    if (!applied.has(m.version)) {
      withTransaction(db, () => {
        db.exec(m.sql);
        db.prepare('INSERT INTO schema_migrations (version, name) VALUES (?, ?)').run(m.version, m.name);
      });
    }
  }

  seedBaselineData(db);
}

export interface MigrationPreflightResult {
  currentVersion: number;
  targetVersion: number;
  pendingVersions: number[];
  missingVersions: number[];
}

export function getMigrationPreflight(db: AppDb): MigrationPreflightResult {
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      applied_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  const appliedRows = db.prepare('SELECT version FROM schema_migrations').all() as Array<{ version: number }>;
  const applied = new Set(appliedRows.map((row) => row.version));
  const knownVersions = new Set(MIGRATIONS.map((migration) => migration.version));
  const pendingVersions = MIGRATIONS
    .map((migration) => migration.version)
    .filter((version) => !applied.has(version));
  const missingVersions = Array.from(applied)
    .filter((version) => !knownVersions.has(version))
    .sort((a, b) => a - b);
  const currentVersion = appliedRows.length > 0
    ? Math.max(...appliedRows.map((row) => row.version))
    : 0;

  return {
    currentVersion,
    targetVersion: MIGRATIONS[MIGRATIONS.length - 1]?.version ?? 0,
    pendingVersions,
    missingVersions,
  };
}

function seedBaselineData(db: AppDb): void {
  withTransaction(db, () => {
    // 1. Seed 12 baseline departments
    const insertDept = db.prepare(`
      INSERT OR IGNORE INTO departments (code, name, description, responsibilities)
      VALUES (?, ?, ?, ?)
    `);
    for (const d of BASELINE_DEPARTMENTS) {
      insertDept.run(d.code, d.name, d.description, d.responsibilities);
    }

    // 2. Seed baseline positions per department
    const depts = db.prepare('SELECT id, code, name FROM departments').all() as Array<{ id: number; code: string; name: string }>;
    const insertPos = db.prepare(`
      INSERT OR IGNORE INTO positions (code, title, department_id, level, description)
      VALUES (?, ?, ?, ?, ?)
    `);
    for (const d of depts) {
      insertPos.run(`${d.code}-HEAD`, `${d.name} Head`, d.id, 3, `Department head role for ${d.name}`);
      insertPos.run(`${d.code}-SPEC`, `${d.name} Specialist`, d.id, 2, `Senior specialist role in ${d.name}`);
      insertPos.run(`${d.code}-ASSOC`, `${d.name} Associate`, d.id, 1, `Operational staff role in ${d.name}`);
    }

    // 3. Seed permissions
    const insertPerm = db.prepare(`
      INSERT OR IGNORE INTO permissions (code, module, action, description)
      VALUES (?, ?, ?, ?)
    `);
    for (const p of BASELINE_PERMISSIONS) {
      insertPerm.run(p.code, p.module, p.action, p.description);
    }

    // 4. Seed roles & map permissions
    const insertRole = db.prepare(`
      INSERT OR IGNORE INTO roles (code, name, description, is_system)
      VALUES (?, ?, ?, 1)
    `);
    const getRole = db.prepare('SELECT id FROM roles WHERE code = ?');
    const getPerm = db.prepare('SELECT id FROM permissions WHERE code = ?');
    const linkPerm = db.prepare('INSERT OR IGNORE INTO role_permissions (role_id, permission_id) VALUES (?, ?)');

    for (const r of BASELINE_ROLES) {
      insertRole.run(r.code, r.name, r.description);
      const roleRow = getRole.get(r.code) as { id: number };
      for (const permCode of r.permissions) {
        const permRow = getPerm.get(permCode) as { id: number } | undefined;
        if (permRow) {
          linkPerm.run(roleRow.id, permRow.id);
        }
      }
    }

    // 5. Seed department channels so all 12 departments have ready internal channels
    const existingChannels = (db.prepare('SELECT COUNT(*) as c FROM channels').get() as { c: number }).c;
    if (existingChannels === 0) {
      const insertChannel = db.prepare(`
        INSERT INTO channels (name, channel_type, department_id)
        VALUES (?, 'department', ?)
      `);
      for (const d of depts) {
        insertChannel.run(`${d.name} Workspace`, d.id);
      }
      db.prepare(`INSERT INTO channels (name, channel_type) VALUES ('All-Hands Cooperative Announcements', 'group')`).run();
    }

    // 6. Seed external integration boundaries (strictly marked unavailable/unconfigured)
    db.prepare(`DELETE FROM integrations WHERE code = 'qpstempc_connect'`).run();
    const insertInteg = db.prepare(`
      INSERT OR IGNORE INTO integrations (code, name, category, description, status, last_error)
      VALUES (?, ?, ?, ?, 'unconfigured', ?)
    `);
    insertInteg.run(
      'mssql_core',
      'SQL Server (MSSQL) Enterprise Bridge',
      'Database',
      'Optional bidirectional/migration connector for cooperative SQL Server databases without unsafe cutover.',
      'MSSQL_SERVER credentials are not configured.'
    );
    insertInteg.run(
      'core_cooperative_financials',
      'Core Cooperative Loan & Accounting System',
      'Financial Boundary',
      'Read-only reference boundary to existing cooperative teller, loan-processing, and accounting systems. LINK does not duplicate financial ledger authority.',
      'Core financial API endpoint not connected; coordinate via internal requests.'
    );
    insertInteg.run(
      'facebook_messenger',
      'Facebook / Messenger Inquiry Sync',
      'Member Channels',
      'External social channel sync for member inquiries. Use manual registration or CSV/Excel import when unavailable.',
      'MESSENGER_PAGE_ACCESS_TOKEN is not configured.'
    );
    insertInteg.run(
      'smtp_mail',
      'Organizational SMTP Email Relay',
      'Notifications',
      'Outbound email notifications and self-service password recovery delivery.',
      'SMTP_HOST is not configured; use admin-issued recovery tokens when unavailable.'
    );

    // 7. Seed default approval routes
    const routeCount = (db.prepare('SELECT COUNT(*) as c FROM approval_routes').get() as { c: number }).c;
    if (routeCount === 0) {
      const deptHeadRole = (getRole.get('dept_head') as { id: number }).id;
      const mgmtRole = (getRole.get('management') as { id: number }).id;

      const r1 = db.prepare(`INSERT INTO approval_routes (name, entity_type) VALUES ('Standard Departmental & Management Approval', 'general')`).run();
      db.prepare(`INSERT INTO approval_route_steps (route_id, step_order, step_name, approver_role_id, require_separation_of_duties, sla_hours) VALUES (?, 1, 'Department Head Review', ?, 1, 24)`).run(r1.lastInsertRowid, deptHeadRole);
      db.prepare(`INSERT INTO approval_route_steps (route_id, step_order, step_name, approver_role_id, require_separation_of_duties, sla_hours) VALUES (?, 2, 'Management Authorization', ?, 1, 48)`).run(r1.lastInsertRowid, mgmtRole);

      const r2 = db.prepare(`INSERT INTO approval_routes (name, entity_type) VALUES ('Controlled Document Publication Route', 'document')`).run();
      db.prepare(`INSERT INTO approval_route_steps (route_id, step_order, step_name, approver_role_id, require_separation_of_duties, sla_hours) VALUES (?, 1, 'Department Review', ?, 1, 24)`).run(r2.lastInsertRowid, deptHeadRole);
      db.prepare(`INSERT INTO approval_route_steps (route_id, step_order, step_name, approver_role_id, require_separation_of_duties, sla_hours) VALUES (?, 2, 'Management Sign-off', ?, 1, 48)`).run(r2.lastInsertRowid, mgmtRole);

      const r3 = db.prepare(`INSERT INTO approval_routes (name, entity_type) VALUES ('Research Proposal & Report Endorsement', 'research')`).run();
      db.prepare(`INSERT INTO approval_route_steps (route_id, step_order, step_name, approver_role_id, require_separation_of_duties, sla_hours) VALUES (?, 1, 'Research Unit Review', ?, 1, 48)`).run(r3.lastInsertRowid, deptHeadRole);
      db.prepare(`INSERT INTO approval_route_steps (route_id, step_order, step_name, approver_role_id, require_separation_of_duties, sla_hours) VALUES (?, 2, 'Management Endorsement', ?, 1, 72)`).run(r3.lastInsertRowid, mgmtRole);
    }

    // 8. Seed baseline institutional knowledge articles (non-fabricated governance guides)
    const kbCount = (db.prepare('SELECT COUNT(*) as c FROM knowledge_articles').get() as { c: number }).c;
    if (kbCount === 0) {
      db.prepare(`
        INSERT INTO knowledge_articles (article_code, title, category, status, version, access_level, content_markdown, tags_json)
        VALUES (?, ?, ?, 'published', 1, 'all', ?, ?)
      `).run(
        'KB-GOV-001',
        'QPSTEMPC LINK Operational Scope & System Boundaries',
        'policy',
        `# QPSTEMPC LINK Operational Scope\n\nQPSTEMPC LINK serves as the centralized operational workspace for all twelve departments of QPSTEMPC.\n\n## Core Boundaries\n- **Centralized Workflows**: LINK manages structured tasks, requests, documents, projects, approvals, and research workflows.\n- **Financial & Core System Integrity**: LINK coordinates internal requests and tracking for Loans, Collection, Accounting, and Credit Risk without duplicating teller, ledger, or credit approval authority.\n- **Separation of Duties**: Requesters cannot approve their own submissions even when holding supervisory titles.`,
        JSON.stringify(['governance', 'boundaries', 'onboarding'])
      );
      db.prepare(`
        INSERT INTO knowledge_articles (article_code, title, category, status, version, access_level, content_markdown, tags_json)
        VALUES (?, ?, ?, 'published', 1, 'all', ?, ?)
      `).run(
        'KB-DPA-001',
        'Data Privacy Act of 2012 (RA 10173) Handling Guidelines',
        'procedure',
        `# Data Privacy & Member Record Handling\n\nAll personnel accessing Member Inquiries, HR/Compliance records, or Research datasets must uphold RA 10173 principles:\n\n1. **Purpose Limitation**: Collect and process member identification references solely for documented cooperative coordination.\n2. **Data Minimization**: Avoid uploading sensitive financial or personal scans outside restricted document folders.\n3. **Access Control**: Use department-restricted or explicitly granted access levels for confidential files.\n4. **Auditability**: All downloads, exports, and status changes are recorded in the immutable audit trail.`,
        JSON.stringify(['privacy', 'ra-10173', 'compliance'])
      );
    }

    // 9. Seed baseline system configuration
    const insertCfg = db.prepare('INSERT OR IGNORE INTO system_config (key, value) VALUES (?, ?)');
    insertCfg.run('organization_name', 'QPSTEMPC');
    insertCfg.run('platform_name', 'QPSTEMPC LINK');
    insertCfg.run('session_timeout_hours', '12');
    insertCfg.run('max_failed_login_attempts', '5');
    insertCfg.run('lockout_minutes', '15');
    insertCfg.run('max_upload_mb', '25');
    insertCfg.run('retention_default_policy', '5 Years Standard');

    // 10. Seed Member Portal external integration boundaries (honest unconfigured disclosure)
    insertInteg.run(
      'sms_gateway',
      'Cooperative SMS OTP & Alert Gateway',
      'Member Portal Notifications',
      'Sends SMS OTP contact verification and member reply alerts when configured with an authorized Philippine telecom/SMS provider.',
      'SMS_GATEWAY_API_KEY is not configured; OTP codes operate in supervised sandbox verification mode.'
    );
    insertInteg.run(
      'core_membership_registry',
      'Core Cooperative Membership Registry Bridge',
      'Member Verification',
      'Optional automated lookup against the official cooperative member masterlist. Manual Membership department review remains authoritative until connected.',
      'MEMBERSHIP_REGISTRY_API_URL is not configured; manual Membership staff review is active.'
    );
    insertInteg.run(
      'av_scanner',
      'Attachment Antivirus / Malware Scanner',
      'Document Security',
      'Automated ClamAV/ICAP file inspection for Member Portal document exchanges.',
      'Malware scanning daemon not configured; strict extension, MIME, magic-byte, and quota validation enforced.'
    );

    // 11. Seed initial 6 Member Portal inquiry categories routed to existing departments
    const deptByCode = new Map<string, number>();
    for (const d of depts) {
      deptByCode.set(d.code, d.id);
    }
    const memDeptId = deptByCode.get('MEM') ?? depts[0]?.id;
    const lonDeptId = deptByCode.get('LON') ?? memDeptId;
    const colDeptId = deptByCode.get('COL') ?? memDeptId;
    const accDeptId = deptByCode.get('ACC') ?? memDeptId;
    const misDeptId = deptByCode.get('MIS') ?? memDeptId;
    const mntDeptId = deptByCode.get('MNT') ?? memDeptId;

    if (memDeptId) {
      const insertCat = db.prepare(`
        INSERT OR IGNORE INTO portal_inquiry_categories
        (slug, name, description, default_department_id, priority_default, sla_first_response_hours, sla_resolution_hours, allow_member_reopen, reopen_window_days, requires_verified_member, sort_order, is_active)
        VALUES (?, ?, ?, ?, ?, ?, ?, 1, 7, ?, ?, 1)
      `);
      insertCat.run('loans', 'Loans', 'Loan assessments, applications, amortization inquiries, restructuring requests, and release updates.', lonDeptId, 'medium', 8, 48, 1, 1);
      insertCat.run('collection', 'Collection', 'Excess payment refund (Sukli), share capital, savings, withdrawal, payments, loan balance, ATM card, and special benefits inquiries.', colDeptId, 'medium', 8, 48, 1, 2);
      insertCat.run('membership', 'Membership', 'Membership verification, beneficiary updates, ID issuance, and cooperative orientation.', memDeptId, 'medium', 6, 36, 0, 3);
      insertCat.run('dormitel', 'Dormitel', 'QPSTEMPC Dormitel room reservations, occupancy concerns, billing, and facility support.', mntDeptId, 'medium', 8, 48, 0, 4);
      insertCat.run('webtech', 'WebTech', 'Member Portal login assistance, digital access issues, and cooperative technical support.', misDeptId, 'high', 4, 24, 0, 5);
      insertCat.run('general-inquiries', 'General Inquiries', 'General cooperative announcements, branch hours, and multi-department concerns.', memDeptId, 'low', 12, 72, 0, 6);
    }

    // 12. Seed Portal configurable policies
    const insertPortalCfg = db.prepare('INSERT OR IGNORE INTO portal_settings (key, value) VALUES (?, ?)');
    insertPortalCfg.run('max_attachment_mb', '10');
    insertPortalCfg.run('member_storage_quota_mb', '50');
    insertPortalCfg.run('unverified_storage_quota_mb', '10');
    insertPortalCfg.run('allowed_extensions', 'jpg,jpeg,png,pdf');
    insertPortalCfg.run('allow_member_reopen_days', '7');
    insertPortalCfg.run('retention_days', '1825');
    insertPortalCfg.run('max_open_conversations_per_dept', '1');
    insertPortalCfg.run('max_open_conversations_total', '3');
    insertPortalCfg.run('unverified_max_open_conversations', '1');
    insertPortalCfg.run('auto_acknowledge_message', 'Thank you for contacting QPSTEMPC. Your inquiry has been routed to the designated cooperative team. Do not share passwords, ATM PINs, CVVs, or OTPs here.');
    insertPortalCfg.run('business_hours_enabled', '1');
    insertPortalCfg.run('business_hours_timezone', 'Asia/Manila');
    insertPortalCfg.run('business_hours_start', '08:00');
    insertPortalCfg.run('business_hours_end', '17:00');
    insertPortalCfg.run('business_days', '1,2,3,4,5');
    insertPortalCfg.run('away_message_template', 'Thank you for messaging QPSTEMPC! Our office hours are Mon–Fri, 8:00 AM – 5:00 PM (PHT). We have received your message and a cooperative staff member will reply as soon as we reopen.');

    // 12b. Seed baseline Saved Replies (Quick Macros) for Staff Inbox
    const insertSavedReply = db.prepare(`
      INSERT OR IGNORE INTO saved_replies (shortcut, title, body, department_id)
      VALUES (?, ?, ?, ?)
    `);
    insertSavedReply.run(
      'greeting',
      'Warm Cooperative Greeting',
      'Good day, {{member_name}}! Thank you for reaching out to QPSTEMPC {{department}}. How may we assist you today?',
      null
    );
    insertSavedReply.run(
      'loan-reqs',
      'Loan Application Requirements',
      'Hello {{member_name}}, to assist with your loan inquiry under {{conversation_code}}, please attach a clear photo or PDF of: (1) Latest Payslip, (2) Valid School/Government ID, and (3) Accomplished Loan Application Form.',
      lonDeptId ?? null
    );
    insertSavedReply.run(
      'soa-guide',
      'Statement of Account Request',
      'Hi {{member_name}}, we received your Statement of Account / balance inquiry ({{conversation_code}}). Our team is reviewing your cooperative record and will post the verified summary in this thread shortly.',
      accDeptId ?? null
    );
    insertSavedReply.run(
      'doc-received',
      'Document Received Confirmation',
      'Thank you, {{member_name}}! We have received your uploaded document for {{conversation_code}} and forwarded it for review. We will update you right here once processed.',
      null
    );
    insertSavedReply.run(
      'verify-status',
      'Membership Verification Update',
      'Hello {{member_name}}, our Membership Department is reviewing your cooperative membership reference. Once verified, full member services will automatically activate on your portal account.',
      memDeptId ?? null
    );
    insertSavedReply.run(
      'closing',
      'Polite Resolution Follow-Up',
      'Hello {{member_name}}, we are glad we could help with {{conversation_code}}! Please let us know if you need anything else before we mark this conversation resolved.',
      null
    );

    // 12c. Seed baseline color-coded Conversation Labels
    const insertLabel = db.prepare(`
      INSERT OR IGNORE INTO conversation_labels (slug, name, color, description)
      VALUES (?, ?, ?, ?)
    `);
    insertLabel.run('urgent-follow-up', 'Urgent Follow-Up', '#DC2626', 'Requires immediate staff attention or same-day callback.');
    insertLabel.run('loan-processing', 'Loan Processing', '#2E7D32', 'Active loan application, computation, or release coordination.');
    insertLabel.run('needs-document', 'Needs Document', '#D97706', 'Waiting for supporting member ID, form, or receipt.');
    insertLabel.run('vip-senior', 'Senior / Priority', '#7C3AED', 'Priority cooperative member or retiree assistance.');
    insertLabel.run('payment-reconcile', 'Payment / Remittance', '#0284C7', 'Remittance posting, deduction, or savings verification.');
    insertLabel.run('callback-requested', 'Callback Requested', '#0F766E', 'Member requested a direct phone follow-up.');

    // 13. Seed baseline Member Portal Help Center FAQs & guides
    const helpCount = (db.prepare('SELECT COUNT(*) as c FROM portal_help_articles').get() as { c: number }).c;
    if (helpCount === 0) {
      const insertHelp = db.prepare(`
        INSERT INTO portal_help_articles (slug, title, category, article_type, summary, content_markdown, is_public, approval_status, sort_order)
        VALUES (?, ?, ?, ?, ?, ?, 1, 'published', ?)
      `);
      insertHelp.run(
        'membership-verification-steps',
        'How Member Verification Works',
        'Membership',
        'guide',
        'Step-by-step guide from account registration to verified QPSTEMPC member status.',
        '1. Register with your active mobile number (and optional email address).\n2. Complete the 6-digit Contact Verification OTP check.\n3. Submit your Membership Reference Number, date of birth, and branch.\n4. Our Membership Department reviews your submission carefully—you can already submit general inquiries while waiting.',
        1
      );
      insertHelp.run(
        'loans-inquiry-requirements',
        'Submitting Loan Inquiries & Supporting Documents',
        'Loans',
        'faq',
        'Accepted document formats and response timelines for Loans Department conversations.',
        'Select the **Loans** category when starting a new conversation. You may attach clear PDF, JPG, or PNG copies of supporting forms up to 10 MB per file. Never send ATM PINs, CVVs, or banking passwords.',
        2
      );
      insertHelp.run(
        'savings-and-share-capital',
        'Collection, Sukli, Savings, Share Capital & Withdrawals',
        'Collection',
        'faq',
        'How to inquire about excess payment refunds (sukli), withdrawals, share capital, savings, payments, loan balances, ATM cards, and special benefits.',
        'Choose **Collection** to connect directly with authorized Collection personnel for excess payment refunds (sukli), share capital, savings, withdrawals, payments, loan balances, ATM card concerns, and special benefits. Verified members may upload supporting payslips or payment receipts securely.',
        3
      );
      insertHelp.run(
        'dormitel-reservations',
        'QPSTEMPC Dormitel Inquiries & Scheduling',
        'Dormitel',
        'guide',
        'Inquire about room availability, stay policies, or maintenance concerns.',
        'Start a **Dormitel** conversation to coordinate directly with designated Dormitel operations personnel and receive status updates in one thread.',
        4
      );
      insertHelp.run(
        'webtech-account-security',
        'Protecting Your Portal Account & MFA',
        'WebTech',
        'faq',
        'How to enable Two-Factor Authentication and recognize official cooperative messages.',
        'Visit **Account Security** inside your Member Portal to enable TOTP Multi-Factor Authentication, inspect active sessions, and review recent login activity. QPSTEMPC staff will never ask for your password or OTP.',
        5
      );
    }

    // 14. Seed baseline cooperative announcement
    const annCount = (db.prepare('SELECT COUNT(*) as c FROM portal_announcements').get() as { c: number }).c;
    if (annCount === 0) {
      db.prepare(`
        INSERT INTO portal_announcements (title, summary, body, audience, priority, is_pinned, approval_status)
        VALUES (?, ?, ?, 'all', 'important', 1, 'published')
      `).run(
        'Welcome to QPSTEMPC LINK Member Portal',
        'Direct two-way digital communication with Loans, Collection, Membership, Dormitel, and WebTech teams.',
        'Cooperative members can now register, verify their contact details, submit membership verification, start tracked conversations, and exchange permitted documents directly with authorized QPSTEMPC departments.',
      );
    }

    // 15. Seed Member Broadcasts baseline settings, templates & saved audiences
    insertCfg.run('sms_unit_cost_php', '0.56');

    const insTemplate = db.prepare(`
      INSERT OR IGNORE INTO broadcast_templates
      (code, name, category, template_type, subject, sms_body, email_body, portal_body, is_approved)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)
    `);
    insTemplate.run(
      'TPL-GA-NOTICE',
      'General Assembly Notice',
      'general_assembly',
      'campaign',
      'QPSTEMPC Annual General Assembly Advisory',
      'QPSTEMPC Advisory: Pre-registration for our Annual General Assembly is now open. Check your Member Portal or nearest branch for schedule & venue details.',
      'Dear QPSTEMPC Member,\n\nPre-registration for the QPSTEMPC Annual General Assembly is now open. Please sign in to the QPSTEMPC LINK Member Portal or coordinate with your designated branch for full attendance details.\n\nWarm regards,\nQPSTEMPC Management',
      'Pre-registration for the QPSTEMPC Annual General Assembly is now open. Review the schedule, venue, and registration reminders right here in your Member Portal.'
    );
    insTemplate.run(
      'TPL-LOAN-PROMO',
      'Seasonal Loan Program Advisory',
      'loan_advisories',
      'campaign',
      'QPSTEMPC Cooperative Loan Program Update',
      'QPSTEMPC: Seasonal cooperative loan program applications are now open for qualified members. Visit your Member Portal Loans tab for requirements.',
      'Dear QPSTEMPC Member,\n\nOur seasonal cooperative loan program is now open for qualified members in good standing. Please log in to your QPSTEMPC LINK Member Portal to review documentary requirements or message our Loans team.\n\nNote: Never share ATM PINs, passwords, or OTPs.',
      'Our seasonal cooperative loan program is now open for qualified members in good standing. Open a Loans conversation in your portal to submit documentary requirements.'
    );
    insTemplate.run(
      'TPL-DIVIDEND-ANN',
      'Dividend & Patronage Refund Advisory',
      'announcements',
      'campaign',
      'QPSTEMPC Share Capital Dividend & Patronage Refund Notice',
      'QPSTEMPC Notice: Dividend & patronage refund distribution schedule has been posted. Log in to your Member Portal for your branch schedule.',
      'Dear QPSTEMPC Member,\n\nThe official distribution schedule for Share Capital Dividends and Patronage Refunds has been published. Please check your Member Portal Announcements board or contact your branch.',
      'The official schedule for Share Capital Dividends and Patronage Refunds is now live. Review your branch release window in the Announcements board.'
    );
    insTemplate.run(
      'STS-LOAN-UPDATE',
      'Loan Application Status Update Available',
      'status_notices',
      'status_notice',
      'QPSTEMPC: Update Available on Your Loan Application',
      'QPSTEMPC Notice: An update is available regarding your loan application. Please check your QPSTEMPC Member Portal or contact our Loans desk. No financial details are included in this SMS.',
      'Dear {{member_name}},\n\nAn update is available regarding your cooperative loan application. For your privacy and security, no loan amounts or account details are sent via email. Please sign in to your QPSTEMPC Member Portal or visit your branch.\n\nQPSTEMPC Loans Coordination',
      'An update is available regarding your cooperative loan application. Please open your Loans thread in the Member Portal or contact your branch officer for details.'
    );
    insTemplate.run(
      'STS-LOAN-DOCS',
      'Loan Supporting Document Reminder',
      'status_notices',
      'status_notice',
      'QPSTEMPC: Documentary Requirement Reminder',
      'QPSTEMPC Notice: Additional supporting documentation is needed for your pending cooperative request. Please check your Member Portal or visit your branch.',
      'Dear {{member_name}},\n\nAdditional supporting documentation is needed to continue processing your pending cooperative request. Please log in to your QPSTEMPC Member Portal to review the checklist.\n\nQPSTEMPC Member Services',
      'Additional supporting documentation is needed for your pending cooperative request. Please open your active portal conversation to upload the requested items.'
    );
    insTemplate.run(
      'STS-MEM-VERIFIED',
      'Membership Record Update Available',
      'status_notices',
      'status_notice',
      'QPSTEMPC: Membership Record Update',
      'QPSTEMPC Notice: An update regarding your membership record is now available. Please check your QPSTEMPC Member Portal or contact Membership Services.',
      'Dear {{member_name}},\n\nAn update regarding your cooperative membership record is now available. Please log in to your QPSTEMPC Member Portal for details.\n\nQPSTEMPC Membership Department',
      'An update regarding your cooperative membership record is now available in your Member Portal.'
    );

    const insAudience = db.prepare(`
      INSERT OR IGNORE INTO broadcast_audiences (name, description, logic_operator, rules_json)
      VALUES (?, ?, ?, ?)
    `);
    insAudience.run(
      'All Active Members',
      'Every active cooperative member who has not opted out of the campaign category.',
      'AND',
      JSON.stringify([{ field: 'membership_status', operator: 'equals', value: 'active' }])
    );
    insAudience.run(
      'New Members (Joined Last 90 Days)',
      'Recently admitted members within the past 90 days for onboarding and orientation advisories.',
      'AND',
      JSON.stringify([
        { field: 'membership_status', operator: 'equals', value: 'active' },
        { field: 'joined_within_days', operator: 'lte', value: 90 },
      ])
    );
    insAudience.run(
      'Tenured Members (5+ Years)',
      'Active members with at least 5 completed years of cooperative membership.',
      'AND',
      JSON.stringify([
        { field: 'membership_status', operator: 'equals', value: 'active' },
        { field: 'min_years_membership', operator: 'gte', value: 5 },
      ])
    );
  });
}
