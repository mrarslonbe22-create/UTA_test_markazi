import fs from 'node:fs';
import { config } from './config.js';

// Serverda PostgreSQL (DATABASE_URL), kompyuterda o'rnatishsiz ishlaydigan PGlite. SQL bir xil.
let run, transaction, close, execMany;

if (config.databaseUrl) {
  const { default: pg } = await import('pg');
  pg.types.setTypeParser(20, Number);
  pg.types.setTypeParser(1700, Number);
  const url = new URL(config.databaseUrl);
  const local = ['localhost', '127.0.0.1'].includes(url.hostname);
  const noSsl = url.searchParams.get('sslmode') === 'disable';
  url.searchParams.delete('sslmode'); url.searchParams.delete('channel_binding');
  const pool = new pg.Pool({
    connectionString: url.toString(),
    max: 6, idleTimeoutMillis: 30_000, connectionTimeoutMillis: 15_000, keepAlive: true,
    // Supabase o'z sertifikat markazidan foydalanadi, shuning uchun u yerda faqat shifrlash yoqiladi
    ssl: local || noSsl ? false : { rejectUnauthorized: !/supabase\.(com|co)$/.test(url.hostname) }
  });
  pool.on('error', (e) => console.error('Baza ulanishi uzildi:', e.message));
  run = (sql, p) => pool.query(sql, p);
  execMany = (sql) => pool.query(sql);
  transaction = async (fn) => {
    const c = await pool.connect();
    try {
      await c.query('BEGIN');
      const out = await fn((sql, p) => c.query(sql, p).then((r) => r.rows));
      await c.query('COMMIT');
      return out;
    } catch (e) { await c.query('ROLLBACK').catch(() => {}); throw e; } finally { c.release(); }
  };
  close = () => pool.end();
} else {
  const { PGlite } = await import('@electric-sql/pglite');
  const mem = config.dataDir === 'memory';
  if (!mem) fs.mkdirSync(config.dataDir, { recursive: true });
  const lite = await PGlite.create(mem ? undefined : config.dataDir, { parsers: { 1700: Number } });
  run = (sql, p) => lite.query(sql, p);
  execMany = (sql) => lite.exec(sql);
  transaction = (fn) => lite.transaction((t) => fn((sql, p) => t.query(sql, p).then((r) => r.rows)));
  close = () => lite.close();
}

export const q = async (sql, params) => (await run(sql, params)).rows;
export const one = async (sql, params) => (await run(sql, params)).rows[0] || null;
export const tx = (fn) => transaction((query) => fn(query, async (s, p) => (await query(s, p))[0] || null));
export const closeDb = () => close();
export const J = (v) => JSON.stringify(v);

