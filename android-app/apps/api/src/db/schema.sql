-- ============================================================
-- Orea Health · SQLite schema (v1)
-- 设计要点：
--  1) foods 是「每 100g」的规范表，所有来源（自有库 / 中国食物成分表 / OpenFoodFacts / USDA / 营养标签）
--     统一折算到这一口径，并记录能量依据（label_kcal / label_kj / atwater / dataset）；
--  2) barcode_products 是条码缓存 + 溯源（provider / raw_json / fetched_at），条码查不到时不污染 foods；
--  3) label_scans 留档每一次营养成分表解析的原文、换算基数、警告与置信度；
--  4) food_entries 冗余存一份营养快照 —— 食物库改版不影响历史记录；
--  5) FTS5(trigram) 给中文子串检索，1~2 字的短词走 LIKE 兜底（trigram 至少要 3 个字）。
-- ============================================================

PRAGMA foreign_keys = ON;

-- ---------- 数据来源登记 ----------
CREATE TABLE IF NOT EXISTS food_sources (
  id          TEXT PRIMARY KEY,          -- local_bank | cn_fct | openfoodfacts | usda_fdc | label | manual
  kind        TEXT NOT NULL,             -- dataset | provider | user
  name        TEXT NOT NULL,
  url         TEXT,
  license     TEXT,
  note        TEXT,
  imported_at TEXT
);

-- ---------- 食物（每 100g / 100ml） ----------
CREATE TABLE IF NOT EXISTS foods (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  source_id     TEXT NOT NULL REFERENCES food_sources(id),
  external_id   TEXT,                    -- csv 行号 / barcode / fdcId
  name_zh       TEXT NOT NULL,
  name_en       TEXT,
  brand         TEXT,
  category      TEXT,
  aliases       TEXT,                    -- ';' 分隔，供检索
  kj            REAL,                    -- 千焦
  kcal          REAL,                    -- 千卡
  protein_g     REAL,
  fat_g         REAL,
  carb_g        REAL,
  fiber_g       REAL,
  sugar_g       REAL,
  sodium_mg     REAL,
  salt_g        REAL,
  sat_fat_g     REAL,
  trans_fat_g   REAL,
  energy_basis  TEXT,                    -- label_kcal | label_kj | atwater | dataset
  serving_g     REAL,                    -- 一份的克数（有则用于「一份」单位）
  serving_label TEXT,                    -- '一杯' / '一份(30g)'
  default_unit  TEXT DEFAULT 'g',
  default_amount REAL DEFAULT 100,
  barcode       TEXT,
  image_url     TEXT,
  nrv_json      TEXT,                    -- 原始 NRV% 行（标签解析留档）
  confidence    REAL,
  created_at    TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at    TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (source_id, external_id)
);

-- 别名单独一张表：检索时可做「别名精确命中 > 前缀 > FTS 模糊」的加权排序
CREATE TABLE IF NOT EXISTS food_aliases (
  id      INTEGER PRIMARY KEY AUTOINCREMENT,
  food_id INTEGER NOT NULL REFERENCES foods(id) ON DELETE CASCADE,
  alias   TEXT NOT NULL,
  lang    TEXT,                     -- zh | en
  weight  REAL DEFAULT 1,           -- 主名 1.0 / 别名 0.8 / 英文 0.5
  UNIQUE (food_id, alias)
);

CREATE INDEX IF NOT EXISTS idx_aliases_alias ON food_aliases(alias);
CREATE INDEX IF NOT EXISTS idx_aliases_food  ON food_aliases(food_id);

CREATE INDEX IF NOT EXISTS idx_foods_barcode  ON foods(barcode);
CREATE INDEX IF NOT EXISTS idx_foods_name     ON foods(name_zh);
CREATE INDEX IF NOT EXISTS idx_foods_source   ON foods(source_id);
CREATE INDEX IF NOT EXISTS idx_foods_category ON foods(category);

