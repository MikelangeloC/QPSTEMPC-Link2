/**
 * SQL Server (T-SQL) Migration Reference Script for QPSTEMPC LINK
 * Enables safe, auditable schema migration to Microsoft SQL Server (2019+)
 * when enterprise MSSQL infrastructure is provisioned.
 */
export const SQL_SERVER_DDL_REFERENCE = `-- QPSTEMPC LINK - Enterprise SQL Server (T-SQL) Schema Reference
-- Note: Apply inside a transactional deployment window with DBA review.

CREATE TABLE dbo.departments (
  id INT IDENTITY(1,1) PRIMARY KEY,
  code NVARCHAR(20) NOT NULL UNIQUE,
  name NVARCHAR(150) NOT NULL UNIQUE,
  description NVARCHAR(MAX) NOT NULL DEFAULT '',
  responsibilities NVARCHAR(MAX) NOT NULL DEFAULT '',
  parent_department_id INT NULL REFERENCES dbo.departments(id),
  head_user_id INT NULL,
  status NVARCHAR(20) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
  created_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
  updated_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME()
);

CREATE TABLE dbo.roles (
  id INT IDENTITY(1,1) PRIMARY KEY,
  code NVARCHAR(50) NOT NULL UNIQUE,
  name NVARCHAR(100) NOT NULL,
  description NVARCHAR(500) NOT NULL DEFAULT '',
  is_system BIT NOT NULL DEFAULT 0,
  created_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME()
);

CREATE TABLE dbo.users (
  id INT IDENTITY(1,1) PRIMARY KEY,
  employee_code NVARCHAR(40) NOT NULL UNIQUE,
  full_name NVARCHAR(200) NOT NULL,
  email NVARCHAR(255) NOT NULL UNIQUE,
  password_hash NVARCHAR(500) NOT NULL,
  role_id INT NOT NULL REFERENCES dbo.roles(id),
  primary_department_id INT NULL REFERENCES dbo.departments(id),
  supervisor_id INT NULL REFERENCES dbo.users(id),
  status NVARCHAR(20) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'pending', 'suspended', 'deactivated')),
  mfa_enabled BIT NOT NULL DEFAULT 0,
  created_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
  updated_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME()
);

CREATE TABLE dbo.tasks (
  id INT IDENTITY(1,1) PRIMARY KEY,
  task_code NVARCHAR(30) NOT NULL UNIQUE,
  title NVARCHAR(255) NOT NULL,
  description NVARCHAR(MAX) NOT NULL DEFAULT '',
  task_scope NVARCHAR(20) NOT NULL DEFAULT 'individual',
  department_id INT NOT NULL REFERENCES dbo.departments(id),
  creator_id INT NOT NULL REFERENCES dbo.users(id),
  assignee_id INT NULL REFERENCES dbo.users(id),
  status NVARCHAR(30) NOT NULL DEFAULT 'todo',
  priority NVARCHAR(20) NOT NULL DEFAULT 'medium',
  due_date DATETIME2 NULL,
  created_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
  updated_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
  deleted_at DATETIME2 NULL
);

CREATE TABLE dbo.audit_logs (
  id BIGINT IDENTITY(1,1) PRIMARY KEY,
  actor_id INT NULL REFERENCES dbo.users(id),
  actor_email NVARCHAR(255) NOT NULL DEFAULT '',
  action NVARCHAR(100) NOT NULL,
  entity_type NVARCHAR(80) NOT NULL,
  entity_id NVARCHAR(80) NOT NULL DEFAULT '',
  details_json NVARCHAR(MAX) NOT NULL DEFAULT '{}',
  ip_address NVARCHAR(64) NOT NULL DEFAULT '',
  severity NVARCHAR(20) NOT NULL DEFAULT 'info',
  created_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME()
);
`;