const TABLES = {
  users: `
    id serial PRIMARY KEY,
    nick text NOT NULL,
    nick_key text NOT NULL UNIQUE,
    full_name text NOT NULL,
    password_hash text NOT NULL,
    role text NOT NULL DEFAULT 'student' CHECK (role IN ('student','teacher','owner')),
    telegram_id bigint UNIQUE,
    tg_username text,
    avatar_id int,
    student_until timestamptz,
    teacher_until timestamptz,
    credits int NOT NULL DEFAULT 0 CHECK (credits >= 0),
    perms jsonb NOT NULL DEFAULT '{"manual":true,"ai":true,"paid":true,"materials":true}',
    blocked boolean NOT NULL DEFAULT false,
    remember boolean NOT NULL DEFAULT true,
    reminded text NOT NULL DEFAULT '',
    created_at timestamptz NOT NULL DEFAULT now(),
    last_seen timestamptz NOT NULL DEFAULT now()`,
  sessions: `
    token_hash text PRIMARY KEY,
    user_id int NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    tg_id bigint,
    created_at timestamptz NOT NULL DEFAULT now(),
    last_used timestamptz NOT NULL DEFAULT now()`,
  tg_users: `
    telegram_id bigint PRIMARY KEY,
    first_name text, username text,
    active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now()`,
  channels: `
    id serial PRIMARY KEY,
    chat_id text NOT NULL UNIQUE,
    title text NOT NULL,
    url text NOT NULL,
    active boolean NOT NULL DEFAULT true,
    error text,
    created_at timestamptz NOT NULL DEFAULT now()`,
  subjects: `
    id serial PRIMARY KEY,
    slug text NOT NULL UNIQUE,
    name text NOT NULL,
    glyph text NOT NULL,
    sort int NOT NULL DEFAULT 0`,
  files: `
    id serial PRIMARY KEY,
    owner_id int REFERENCES users(id) ON DELETE SET NULL,
    mime text NOT NULL, name text NOT NULL DEFAULT '', size int NOT NULL DEFAULT 0,
    data bytea, tg_file_id text,
    created_at timestamptz NOT NULL DEFAULT now()`,
  tests: `
    id serial PRIMARY KEY,
    subject_id int NOT NULL REFERENCES subjects(id),
    author_id int NOT NULL REFERENCES users(id),
    title text NOT NULL,
    note text NOT NULL DEFAULT '',
    level text NOT NULL DEFAULT 'medium' CHECK (level IN ('easy','medium','hard')),
    is_paid boolean NOT NULL DEFAULT false,
    time_limit int NOT NULL DEFAULT 0,
    feedback text NOT NULL DEFAULT 'end' CHECK (feedback IN ('each','end','none')),
    attempts_limit int NOT NULL DEFAULT 0,
    shuffle boolean NOT NULL DEFAULT true,
    status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','pending','published','archived')),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()`,
  questions: `
    id serial PRIMARY KEY,
    test_id int NOT NULL REFERENCES tests(id) ON DELETE CASCADE,
    pos int NOT NULL DEFAULT 0,
    kind text NOT NULL DEFAULT 'choice' CHECK (kind IN ('choice','open')),
    text text NOT NULL DEFAULT '',
    image_id int,
    options jsonb NOT NULL DEFAULT '[]',
    correct int NOT NULL DEFAULT 0,
    answers jsonb NOT NULL DEFAULT '[]',
    explanation text NOT NULL DEFAULT '',
    explanation_image_id int,
    removed boolean NOT NULL DEFAULT false`,
  attempts: `
    id serial PRIMARY KEY,
    user_id int NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    test_id int NOT NULL REFERENCES tests(id),
    plan jsonb NOT NULL,
    answers jsonb NOT NULL DEFAULT '{}',
    access text NOT NULL DEFAULT 'free',
    started_at timestamptz NOT NULL DEFAULT now(),
    deadline timestamptz,
    finished_at timestamptz,
    seconds int NOT NULL DEFAULT 0,
    correct int NOT NULL DEFAULT 0,
    total int NOT NULL DEFAULT 0,
    percent int NOT NULL DEFAULT 0,
    ranked boolean NOT NULL DEFAULT false`,
  promo_codes: `
    id serial PRIMARY KEY,
    code text NOT NULL UNIQUE,
    target text NOT NULL DEFAULT 'student' CHECK (target IN ('student','teacher')),
    kind text NOT NULL DEFAULT 'days' CHECK (kind IN ('days','once')),
    days int NOT NULL DEFAULT 30,
    credits int NOT NULL DEFAULT 0,
    max_uses int NOT NULL DEFAULT 1,
    used int NOT NULL DEFAULT 0,
    note text NOT NULL DEFAULT '',
    active boolean NOT NULL DEFAULT true,
    expires_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now()`,
  promo_uses: `
    code_id int NOT NULL REFERENCES promo_codes(id) ON DELETE CASCADE,
    user_id int NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    used_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (code_id, user_id)`,
  sub_log: `
    id serial PRIMARY KEY,
    user_id int NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    by_id int REFERENCES users(id) ON DELETE SET NULL,
    target text NOT NULL,
    action text NOT NULL,
    amount int NOT NULL DEFAULT 0,
    note text NOT NULL DEFAULT '',
    created_at timestamptz NOT NULL DEFAULT now()`,
  materials: `
    id serial PRIMARY KEY,
    subject_id int NOT NULL REFERENCES subjects(id),
    author_id int NOT NULL REFERENCES users(id),
    kind text NOT NULL CHECK (kind IN ('video','book','image')),
    title text NOT NULL,
    note text NOT NULL DEFAULT '',
    youtube text,
    file_id int REFERENCES files(id) ON DELETE SET NULL,
    is_paid boolean NOT NULL DEFAULT false,
    created_at timestamptz NOT NULL DEFAULT now()`,
  ai_keys: `
    id serial PRIMARY KEY,
    user_id int NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    provider text NOT NULL,
    key_enc text NOT NULL,
    tail text NOT NULL,
    model text NOT NULL,
    models jsonb NOT NULL DEFAULT '[]',
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (user_id, provider)`,
  ai_jobs: `
    id serial PRIMARY KEY,
    user_id int NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    status text NOT NULL DEFAULT 'running',
    step text NOT NULL DEFAULT '',
    result jsonb,
    error text,
    created_at timestamptz NOT NULL DEFAULT now()`,
  reports: `
    id serial PRIMARY KEY,
    question_id int NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
    user_id int NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    text text NOT NULL,
    done boolean NOT NULL DEFAULT false,
    created_at timestamptz NOT NULL DEFAULT now()`,
  settings: `key text PRIMARY KEY, value jsonb NOT NULL`
};
export const TABLE_NAMES = Object.keys(TABLES);