-- 中文子串检索（trigram：任意 ≥3 字的子串都能命中）
CREATE VIRTUAL TABLE IF NOT EXISTS foods_fts USING fts5(
  name_zh, name_en, aliases, brand, category,
  tokenize = 'trigram'
);

CREATE TRIGGER IF NOT EXISTS foods_fts_ai AFTER INSERT ON foods BEGIN
  INSERT INTO foods_fts(rowid, name_zh, name_en, aliases, brand, category)
  VALUES (new.id, coalesce(new.name_zh,''), coalesce(new.name_en,''), coalesce(new.aliases,''),
          coalesce(new.brand,''), coalesce(new.category,''));
END;

CREATE TRIGGER IF NOT EXISTS foods_fts_ad AFTER DELETE ON foods BEGIN
  DELETE FROM foods_fts WHERE rowid = old.id;
END;

CREATE TRIGGER IF NOT EXISTS foods_fts_au AFTER UPDATE ON foods BEGIN
  DELETE FROM foods_fts WHERE rowid = old.id;
  INSERT INTO foods_fts(rowid, name_zh, name_en, aliases, brand, category)
  VALUES (new.id, coalesce(new.name_zh,''), coalesce(new.name_en,''), coalesce(new.aliases,''),
          coalesce(new.brand,''), coalesce(new.category,''));
END;

-- ---------- 条码缓存与溯源 ----------
CREATE TABLE IF NOT EXISTS barcode_products (
  barcode    TEXT PRIMARY KEY,
  food_id    INTEGER REFERENCES foods(id) ON DELETE SET NULL,
  status     TEXT NOT NULL,              -- found | not_found | error | invalid
  provider   TEXT,                       -- openfoodfacts | manual
  raw_json   TEXT,
  fetched_at TEXT NOT NULL DEFAULT (datetime('now')),
  error      TEXT
);

-- ---------- 营养成分表解析留档 ----------
CREATE TABLE IF NOT EXISTS label_scans (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  created_at   TEXT NOT NULL DEFAULT (datetime('now')),
  ocr_text     TEXT NOT NULL,
  basis        TEXT,                     -- per_100g | per_100ml | per_serving
  basis_amount REAL,
  parsed_json  TEXT,
  warnings_json TEXT,
  confidence   REAL,
  food_id      INTEGER REFERENCES foods(id) ON DELETE SET NULL
);

-- ---------- 用户 ----------
CREATE TABLE IF NOT EXISTS users (
  id              INTEGER PRIMARY KEY,
  nickname        TEXT,
  gender          TEXT,                  -- male | female | other
  birthday        TEXT,                  -- yyyy-MM-dd
  height_cm       REAL,
  weight_kg       REAL,
  activity_level  TEXT,                  -- inactive | light | moderate | active | very_active
  goal_type       TEXT,                  -- lose | gain | maintain | build_muscle
  target_weight_kg REAL,
  speed_kg_week   REAL,
  calorie_goal    INTEGER,
  protein_goal_g  REAL,
  fat_goal_g      REAL,
  carb_goal_g     REAL,
  water_goal_ml   INTEGER DEFAULT 2000,
  step_goal       INTEGER DEFAULT 8000,
  display_calories INTEGER DEFAULT 1,
  home_mode       TEXT DEFAULT 'remaining',   -- eaten | remaining
  language        TEXT DEFAULT 'zh-Hans',
  units_json      TEXT DEFAULT '{"weight":"kg","volume":"ml","use12Hour":0}',
  created_at      TEXT NOT NULL DEFAULT (datetime('now'))
);

