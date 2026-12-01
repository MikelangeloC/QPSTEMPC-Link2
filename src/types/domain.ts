export interface UserSessionProfile {
  id: number;
  employeeCode: string;
  fullName: string;
  email: string;
  roleId: number;
  roleCode: string;
  roleName: string;
  primaryDepartmentId: number | null;
  departmentName: string | null;
  departmentCode: string | null;
  positionId: number | null;
  positionTitle: string | null;
  status: 'active' | 'pending' | 'suspended' | 'deactivated';
  mustChangePassword: boolean;
  mfaEnabled: boolean;
  permissions: string[];
  phone?: string;
  officeLocation?: string;
  lastLoginAt?: string | null;
  createdAt?: string;
}

export interface Department {
  id: number;
  code: string;
  name: string;
  description: string;
  responsibilities: string;
  parent_department_id: number | null;
  parent_department_name?: string | null;
  head_user_id: number | null;
  head_name?: string | null;
  head_employee_code?: string | null;
  status: 'active' | 'inactive';
  member_count?: number;
  open_task_count?: number;
  incoming_request_count?: number;
}

export interface EmployeeSummary {
  id: number;
  employee_code: string;
  full_name: string;
  email: string;
  role_id: number;
  role_name: string;
  role_code: string;
  primary_department_id: number | null;
  department_name: string | null;
  department_code: string | null;
  position_id: number | null;
  position_title: string | null;
  supervisor_id: number | null;
  supervisor_name: string | null;
  phone: string;
  office_location: string;
  status: 'active' | 'pending' | 'suspended' | 'deactivated';
  mfa_enabled?: number;
  last_login_at: string | null;
  created_at: string;
}

export interface TaskItem {
  id: number;
  task_code: string;
  title: string;
  description: string;
  task_scope: 'individual' | 'team' | 'department';
  department_id: number;
  department_name?: string;
  department_code?: string;
  creator_id: number;
  creator_name?: string;
  assignee_id: number | null;
  assignee_name?: string | null;
  status: 'todo' | 'in_progress' | 'in_review' | 'blocked' | 'completed' | 'cancelled';
  priority: 'low' | 'medium' | 'high' | 'critical';
  start_date: string | null;
  due_date: string | null;
  completed_at: string | null;
  verified_by: number | null;
  verifier_name?: string | null;
  verified_at: string | null;
  is_recurring: number;
  recurrence_rule: string;
  parent_task_id: number | null;
  project_id: number | null;
  request_id: number | null;
  escalation_level: number;
  checklist_total?: number;
  checklist_done?: number;
  subtask_count?: number;
  created_at: string;
}

export interface InterdeptRequest {
  id: number;
  request_code: string;
  title: string;
  category: string;
  description: string;
  originating_department_id: number;
  originating_department_name?: string;
  originating_department_code?: string;
  receiving_department_id: number;
  receiving_department_name?: string;
  receiving_department_code?: string;
  requester_id: number;
  requester_name?: string;
  assigned_to_id: number | null;
  assigned_to_name?: string | null;
  priority: 'low' | 'medium' | 'high' | 'urgent';
  status: string;
  deadline: string | null;
  resolution_notes: string;
  created_at: string;
  updated_at: string;
}

export interface NavFavorite {
  route_path: string;
  label: string;
}

export interface NavRecentPage {
  route_path: string;
  label: string;
  visited_at: string;
}
