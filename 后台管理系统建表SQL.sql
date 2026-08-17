PRAGMA foreign_keys = ON;

-- 后台管理员
CREATE TABLE IF NOT EXISTS admin_users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  real_name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

-- 比赛项目
CREATE TABLE IF NOT EXISTS projects (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  project_name TEXT NOT NULL,
  theme_name TEXT NOT NULL,
  vote_mode TEXT NOT NULL CHECK (vote_mode IN ('vote', 'score', 'weighted_group')),
  status TEXT NOT NULL CHECK (status IN ('draft', 'ready', 'voting', 'ended', 'locked', 'published')),
  result_status TEXT NOT NULL DEFAULT 'unpublished' CHECK (result_status IN ('unpublished', 'published')),
  description TEXT NOT NULL DEFAULT '',
  start_at TEXT,
  end_at TEXT,
  total_pool INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE(project_name, theme_name)
);

-- 项目规则
CREATE TABLE IF NOT EXISTS project_rules (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id INTEGER NOT NULL UNIQUE,
  vote_mode TEXT NOT NULL CHECK (vote_mode IN ('vote', 'score')),
  score_min INTEGER NOT NULL DEFAULT 0,
  score_max INTEGER NOT NULL DEFAULT 100,
  must_score_all_entries INTEGER NOT NULL DEFAULT 1,
  must_use_all_votes INTEGER NOT NULL DEFAULT 1,
  allow_draft_save INTEGER NOT NULL DEFAULT 1,
  allow_modify_before_end INTEGER NOT NULL DEFAULT 1,
  single_entry_max_votes INTEGER NOT NULL DEFAULT 0,
  single_entry_max_ratio REAL NOT NULL DEFAULT 0.2,
  allow_negative_votes INTEGER NOT NULL DEFAULT 0,
  negative_vote_quota INTEGER NOT NULL DEFAULT 0,
  group_weight_expert REAL NOT NULL DEFAULT 0.5,
  group_weight_guest REAL NOT NULL DEFAULT 0.3,
  group_weight_shareholder REAL NOT NULL DEFAULT 0.2,
  group_weights_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
);

-- 参赛作品
CREATE TABLE IF NOT EXISTS entries (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id INTEGER NOT NULL,
  entry_name TEXT NOT NULL,
  team_name TEXT NOT NULL DEFAULT '',
  department_name TEXT NOT NULL DEFAULT '',
  leader_name TEXT NOT NULL DEFAULT '',
  member_names TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  attachment_url TEXT NOT NULL DEFAULT '',
  sort_order INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE(project_id, entry_name),
  FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
);

-- 评委账号库
CREATE TABLE IF NOT EXISTS judges (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  real_name TEXT NOT NULL,
  phone TEXT NOT NULL DEFAULT '',
  department_name TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'disabled')),
  remark TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

-- 项目评委绑定
CREATE TABLE IF NOT EXISTS project_judges (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id INTEGER NOT NULL,
  judge_id INTEGER NOT NULL,
  project_role TEXT NOT NULL DEFAULT 'judge',
  quota INTEGER NOT NULL DEFAULT 0,
  single_entry_no_limit INTEGER NOT NULL DEFAULT 0,
  used_quota INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'disabled')),
  finished_flag INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE(project_id, judge_id),
  FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
  FOREIGN KEY (judge_id) REFERENCES judges(id) ON DELETE CASCADE
);

-- 评价记录
CREATE TABLE IF NOT EXISTS evaluation_records (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id INTEGER NOT NULL,
  judge_id INTEGER NOT NULL,
  entry_id INTEGER NOT NULL,
  mode TEXT NOT NULL CHECK (mode IN ('vote', 'score')),
  score_value INTEGER NOT NULL DEFAULT 0,
  first_submitted_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE(project_id, judge_id, entry_id),
  FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
  FOREIGN KEY (judge_id) REFERENCES judges(id) ON DELETE CASCADE,
  FOREIGN KEY (entry_id) REFERENCES entries(id) ON DELETE CASCADE
);

-- 锁榜修正
CREATE TABLE IF NOT EXISTS result_adjustments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id INTEGER NOT NULL,
  judge_id INTEGER NOT NULL,
  entry_id INTEGER NOT NULL,
  original_value INTEGER NOT NULL,
  adjusted_value INTEGER NOT NULL,
  adjust_type TEXT NOT NULL CHECK (adjust_type IN ('vote', 'score')),
  reason TEXT NOT NULL,
  admin_id INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
  FOREIGN KEY (judge_id) REFERENCES judges(id) ON DELETE CASCADE,
  FOREIGN KEY (entry_id) REFERENCES entries(id) ON DELETE CASCADE,
  FOREIGN KEY (admin_id) REFERENCES admin_users(id) ON DELETE RESTRICT
);

-- 导入批次
CREATE TABLE IF NOT EXISTS import_batches (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id INTEGER,
  import_type TEXT NOT NULL CHECK (import_type IN ('entry', 'judge', 'project_judge')),
  file_name TEXT NOT NULL,
  total_rows INTEGER NOT NULL DEFAULT 0,
  success_rows INTEGER NOT NULL DEFAULT 0,
  failed_rows INTEGER NOT NULL DEFAULT 0,
  created_by INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE SET NULL,
  FOREIGN KEY (created_by) REFERENCES admin_users(id) ON DELETE RESTRICT
);

-- 导入明细
CREATE TABLE IF NOT EXISTS import_batch_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  batch_id INTEGER NOT NULL,
  row_no INTEGER NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('success', 'failed', 'skipped')),
  target_name TEXT NOT NULL DEFAULT '',
  raw_data TEXT NOT NULL DEFAULT '',
  error_message TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  FOREIGN KEY (batch_id) REFERENCES import_batches(id) ON DELETE CASCADE
);

-- 操作日志
CREATE TABLE IF NOT EXISTS operation_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  admin_id INTEGER NOT NULL,
  module_name TEXT NOT NULL,
  action_type TEXT NOT NULL,
  target_type TEXT NOT NULL,
  target_id INTEGER NOT NULL DEFAULT 0,
  before_data TEXT NOT NULL DEFAULT '',
  after_data TEXT NOT NULL DEFAULT '',
  ip_address TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  FOREIGN KEY (admin_id) REFERENCES admin_users(id) ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS idx_projects_status ON projects(status);
CREATE INDEX IF NOT EXISTS idx_projects_vote_mode ON projects(vote_mode);
CREATE INDEX IF NOT EXISTS idx_entries_project_sort ON entries(project_id, sort_order);
CREATE INDEX IF NOT EXISTS idx_judges_username ON judges(username);
CREATE INDEX IF NOT EXISTS idx_project_judges_project_judge ON project_judges(project_id, judge_id);
CREATE INDEX IF NOT EXISTS idx_eval_project_judge_entry ON evaluation_records(project_id, judge_id, entry_id);
CREATE INDEX IF NOT EXISTS idx_adjust_project_judge_entry ON result_adjustments(project_id, judge_id, entry_id);
CREATE INDEX IF NOT EXISTS idx_logs_admin_created ON operation_logs(admin_id, created_at);
CREATE INDEX IF NOT EXISTS idx_batches_project_created ON import_batches(project_id, created_at);
CREATE INDEX IF NOT EXISTS idx_batch_items_batch_row ON import_batch_items(batch_id, row_no);
