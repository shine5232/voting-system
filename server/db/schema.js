const bcrypt = require('bcryptjs');

const ROLE_SEEDS = [
  { roleCode: 'expert', roleName: '专家评委', defaultQuota: 300, sortOrder: 10 },
  { roleCode: 'guest', roleName: '高管评委', defaultQuota: 100, sortOrder: 20 },
  { roleCode: 'shareholder', roleName: '大众股东评委', defaultQuota: 50, sortOrder: 30 },
  { roleCode: 'normal', roleName: '普通评委', defaultQuota: 30, sortOrder: 40 },
  { roleCode: 'special', roleName: '特别评委', defaultQuota: 100, sortOrder: 50 }
];

const TEAMS = [
  { team_name: '组织管理', name: '高子云', project: '员工 DISC 性格分析 Skills', entry_order: 1 },
  { team_name: '组织管理', name: '张杰', project: '简历筛选与分析 Skills', entry_order: 2 },
  { team_name: '组织管理', name: '张旭婷', project: '烟台人才补贴申报 Skill', entry_order: 3 },
  { team_name: '组织管理', name: '王宏达', project: '离职分析 Agent', entry_order: 4 },
  { team_name: '组织管理', name: '王钰彤', project: '识人镜 Skill', entry_order: 5 },
  { team_name: '财务法务', name: '刘航', project: '合同审核 Skill2.0 升级版', entry_order: 6 },
  { team_name: '财务法务', name: '王琳', project: '个税速算 Agent', entry_order: 7 },
  { team_name: '财务法务', name: '蓝宇慧', project: '博主分成计算器 Agent', entry_order: 8 },
  { team_name: '财务法务', name: '邢洪通', project: '发票核验 Skill', entry_order: 9 },
  { team_name: '内容生产', name: '吴悠', project: '方片外宣参考文库 Skill', entry_order: 10 },
  { team_name: '内容生产', name: '阿鹏', project: '通勤路上一本书 AI 工作流', entry_order: 11 },
  { team_name: '内容生产', name: '建瑞', project: '视频拆解器 Skill', entry_order: 12 },
  { team_name: '内容生产', name: '马雯静', project: 'AIGC 视频生成工作流', entry_order: 13 },
  { team_name: '内容生产', name: '松洋', project: 'Youtube 高清无损视频下载 Skill', entry_order: 14 },
  { team_name: '内容生产', name: '李思奇', project: '抖音、小红书视频自动解析 Skill', entry_order: 15 },
  { team_name: '内容生产', name: '赖思辰', project: '数据汇总及精美演示文稿生成Skill', entry_order: 16 },
  { team_name: '商务转化', name: '梁悦', project: '商务需求定时跟进提醒 Skill', entry_order: 17 },
  { team_name: '商务转化', name: '朱隆端', project: '女娲 Skill', entry_order: 18 },
  { team_name: '商务转化', name: '王川铭', project: '方片项目执行助手 Skill', entry_order: 19 },
  { team_name: '商务转化', name: '于松玲', project: '客户分析大师 Skill', entry_order: 20 },
  { team_name: '商务转化', name: '孙国峰', project: '商务提报数据与对标博主查询 Skill', entry_order: 21 },
  { team_name: '商务转化', name: '孙欢', project: '艾维利提醒 Skill', entry_order: 22 },
  { team_name: '投放策略', name: '周文博', project: '账号商业价值评估 Skill', entry_order: 23 },
  { team_name: '投放策略', name: '姚岚', project: '投放成本计算器 Agent', entry_order: 24 },
  { team_name: '投放策略', name: '夏葵凯', project: '小红书月度赛道品牌报告生成 Skill', entry_order: 25 },
  { team_name: '投放策略', name: '王甜雨', project: 'kos 招标信息提醒 Skill', entry_order: 26 },
  { team_name: '投放策略', name: '邓童予', project: '品牌策略分析与投放预测 Skill', entry_order: 27 },
  { team_name: '技术开发', name: '孙万于', project: '需求分析 Skill', entry_order: 28 },
  { team_name: '技术开发', name: '郝立卫', project: 'Agent 开发需求梳理 Skill', entry_order: 29 },
  { team_name: '技术开发', name: '刘贵阁', project: '网页一键生成（无 AI 味）Skill', entry_order: 30 },
];

const JUDGE_QUOTA = { expert: 100, executive: 50 };
const MAX_PER_PROJECT = { expert: 5, executive: 3 };