const INDEXES = [
  'CREATE INDEX IF NOT EXISTS i_sessions_user ON sessions(user_id)',
  'CREATE INDEX IF NOT EXISTS i_tests_list ON tests(status, subject_id, created_at DESC)',
  'CREATE INDEX IF NOT EXISTS i_tests_author ON tests(author_id)',
  'CREATE INDEX IF NOT EXISTS i_questions_test ON questions(test_id, pos)',
  'CREATE INDEX IF NOT EXISTS i_attempts_user ON attempts(user_id, finished_at)',
  'CREATE INDEX IF NOT EXISTS i_attempts_test ON attempts(test_id, finished_at)',
  'CREATE INDEX IF NOT EXISTS i_attempts_rank ON attempts(finished_at) WHERE ranked',
  // Bitta testni bir vaqtda ikki marta boshlab bo'lmaydi
  'CREATE UNIQUE INDEX IF NOT EXISTS i_attempts_open ON attempts(user_id, test_id) WHERE finished_at IS NULL',
  'CREATE INDEX IF NOT EXISTS i_materials ON materials(subject_id, kind)',
  'CREATE INDEX IF NOT EXISTS i_sublog_user ON sub_log(user_id, created_at DESC)'
];

export async function migrate() {
  const sql = [
    ...Object.entries(TABLES).map(([n, cols]) => `CREATE TABLE IF NOT EXISTS ${n} (${cols})`),
    ...INDEXES,
    // Supabase kabi xizmatlarda jadvallar ochiq API orqali ko'rinib qolmasin
    ...TABLE_NAMES.map((n) => `ALTER TABLE ${n} ENABLE ROW LEVEL SECURITY`)
  ];
  await execMany(sql.join(';\n'));
}

/* ---------- Sozlamalar ---------- */
export const DEFAULTS = {
  contact: config.ownerTg,
  announcement: '',
  moderation: false,
  auto_backup: true,
  teacher_perms: { manual: true, ai: true, paid: true, materials: true },
  tariffs: [
    { name: "O'quvchi, 1 oy", target: 'student', price: "narxini adminda so'rang", note: "Barcha pullik test va darsliklar 30 kun ochiq" },
    { name: 'Bir martalik test', target: 'student', price: "narxini adminda so'rang", note: 'Bitta pullik testni bir marta yechish' },
    { name: "O'qituvchi, 1 oy", target: 'teacher', price: "narxini adminda so'rang", note: "Test tuzish, AI va darslik joylash 30 kun" }
  ]
};
let cache = null;
export async function settings() {
  if (cache) return cache;
  const out = { ...DEFAULTS };
  for (const r of await q('SELECT key, value FROM settings')) if (r.key in DEFAULTS) out[r.key] = r.value;
  return (cache = out);
}
export async function setSetting(key, value) {
  await q('INSERT INTO settings(key,value) VALUES($1,$2) ON CONFLICT(key) DO UPDATE SET value=excluded.value', [key, J(value)]);
  cache = null;
}
export const rawSetting = async (key) => (await one('SELECT value FROM settings WHERE key=$1', [key]))?.value;