-- ---------- 饮食记录（营养快照） ----------
CREATE TABLE IF NOT EXISTS food_entries (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id     INTEGER NOT NULL DEFAULT 1 REFERENCES users(id),
  date        TEXT NOT NULL,             -- yyyy-MM-dd
  meal        TEXT NOT NULL,             -- breakfast | lunch | dinner | snack | supper
  food_id     INTEGER REFERENCES foods(id) ON DELETE SET NULL,
  name        TEXT NOT NULL,
  quantity_g  REAL NOT NULL,
  quantity_label TEXT,                    -- '1 碗' / '350ml'
  kcal        REAL NOT NULL,
  protein_g   REAL DEFAULT 0,
  fat_g       REAL DEFAULT 0,
  carb_g      REAL DEFAULT 0,
  fiber_g     REAL DEFAULT 0,
  sugar_g     REAL DEFAULT 0,
  sodium_mg   REAL DEFAULT 0,
  source      TEXT NOT NULL DEFAULT 'manual',  -- barcode | label | search | agent | manual
  photo_url   TEXT,
  note        TEXT,
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_entries_date ON food_entries(date);
CREATE INDEX IF NOT EXISTS idx_entries_meal ON food_entries(date, meal);

-- ---------- 体重 / 饮水 ----------
CREATE TABLE IF NOT EXISTS weight_entries (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  date      TEXT NOT NULL,
  weight_kg REAL NOT NULL,
  body_fat_pct REAL,
  source    TEXT DEFAULT 'manual',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_weight_date ON weight_entries(date);

CREATE TABLE IF NOT EXISTS water_entries (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  date      TEXT NOT NULL,
  ml        INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_water_date ON water_entries(date);

-- ---------- 动作库 ----------
CREATE TABLE IF NOT EXISTS muscles (
  id      TEXT PRIMARY KEY,              -- mus_gluteus_maximus
  name_zh TEXT,
  name_en TEXT
);

CREATE TABLE IF NOT EXISTS equipments (
  id      TEXT PRIMARY KEY,              -- eq_smith_machine
  name_zh TEXT,
  name_en TEXT
);

CREATE TABLE IF NOT EXISTS body_parts (
  id      TEXT PRIMARY KEY,              -- bp_legs
  name_zh TEXT,
  name_en TEXT
);

CREATE TABLE IF NOT EXISTS exercises (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  external_id    TEXT UNIQUE,            -- 来源 uuid
  name_zh        TEXT NOT NULL,
  name_en        TEXT,
  aliases        TEXT,
  difficulty     TEXT,                   -- beginner | intermediate | advanced
  training_type  TEXT,                   -- strength | cardio | ...
  primary_muscles TEXT,                  -- ';' 分隔 id
  secondary_muscles TEXT,
  equipment      TEXT,
  body_parts     TEXT,
  image_url      TEXT,
  instructions   TEXT,
  -- 开源动作库（hasaneyldrm/exercises-dataset）接入后的字段
  source         TEXT NOT NULL DEFAULT 'orea',   -- orea | gymvisual
  dataset_id     TEXT,
  gif_url        TEXT,
  image_url_female TEXT,
  gif_url_female   TEXT,
  instructions_zh TEXT,
  instruction_steps_zh TEXT,
  media_kind     TEXT,                            -- neutral | male | female
  equipment_label TEXT,
  attribution    TEXT,
  created_at     TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_ex_difficulty ON exercises(difficulty);
CREATE INDEX IF NOT EXISTS idx_ex_equipment  ON exercises(equipment);
-- idx_ex_source / idx_ex_dataset 在 migrate-light.ts 里建（要先 ALTER 加列）

CREATE VIRTUAL TABLE IF NOT EXISTS exercises_fts USING fts5(
  name_zh, name_en, aliases,
  tokenize = 'trigram'
);

CREATE TRIGGER IF NOT EXISTS ex_fts_ai AFTER INSERT ON exercises BEGIN
  INSERT INTO exercises_fts(rowid, name_zh, name_en, aliases)
  VALUES (new.id, coalesce(new.name_zh,''), coalesce(new.name_en,''), coalesce(new.aliases,''));
END;
CREATE TRIGGER IF NOT EXISTS ex_fts_ad AFTER DELETE ON exercises BEGIN
  DELETE FROM exercises_fts WHERE rowid = old.id;
END;
CREATE TRIGGER IF NOT EXISTS ex_fts_au AFTER UPDATE ON exercises BEGIN
  DELETE FROM exercises_fts WHERE rowid = old.id;
  INSERT INTO exercises_fts(rowid, name_zh, name_en, aliases)
  VALUES (new.id, coalesce(new.name_zh,''), coalesce(new.name_en,''), coalesce(new.aliases,''));
END;

-- ---------- 运动项目目录 + 运动记录 ----------
CREATE TABLE IF NOT EXISTS activity_types (
  id       TEXT PRIMARY KEY,
  name     TEXT NOT NULL,
  category TEXT NOT NULL,          -- cardio | gym | outdoor | other
  icon     TEXT,
  color    TEXT,
  met      REAL
);

CREATE TABLE IF NOT EXISTS activities (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  date         TEXT NOT NULL,
  type_id      TEXT NOT NULL REFERENCES activity_types(id),
  name         TEXT NOT NULL,
  category     TEXT NOT NULL,
  kcal         REAL DEFAULT 0,
  distance_km  REAL,
  duration_sec INTEGER DEFAULT 0,
  start_time   TEXT,
  end_time     TEXT,
  note         TEXT,
  created_at   TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_activities_date ON activities(date);
CREATE INDEX IF NOT EXISTS idx_activities_type ON activities(type_id);

-- ---------- 训练计划 / 训练记录 ----------
CREATE TABLE IF NOT EXISTS workout_plans (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  name       TEXT NOT NULL,
  status     TEXT NOT NULL DEFAULT 'active',   -- active | paused | ended
  cycle_type TEXT NOT NULL DEFAULT 'weekly',   -- weekly | cycle
  days_json  TEXT NOT NULL,                    -- [{dayIndex, kind, title, exercises:[{exerciseId,name,sets,reps,restSec}]}]
  goal       TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS workout_sessions (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  date       TEXT NOT NULL,
  plan_id    INTEGER REFERENCES workout_plans(id) ON DELETE SET NULL,
  day_index  INTEGER,
  title      TEXT,
  started_at TEXT NOT NULL,
  ended_at   TEXT,
  intensity  INTEGER,                          -- 1..5
  volume_kg  REAL DEFAULT 0,
  sets_json  TEXT,                             -- [{exerciseId,exerciseName,setIndex,weightKg,reps,done}]
  notes      TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_sessions_date ON workout_sessions(date);

-- ---------- AI 周报 ----------
CREATE TABLE IF NOT EXISTS weekly_reports (
  week_start   TEXT PRIMARY KEY,        -- 周一 yyyy-MM-dd
  status       TEXT NOT NULL,           -- pending | ready | insufficient
  days_logged  INTEGER,
  foods_logged INTEGER,
  headline     TEXT,
  body         TEXT,
  tip          TEXT,
  stats_json   TEXT,
  generated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- ---------- Agent 运行日志（可观测性，也是作品集的证据） ----------
CREATE TABLE IF NOT EXISTS agent_turns (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  created_at  TEXT NOT NULL DEFAULT (datetime('now')),
  transcript  TEXT NOT NULL,
  intent      TEXT,
  engine      TEXT,                     -- rules | llm
  latency_ms  INTEGER,
  payload_json TEXT,
  result_json TEXT,
  committed   INTEGER DEFAULT 0
);

-- ---------- 设置键值 ----------
CREATE TABLE IF NOT EXISTS app_settings (
  key   TEXT PRIMARY KEY,
  value TEXT
);

-- ---------- 视图：每日营养合计 ----------
CREATE VIEW IF NOT EXISTS v_daily_nutrition AS
SELECT
  user_id,
  date,
  round(sum(kcal), 1)      AS kcal,
  round(sum(protein_g), 1) AS protein_g,
  round(sum(fat_g), 1)     AS fat_g,
  round(sum(carb_g), 1)    AS carb_g,
  round(sum(fiber_g), 1)   AS fiber_g,
  round(sum(sugar_g), 1)   AS sugar_g,
  round(sum(sodium_mg), 0) AS sodium_mg,
  count(*)                 AS entries
FROM food_entries
GROUP BY user_id, date;

PRAGMA user_version = 1;