function rebuildWeightedModeTables(db) {
  db.exec('PRAGMA foreign_keys = OFF;');

  const projectSql = db.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'projects'").get();
  const projectRulesSql = db.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'project_rules'").get();
  const existingProjectColumns = db.prepare('PRAGMA table_info(projects)').all().map((row) => row.name);
  const existingRuleColumns = db.prepare('PRAGMA table_info(project_rules)').all().map((row) => row.name);
  const importBatchSql = db.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'import_batches'").get();
  const importBatchItemSql = db.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'import_batch_items'").get();
  const projectTableNeedsRebuild = !projectSql || !String(projectSql.sql || '').includes("'weighted_group'");
  const projectRuleTableNeedsRebuild = !projectRulesSql
    || !String(projectRulesSql.sql || '').includes("'weighted_group'")
    || !existingRuleColumns.includes('single_entry_max_ratio')
    || !existingRuleColumns.includes('group_weight_expert')
    || !existingRuleColumns.includes('group_weight_guest')
    || !existingRuleColumns.includes('group_weight_shareholder')
    || !existingRuleColumns.includes('group_weights_json')
    || !existingRuleColumns.includes('allow_negative_votes')
    || !existingRuleColumns.includes('negative_vote_quota')
    || !existingRuleColumns.includes('negative_single_entry_max_votes');
  const projectJudgeColumns = db.prepare('PRAGMA table_info(project_judges)').all().map((row) => row.name);

  if (projectTableNeedsRebuild) {
    db.exec(`
      CREATE TABLE IF NOT EXISTS projects_new (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        project_name TEXT NOT NULL,
        theme_name TEXT NOT NULL,
        vote_mode TEXT NOT NULL CHECK(vote_mode IN ('vote', 'score', 'weighted_group')),
        status TEXT NOT NULL CHECK(status IN ('draft', 'ready', 'voting', 'ended', 'locked', 'published')),
        result_status TEXT NOT NULL DEFAULT 'unpublished' CHECK(result_status IN ('unpublished', 'published')),
        description TEXT NOT NULL DEFAULT '',
        start_at TEXT,
        end_at TEXT,
        total_pool INTEGER NOT NULL DEFAULT 0,
        deleted_at TEXT,
        created_at TEXT DEFAULT (datetime('now', 'localtime')),
        updated_at TEXT DEFAULT (datetime('now', 'localtime')),
        UNIQUE(project_name, theme_name)
      );
    `);
    db.exec(`
      INSERT INTO projects_new (
        id, project_name, theme_name, vote_mode, status, result_status,
        description, start_at, end_at, total_pool, deleted_at, created_at, updated_at
      )
      SELECT
        id, project_name, theme_name, vote_mode, status, result_status,
        description, start_at, end_at, total_pool,
        ${existingProjectColumns.includes('deleted_at') ? 'deleted_at' : 'NULL'},
        created_at, updated_at
      FROM projects;
    `);
    db.exec('DROP TABLE projects;');
    db.exec('ALTER TABLE projects_new RENAME TO projects;');
  }

  if (projectRuleTableNeedsRebuild) {
    db.exec(`
      CREATE TABLE IF NOT EXISTS project_rules_new (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        project_id INTEGER NOT NULL UNIQUE,
        vote_mode TEXT NOT NULL CHECK(vote_mode IN ('vote', 'score', 'weighted_group')),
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
        negative_single_entry_max_votes INTEGER NOT NULL DEFAULT 0,
        group_weight_expert REAL NOT NULL DEFAULT 0.5,
        group_weight_guest REAL NOT NULL DEFAULT 0.3,
        group_weight_shareholder REAL NOT NULL DEFAULT 0.2,
        group_weights_json TEXT NOT NULL DEFAULT '{}',
        cards_enabled INTEGER NOT NULL DEFAULT 0,
        card_score_per_card INTEGER NOT NULL DEFAULT 1,
        card_score_type TEXT NOT NULL DEFAULT 'rank',
        card_rank_scores TEXT NOT NULL DEFAULT '{}',
        vote_score_type TEXT NOT NULL DEFAULT 'rank',
        vote_rank_scores TEXT NOT NULL DEFAULT '{}',
        created_at TEXT DEFAULT (datetime('now', 'localtime')),
        updated_at TEXT DEFAULT (datetime('now', 'localtime')),
        FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
      );
    `);
    const ruleColumns = db.prepare('PRAGMA table_info(project_rules)').all().map((row) => row.name);
    const hasRatio = ruleColumns.includes('single_entry_max_ratio');
    const hasExpertWeight = ruleColumns.includes('group_weight_expert');
    const hasGuestWeight = ruleColumns.includes('group_weight_guest');
    const hasShareholderWeight = ruleColumns.includes('group_weight_shareholder');
    const hasGroupWeightsJson = ruleColumns.includes('group_weights_json');
    const hasAllowNegativeVotes = ruleColumns.includes('allow_negative_votes');
    const hasNegativeVoteQuota = ruleColumns.includes('negative_vote_quota');
    const hasNegativeSingleEntryMaxVotes = ruleColumns.includes('negative_single_entry_max_votes');
    const hasCardsEnabled = ruleColumns.includes('cards_enabled');
    const hasCardScorePerCard = ruleColumns.includes('card_score_per_card');
    const cardScoreType = ruleColumns.includes('card_score_type') ? 'card_score_type'
      : hasCardsEnabled ? "CASE WHEN cards_enabled = 1 THEN 'exchange' ELSE 'rank' END" : "'rank'";
    const cardRankScores = ruleColumns.includes('card_rank_scores') ? 'card_rank_scores' : "'{}'";
    const voteScoreType = ruleColumns.includes('vote_score_type') ? 'vote_score_type'
      : "CASE WHEN project_id IN (SELECT id FROM projects WHERE status NOT IN ('draft', 'ready')) THEN 'vote' ELSE 'rank' END";
    const voteRankScores = ruleColumns.includes('vote_rank_scores') ? 'vote_rank_scores' : "'{}'";
    db.exec(`
      INSERT INTO project_rules_new (
        id, project_id, vote_mode, score_min, score_max, must_score_all_entries,
        must_use_all_votes, allow_draft_save, allow_modify_before_end, single_entry_max_votes,
        single_entry_max_ratio, allow_negative_votes, negative_vote_quota,
        negative_single_entry_max_votes,
        group_weight_expert, group_weight_guest, group_weight_shareholder,
        group_weights_json, cards_enabled, card_score_per_card, card_score_type, card_rank_scores,
        vote_score_type, vote_rank_scores,
        created_at, updated_at
      )
      SELECT
        id, project_id, vote_mode, score_min, score_max, must_score_all_entries,
        must_use_all_votes, allow_draft_save, allow_modify_before_end, single_entry_max_votes,
        ${hasRatio ? 'COALESCE(single_entry_max_ratio, 0.2)' : '0.2'},
        ${hasAllowNegativeVotes ? 'COALESCE(allow_negative_votes, 0)' : '0'},
        ${hasNegativeVoteQuota ? 'COALESCE(negative_vote_quota, 0)' : '0'},
        ${hasNegativeSingleEntryMaxVotes ? 'COALESCE(negative_single_entry_max_votes, 0)' : '0'},
        ${hasExpertWeight ? 'COALESCE(group_weight_expert, 0.5)' : '0.5'},
        ${hasGuestWeight ? 'COALESCE(group_weight_guest, 0.3)' : '0.3'},
        ${hasShareholderWeight ? 'COALESCE(group_weight_shareholder, 0.2)' : '0.2'},
        ${hasGroupWeightsJson ? "COALESCE(group_weights_json, '{}')" : "'{}'"},
        ${hasCardsEnabled ? 'COALESCE(cards_enabled, 0)' : '0'},
        ${hasCardScorePerCard ? 'COALESCE(card_score_per_card, 1)' : '1'},
        ${cardScoreType}, ${cardRankScores},
        ${voteScoreType}, ${voteRankScores},
        created_at, updated_at
      FROM project_rules;
    `);
    db.exec('DROP TABLE project_rules;');
    db.exec('ALTER TABLE project_rules_new RENAME TO project_rules;');
  }

  if (!projectJudgeColumns.includes('single_entry_no_limit')) {
    try {
      db.exec('ALTER TABLE project_judges ADD COLUMN single_entry_no_limit INTEGER NOT NULL DEFAULT 0;');
    } catch (err) {}
  }
  if (!projectJudgeColumns.includes('negative_vote_quota')) {
    try {
      db.exec('ALTER TABLE project_judges ADD COLUMN negative_vote_quota INTEGER NOT NULL DEFAULT 0;');
      db.exec(`
        UPDATE project_judges
        SET negative_vote_quota = COALESCE((
          SELECT negative_vote_quota
          FROM project_rules pr
          WHERE pr.project_id = project_judges.project_id
        ), 0);
      `);
    } catch (err) {}
  }
  if (!projectJudgeColumns.includes('negative_single_entry_no_limit')) {
    try {
      db.exec('ALTER TABLE project_judges ADD COLUMN negative_single_entry_no_limit INTEGER NOT NULL DEFAULT 0;');
    } catch (err) {}
  }

  if (importBatchSql && !String(importBatchSql.sql || '').includes("'project_judge'")) {
    db.exec(`
      CREATE TABLE IF NOT EXISTS import_batches_new (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        project_id INTEGER,
        import_type TEXT NOT NULL CHECK(import_type IN ('entry', 'judge', 'project_judge')),
        file_name TEXT NOT NULL,
        total_rows INTEGER NOT NULL DEFAULT 0,
        success_rows INTEGER NOT NULL DEFAULT 0,
        failed_rows INTEGER NOT NULL DEFAULT 0,
        created_by INTEGER NOT NULL,
        created_at TEXT NOT NULL,
        FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE SET NULL,
        FOREIGN KEY (created_by) REFERENCES admin_users(id) ON DELETE RESTRICT
      );
    `);
    db.exec(`
      INSERT INTO import_batches_new (
        id, project_id, import_type, file_name, total_rows, success_rows,
        failed_rows, created_by, created_at
      )
      SELECT
        id, project_id, import_type, file_name, total_rows, success_rows,
        failed_rows, created_by, created_at
      FROM import_batches;
    `);
    db.exec('DROP TABLE import_batches;');
    db.exec('ALTER TABLE import_batches_new RENAME TO import_batches;');
  }

  if (importBatchItemSql && !String(importBatchItemSql.sql || '').includes("'skipped'")) {
    db.exec(`
      CREATE TABLE IF NOT EXISTS import_batch_items_new (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        batch_id INTEGER NOT NULL,
        row_no INTEGER NOT NULL,
        status TEXT NOT NULL CHECK(status IN ('success', 'failed', 'skipped')),
        target_name TEXT NOT NULL DEFAULT '',
        raw_data TEXT NOT NULL DEFAULT '',
        error_message TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL,
        FOREIGN KEY (batch_id) REFERENCES import_batches(id) ON DELETE CASCADE
      );
    `);
    db.exec(`
      INSERT INTO import_batch_items_new (
        id, batch_id, row_no, status, target_name, raw_data, error_message, created_at
      )
      SELECT
        id, batch_id, row_no, status, target_name, raw_data, error_message, created_at
      FROM import_batch_items;
    `);
    db.exec('DROP TABLE import_batch_items;');
    db.exec('ALTER TABLE import_batch_items_new RENAME TO import_batch_items;');
  }

  db.exec('PRAGMA foreign_keys = ON;');
}

function initSchema(db) {
  db.exec('PRAGMA foreign_keys = ON;');

  db.exec(`
    CREATE TABLE IF NOT EXISTS admin_users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      real_name TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'disabled')),
      created_at TEXT DEFAULT (datetime('now', 'localtime')),
      updated_at TEXT DEFAULT (datetime('now', 'localtime'))
    );
  `);
  db.exec(`
    CREATE TABLE IF NOT EXISTS projects (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      project_name TEXT NOT NULL,
      theme_name TEXT NOT NULL,
      vote_mode TEXT NOT NULL CHECK(vote_mode IN ('vote', 'score', 'weighted_group')),
      status TEXT NOT NULL CHECK(status IN ('draft', 'ready', 'voting', 'ended', 'locked', 'published')),
      result_status TEXT NOT NULL DEFAULT 'unpublished' CHECK(result_status IN ('unpublished', 'published')),
      description TEXT NOT NULL DEFAULT '',
      start_at TEXT,
      end_at TEXT,
      total_pool INTEGER NOT NULL DEFAULT 0,
      deleted_at TEXT,
      created_at TEXT DEFAULT (datetime('now', 'localtime')),
      updated_at TEXT DEFAULT (datetime('now', 'localtime')),
      UNIQUE(project_name, theme_name)
    );
  `);
  db.exec(`
    CREATE TABLE IF NOT EXISTS project_rules (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      project_id INTEGER NOT NULL UNIQUE,
      vote_mode TEXT NOT NULL CHECK(vote_mode IN ('vote', 'score', 'weighted_group')),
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
      negative_single_entry_max_votes INTEGER NOT NULL DEFAULT 0,
      group_weight_expert REAL NOT NULL DEFAULT 0.5,
      group_weight_guest REAL NOT NULL DEFAULT 0.3,
      group_weight_shareholder REAL NOT NULL DEFAULT 0.2,
      group_weights_json TEXT NOT NULL DEFAULT '{}',
      cards_enabled INTEGER NOT NULL DEFAULT 0,
      card_score_per_card INTEGER NOT NULL DEFAULT 1,
      card_score_type TEXT NOT NULL DEFAULT 'rank',
      card_rank_scores TEXT NOT NULL DEFAULT '{}',
      vote_score_type TEXT NOT NULL DEFAULT 'rank',
      vote_rank_scores TEXT NOT NULL DEFAULT '{}',
      created_at TEXT DEFAULT (datetime('now', 'localtime')),
      updated_at TEXT DEFAULT (datetime('now', 'localtime')),
      FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
    );
  `);
  db.exec(`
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
      card_count INTEGER NOT NULL DEFAULT 0,
      sort_order INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'inactive')),
      created_at TEXT DEFAULT (datetime('now', 'localtime')),
      updated_at TEXT DEFAULT (datetime('now', 'localtime')),
      UNIQUE(project_id, entry_name),
      FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
    );
  `);
  db.exec(`
    CREATE TABLE IF NOT EXISTS judges (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      real_name TEXT NOT NULL,
      phone TEXT NOT NULL DEFAULT '',
      department_name TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'disabled')),
      remark TEXT NOT NULL DEFAULT '',
      deleted_at TEXT,
      created_at TEXT DEFAULT (datetime('now', 'localtime')),
      updated_at TEXT DEFAULT (datetime('now', 'localtime'))
    );
  `);
  db.exec(`
    CREATE TABLE IF NOT EXISTS judge_roles (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      role_code TEXT UNIQUE NOT NULL,
      role_name TEXT NOT NULL,
      default_quota INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'disabled')),
      sort_order INTEGER NOT NULL DEFAULT 0,
      remark TEXT NOT NULL DEFAULT '',
      deleted_at TEXT,
      created_at TEXT DEFAULT (datetime('now', 'localtime')),
      updated_at TEXT DEFAULT (datetime('now', 'localtime'))
    );
  `);
  db.exec(`
    CREATE TABLE IF NOT EXISTS project_judges (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      project_id INTEGER NOT NULL,
      judge_id INTEGER NOT NULL,
      project_role TEXT NOT NULL DEFAULT 'judge',
      quota INTEGER NOT NULL DEFAULT 0,
      negative_vote_quota INTEGER NOT NULL DEFAULT 0,
      negative_single_entry_no_limit INTEGER NOT NULL DEFAULT 0,
      single_entry_no_limit INTEGER NOT NULL DEFAULT 0,
      used_quota INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'disabled')),
      finished_flag INTEGER NOT NULL DEFAULT 0,
      created_at TEXT DEFAULT (datetime('now', 'localtime')),
      updated_at TEXT DEFAULT (datetime('now', 'localtime')),
      UNIQUE(project_id, judge_id),
      FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
      FOREIGN KEY (judge_id) REFERENCES judges(id) ON DELETE CASCADE
    );
  `);
  db.exec(`
    CREATE TABLE IF NOT EXISTS evaluation_records (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      project_id INTEGER NOT NULL,
      judge_id INTEGER NOT NULL,
      entry_id INTEGER NOT NULL,
      mode TEXT NOT NULL CHECK(mode IN ('vote', 'score')),
      score_value INTEGER NOT NULL DEFAULT 0,
      first_submitted_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE(project_id, judge_id, entry_id),
      FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
      FOREIGN KEY (judge_id) REFERENCES judges(id) ON DELETE CASCADE,
      FOREIGN KEY (entry_id) REFERENCES entries(id) ON DELETE CASCADE
    );
  `);
  db.exec(`
    CREATE TABLE IF NOT EXISTS result_adjustments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      project_id INTEGER NOT NULL,
      judge_id INTEGER NOT NULL,
      entry_id INTEGER NOT NULL,
      original_value INTEGER NOT NULL,
      adjusted_value INTEGER NOT NULL,
      adjust_type TEXT NOT NULL CHECK(adjust_type IN ('vote', 'score')),
      reason TEXT NOT NULL,
      admin_id INTEGER NOT NULL,
      created_at TEXT DEFAULT (datetime('now', 'localtime')),
      updated_at TEXT DEFAULT (datetime('now', 'localtime')),
      FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
      FOREIGN KEY (judge_id) REFERENCES judges(id) ON DELETE CASCADE,
      FOREIGN KEY (entry_id) REFERENCES entries(id) ON DELETE CASCADE,
      FOREIGN KEY (admin_id) REFERENCES admin_users(id) ON DELETE RESTRICT
    );
  `);
  db.exec(`
    CREATE TABLE IF NOT EXISTS import_batches (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      project_id INTEGER,
      import_type TEXT NOT NULL CHECK(import_type IN ('entry', 'judge', 'project_judge')),
      file_name TEXT NOT NULL,
      total_rows INTEGER NOT NULL DEFAULT 0,
      success_rows INTEGER NOT NULL DEFAULT 0,
      failed_rows INTEGER NOT NULL DEFAULT 0,
      created_by INTEGER NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE SET NULL,
      FOREIGN KEY (created_by) REFERENCES admin_users(id) ON DELETE RESTRICT
    );
  `);
  db.exec(`
    CREATE TABLE IF NOT EXISTS import_batch_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      batch_id INTEGER NOT NULL,
      row_no INTEGER NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('success', 'failed', 'skipped')),
      target_name TEXT NOT NULL DEFAULT '',
      raw_data TEXT NOT NULL DEFAULT '',
      error_message TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      FOREIGN KEY (batch_id) REFERENCES import_batches(id) ON DELETE CASCADE
    );
  `);
  db.exec(`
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
  `);

  rebuildWeightedModeTables(db);

  const currentRuleColumns = db.prepare('PRAGMA table_info(project_rules)').all().map((column) => column.name);
  if (!currentRuleColumns.includes('cards_enabled')) {
    db.exec('ALTER TABLE project_rules ADD COLUMN cards_enabled INTEGER NOT NULL DEFAULT 0;');
  }
  if (!currentRuleColumns.includes('card_score_per_card')) {
    db.exec('ALTER TABLE project_rules ADD COLUMN card_score_per_card INTEGER NOT NULL DEFAULT 1;');
  }
  if (!currentRuleColumns.includes('card_score_type')) {
    db.transaction(() => {
      db.exec("ALTER TABLE project_rules ADD COLUMN card_score_type TEXT NOT NULL DEFAULT 'rank'");
      db.exec("UPDATE project_rules SET card_score_type = 'exchange' WHERE cards_enabled = 1");
    })();
  }
  if (!currentRuleColumns.includes('card_rank_scores')) {
    db.exec("ALTER TABLE project_rules ADD COLUMN card_rank_scores TEXT NOT NULL DEFAULT '{}'");
  }
  if (!currentRuleColumns.includes('vote_score_type')) {
    db.transaction(() => {
      db.exec("ALTER TABLE project_rules ADD COLUMN vote_score_type TEXT NOT NULL DEFAULT 'rank'");
      db.exec(`
        UPDATE project_rules SET vote_score_type = 'vote'
        WHERE project_id IN (SELECT id FROM projects WHERE status NOT IN ('draft', 'ready'))
      `);
    })();
  }
  if (!currentRuleColumns.includes('vote_rank_scores')) {
    db.exec("ALTER TABLE project_rules ADD COLUMN vote_rank_scores TEXT NOT NULL DEFAULT '{}'");
  }
  if (!currentRuleColumns.includes('negative_single_entry_max_votes')) {
    db.exec('ALTER TABLE project_rules ADD COLUMN negative_single_entry_max_votes INTEGER NOT NULL DEFAULT 0;');
  }

  const entryColumns = db.prepare('PRAGMA table_info(entries)').all().map((column) => column.name);
  if (!entryColumns.includes('card_count')) {
    db.exec('ALTER TABLE entries ADD COLUMN card_count INTEGER NOT NULL DEFAULT 0;');
  }

  const projectColumns = db.prepare('PRAGMA table_info(projects)').all();
  if (!projectColumns.some((column) => column.name === 'deleted_at')) {
    db.exec('ALTER TABLE projects ADD COLUMN deleted_at TEXT');
  }
  db.exec(`CREATE INDEX IF NOT EXISTS idx_projects_status ON projects(status);`);
  db.exec(`CREATE INDEX IF NOT EXISTS idx_projects_deleted_status ON projects(deleted_at, status);`);
  db.exec(`CREATE INDEX IF NOT EXISTS idx_projects_vote_mode ON projects(vote_mode);`);
  db.exec(`CREATE INDEX IF NOT EXISTS idx_entries_project_sort ON entries(project_id, sort_order);`);
  db.exec(`CREATE INDEX IF NOT EXISTS idx_judges_username ON judges(username);`);
  const judgeColumns = db.prepare('PRAGMA table_info(judges)').all();
  if (!judgeColumns.some((column) => column.name === 'deleted_at')) {
    db.exec('ALTER TABLE judges ADD COLUMN deleted_at TEXT');
  }
  db.exec(`CREATE INDEX IF NOT EXISTS idx_judges_status_deleted ON judges(status, deleted_at);`);
  db.exec(`CREATE INDEX IF NOT EXISTS idx_judge_roles_status_deleted ON judge_roles(status, deleted_at);`);
  db.exec(`CREATE INDEX IF NOT EXISTS idx_project_judges_project_judge ON project_judges(project_id, judge_id);`);
  db.exec(`CREATE INDEX IF NOT EXISTS idx_eval_project_judge_entry ON evaluation_records(project_id, judge_id, entry_id);`);
  db.exec(`CREATE INDEX IF NOT EXISTS idx_adjust_project_judge_entry ON result_adjustments(project_id, judge_id, entry_id);`);
  db.exec(`CREATE INDEX IF NOT EXISTS idx_logs_admin_created ON operation_logs(admin_id, created_at);`);
  db.exec(`CREATE INDEX IF NOT EXISTS idx_batches_project_created ON import_batches(project_id, created_at);`);
  db.exec(`CREATE INDEX IF NOT EXISTS idx_batch_items_batch_row ON import_batch_items(batch_id, row_no);`);

  const adminUserExists = db.prepare('SELECT id FROM admin_users WHERE username = ?').get('admin');
  if (!adminUserExists) {
    const hash = bcrypt.hashSync('admin123', 10);
    db.prepare('INSERT INTO admin_users (username, password_hash, real_name, status) VALUES (?, ?, ?, ?)').run(
      'admin',
      hash,
      '系统管理员',
      'active'
    );
  }

  const roleSeeds = ROLE_SEEDS;
  const insertRole = db.prepare(`
    INSERT INTO judge_roles (
      role_code, role_name, default_quota, status, sort_order, remark,
      created_at, updated_at
    ) VALUES (?, ?, ?, 'active', ?, '', datetime('now', 'localtime'), datetime('now', 'localtime'))
  `);
  for (const role of roleSeeds) {
    const exists = db.prepare('SELECT id FROM judge_roles WHERE role_code = ? AND deleted_at IS NULL').get(role.roleCode);
    if (!exists) {
      insertRole.run(role.roleCode, role.roleName, role.defaultQuota, role.sortOrder);
    } else {
      db.prepare(`
        UPDATE judge_roles
        SET role_name = ?, default_quota = ?, sort_order = ?, status = 'active', updated_at = datetime('now', 'localtime')
        WHERE role_code = ? AND deleted_at IS NULL
      `).run(role.roleName, role.defaultQuota, role.sortOrder, role.roleCode);
    }
  }

  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT UNIQUE NOT NULL,
      password TEXT NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('expert', 'executive', 'admin')),
      quota INTEGER NOT NULL,
      created_at TEXT DEFAULT (datetime('now', 'localtime'))
    );
  `);
  db.exec(`
    CREATE TABLE IF NOT EXISTS teams (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      team_name TEXT DEFAULT '',
      name TEXT NOT NULL,
      project_name TEXT DEFAULT '',
      entry_order INTEGER DEFAULT NULL,
      sort_order INTEGER NOT NULL
    );
  `);
  db.exec(`
    CREATE TABLE IF NOT EXISTS votes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      team_id INTEGER NOT NULL,
      score INTEGER NOT NULL DEFAULT 0,
      created_at TEXT DEFAULT (datetime('now', 'localtime')),
      updated_at TEXT DEFAULT (datetime('now', 'localtime')),
      FOREIGN KEY (user_id) REFERENCES users(id),
      FOREIGN KEY (team_id) REFERENCES teams(id),
      UNIQUE(user_id, team_id)
    );
  `);

  // Seed admin
  const adminExists = db.prepare('SELECT id FROM users WHERE username = ?').get('admin');
  if (!adminExists) {
    const hash = bcrypt.hashSync('admin123', 10);
    db.prepare('INSERT INTO users (username, password, role, quota) VALUES (?, ?, ?, ?)').run(
      'admin', hash, 'admin', 999999
    );
  }

  // users is reserved for administrator accounts in the new multi-project flow.
  db.exec('DELETE FROM votes');
  db.prepare('DELETE FROM users WHERE username != ?').run('admin');

  // Seed teams - always re-sync to match current TEAMS definition
  const teamCount = db.prepare('SELECT COUNT(*) as count FROM teams').get().count;
  const needResync = teamCount !== TEAMS.length;

  if (needResync) {
    // Clear old votes and teams, then re-insert
    db.exec('DELETE FROM votes');
    db.exec('DELETE FROM teams');
  }

  if (teamCount === 0 || needResync) {
    const insert = db.prepare('INSERT INTO teams (team_name, name, project_name, entry_order, sort_order) VALUES (?, ?, ?, ?, ?)');
    const insertMany = db.transaction((teams) => {
      for (let i = 0; i < teams.length; i++) {
        insert.run(teams[i].team_name || '', teams[i].name, teams[i].project || '', teams[i].entry_order || null, i + 1);
      }
    });
    insertMany(TEAMS);
  } else {
    // Migrate: add columns if missing
    try { db.exec('ALTER TABLE teams ADD COLUMN project_name TEXT DEFAULT \'\''); } catch (e) {}
    try { db.exec('ALTER TABLE teams ADD COLUMN entry_order INTEGER DEFAULT NULL'); } catch (e) {}
    try { db.exec('ALTER TABLE teams ADD COLUMN team_name TEXT DEFAULT \'\''); } catch (e) {}
  }

  db.save();
}

// Preset judges list - provide names to auto-generate accounts
// Format: { username: '姓名', password: '8位随机密码', role: 'expert'|'executive' }
const SEED_JUDGES = [
  // 专家评委 (8人, 配额100)
  { username: '刘金虎', password: 'axtB4GyS', role: 'expert' },
  { username: '于静平', password: 'Wr5fyBUb', role: 'expert' },
  { username: '张振东', password: 'VHsb27gf', role: 'expert' },
  { username: '王传龙', password: 'mGjRtTZT', role: 'expert' },
  { username: '徐沐远', password: 'PmpbnwwP', role: 'expert' },
  { username: '毛崴', password: 'v4uHXhPC', role: 'expert' },
  { username: '包一泽', password: 'wPUmc7aN', role: 'expert' },
  { username: '刘航', password: 'BrRLTQGs', role: 'expert' },
  // 股东评委 (130人, 配额50)
  { username: '孙欢', password: 'sunhuan', role: 'executive' },
  { username: '孙万于', password: 'sunwanyu', role: 'executive' },
  { username: '李思奇', password: 'lisiqi', role: 'executive' },
  { username: '邓童予', password: 'dengtongyu', role: 'executive' },
  { username: '刘洋（小太阳）', password: 'liuyang', role: 'executive' },
  { username: '高子云', password: 'gaoziyun', role: 'executive' },
  { username: '张晗', password: 'zhanghan', role: 'executive' },
  { username: '修月磊', password: 'xiuyuelei', role: 'executive' },
  { username: '姜晓蕾', password: 'jiangxiaolei', role: 'executive' },
  { username: '张晓霞', password: 'zhangxiaoxia', role: 'executive' },
  { username: '邓晓林', password: 'dengxiaolin', role: 'executive' },
  { username: '王亚雯', password: 'wangyawen', role: 'executive' },
  { username: '方野', password: 'fangye', role: 'executive' },
  { username: '赵恩蒙', password: 'zhaoenmeng', role: 'executive' },
  { username: '刘宇欣', password: 'liuyuxin', role: 'executive' },
  { username: '徐晏', password: 'xuyan', role: 'executive' },
  { username: '郝立卫', password: 'haoliwei', role: 'executive' },
  { username: '周文博', password: 'zhouwenbo', role: 'executive' },
  { username: '孙国峰', password: 'sunguofeng', role: 'executive' },
  { username: '高欣', password: 'gaoxin', role: 'executive' },
  { username: '刘晓苏', password: 'liuxiaosu', role: 'executive' },
  { username: '董平顺', password: 'dongpingshun', role: 'executive' },
  { username: '张旭婷', password: 'zhangxuting', role: 'executive' },
  { username: '刘小梦', password: 'liuxiaomeng', role: 'executive' },
  { username: '张杰', password: 'zhangjie', role: 'executive' },
  { username: '梁悦', password: 'liangyue', role: 'executive' },
  { username: '吕照亮', password: 'lvzhaoliang', role: 'executive' },
  { username: '郝玮炜', password: 'haoweiwei', role: 'executive' },
  { username: '吴承钢', password: 'wuchenggang', role: 'executive' },
  { username: '张玉旺鸽', password: 'zhangyuwangge', role: 'executive' },
  { username: '刘春涛', password: 'liuchuntao', role: 'executive' },
  { username: '陈敏', password: 'chenmin', role: 'executive' },
  { username: '周丽', password: 'zhouli', role: 'executive' },
  { username: '刘敬宇', password: 'liujingyu', role: 'executive' },
  { username: '张雨馨', password: 'zhangyuxin', role: 'executive' },
  { username: '刘贵阁', password: 'liuguige', role: 'executive' },
  { username: '刘昱良', password: 'liuyuliang', role: 'executive' },
  { username: '胡惟彦', password: 'huweiyan', role: 'executive' },
  { username: '阚新宇', password: 'kanxinyu', role: 'executive' },
  { username: '王川铭', password: 'wangchuanming', role: 'executive' },
  { username: '宫欣妤', password: 'gongxinyu', role: 'executive' },
  { username: '马洋子', password: 'mayangzi', role: 'executive' },
  { username: '唐佳琦', password: 'tangjiaqi', role: 'executive' },
  { username: '于松玲', password: 'yusongling', role: 'executive' },
  { username: '王玥', password: 'wangyue', role: 'executive' },
  { username: '姚岚', password: 'yaolan', role: 'executive' },
  { username: '朱隆端', password: 'zhulongduan', role: 'executive' },
  { username: '穆昕宜', password: 'muxinyi', role: 'executive' },
  { username: '李志娟', password: 'lizhijuan', role: 'executive' },
  { username: '吴晓毅', password: 'wuxiaoyi', role: 'executive' },
  { username: '曲仕林', password: 'qushilin', role: 'executive' },
  { username: '徐方圆', password: 'xufangyuan', role: 'executive' },
  { username: '于瀚', password: 'yuhan', role: 'executive' },
  { username: '贺鲁宁', password: 'heluning', role: 'executive' },
  { username: '王晓燕', password: 'wangxiaoyan', role: 'executive' },
  { username: '李晓燕', password: 'lixiaoyan', role: 'executive' },
  { username: '刁希萌', password: 'diaoximeng', role: 'executive' },
  { username: '魏小雨', password: 'weixiaoyu', role: 'executive' },
  { username: '宋文婧', password: 'songwenjing', role: 'executive' },
  { username: '吴悠', password: 'wuyou', role: 'executive' },
  { username: '刘静欣', password: 'liujingxin', role: 'executive' },
  { username: '张明麟', password: 'zhangminglin', role: 'executive' },
  { username: '马雯静', password: 'mawenjing', role: 'executive' },
  { username: '吕悦静', password: 'lvyuejing', role: 'executive' },
  { username: '蓝宇慧', password: 'lanyuhui', role: 'executive' },
  { username: '李志远', password: 'lizhiyuan', role: 'executive' },
  { username: '樊靖', password: 'fanjing', role: 'executive' },
  { username: '刘佳春', password: 'liujiachun', role: 'executive' },
  { username: '董培清', password: 'dongpeiqing', role: 'executive' },
  { username: '罗铮', password: 'luozheng', role: 'executive' },
  { username: '李凯', password: 'likai', role: 'executive' },
  { username: '王洪涛', password: 'wanghongtao', role: 'executive' },
  { username: '李喆', password: 'lizhe', role: 'executive' },
  { username: '逄昆鹏', password: 'pangkunpeng', role: 'executive' },
  { username: '范伟', password: 'fanwei', role: 'executive' },
  { username: '张雁', password: 'zhangyan', role: 'executive' },
  { username: '宫嘉蔚', password: 'gongjiawei', role: 'executive' },
  { username: '张冉', password: 'zhangran', role: 'executive' },
  { username: '刘广存', password: 'liuguangcun', role: 'executive' },
  { username: '刘萍', password: 'liuping', role: 'executive' },
  { username: '臧悦宏', password: 'zangyuehong', role: 'executive' },
  { username: '郝建瑞', password: 'haojianrui', role: 'executive' },
  { username: '孟璐', password: 'menglu', role: 'executive' },
  { username: '尹艺斐', password: 'yinyifei', role: 'executive' },
  { username: '黄川夏', password: 'huangchuanxia', role: 'executive' },
  { username: '石蓉', password: 'shirong', role: 'executive' },
  { username: '徐婷', password: 'xuting', role: 'executive' },
  { username: '周子杰', password: 'zhouzijie', role: 'executive' },
  { username: '姜鑫凯', password: 'jiangxinkai', role: 'executive' },
  { username: '李愈逍', password: 'liyuxiao', role: 'executive' },
  { username: '宋信颖', password: 'songxinying', role: 'executive' },
  { username: '柳斐', password: 'liufei', role: 'executive' },
  { username: '马源', password: 'mayuan', role: 'executive' },
  { username: '王琳', password: 'wanglin', role: 'executive' },
  { username: '王钰彤', password: 'wangyutong', role: 'executive' },
  { username: '夏葵凯', password: 'xiakuikai', role: 'executive' },
  { username: '李涛', password: 'litao', role: 'executive' },
  { username: '王宏达', password: 'wanghongda', role: 'executive' },
  { username: '毕孟芸', password: 'bimengyun', role: 'executive' },
  { username: '姜启明', password: 'jiangqiming', role: 'executive' },
  { username: '刘秀旭', password: 'liuxiuxu', role: 'executive' },
  { username: '高嘉梦', password: 'gaojiameng', role: 'executive' },
  { username: '赵然', password: 'zhaoran', role: 'executive' },
  { username: '高超', password: 'gaochao', role: 'executive' },
  { username: '刘洋（洛羽）', password: 'liuyang', role: 'executive' },
  { username: '邱小峻', password: 'qiuxiaojun', role: 'executive' },
  { username: '苗庆琳', password: 'miaoqinglin', role: 'executive' },
  { username: '董浪', password: 'donglang', role: 'executive' },
  { username: '曲建成', password: 'qujiancheng', role: 'executive' },
  { username: '司曜菲', password: 'siyaofei', role: 'executive' },
  { username: '林颖', password: 'linying', role: 'executive' },
  { username: '栗帆', password: 'lifan', role: 'executive' },
  { username: '耿炜', password: 'gengwei', role: 'executive' },
  { username: '赖思辰', password: 'laisichen', role: 'executive' },
  { username: '刘竹馨', password: 'liuzhuxin', role: 'executive' },
  { username: '王宇', password: 'wangyu', role: 'executive' },
  { username: '潘加东', password: 'panjiadong', role: 'executive' },
  { username: '刘亦畅', password: 'liuyichang', role: 'executive' },
  { username: '孙凯', password: 'sunkai', role: 'executive' },
  { username: '王颖', password: 'wangying', role: 'executive' },
  { username: '王姝贤', password: 'wangshuxian', role: 'executive' },
  { username: '赵慧霞', password: 'zhaohuixia', role: 'executive' },
  { username: '沈若男', password: 'shenruonan', role: 'executive' },
  { username: '李茹仪', password: 'liruyi', role: 'executive' },
  { username: '王甜雨', password: 'wangtianyu', role: 'executive' },
  { username: '路程', password: 'lucheng', role: 'executive' },
  { username: '辛宇', password: 'xinyu', role: 'executive' },
  { username: '车轶', password: 'cheyi', role: 'executive' },
  { username: '马晓芸', password: 'maxiaoyun', role: 'executive' },
  { username: '谭家林', password: 'tanjialin', role: 'executive' },
];

module.exports = { initSchema, TEAMS, SEED_JUDGES, MAX_PER_PROJECT };
