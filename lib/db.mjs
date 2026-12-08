import fs from 'node:fs';
import path from 'node:path';
import mysql from 'mysql2/promise';

export function loadEnvFile() {
  if (process.env.DATABASE_URL) {
    return;
  }
  const envPath = path.join(process.cwd(), '.env');
  if (!fs.existsSync(envPath)) {
    return;
  }
  const content = fs.readFileSync(envPath, 'utf8');
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim();
    let val = line.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (!(key in process.env)) {
      process.env[key] = val;
    }
  }
}

export function getPool() {
  if (globalThis.__etPool) {
    return globalThis.__etPool;
  }
  loadEnvFile();
  const urlStr = process.env.DATABASE_URL;
  if (!urlStr) {
    throw new Error('DATABASE_URL is not set.');
  }
  const parsed = new URL(urlStr);
  const pool = mysql.createPool({
    host: parsed.hostname,
    port: Number(parsed.port || 3306),
    user: decodeURIComponent(parsed.username),
    password: decodeURIComponent(parsed.password),
    database: parsed.pathname.replace(/^\//, ''),
    waitForConnections: true,
    connectionLimit: 10,
    charset: 'utf8mb4'
  });
  globalThis.__etPool = pool;
  return pool;
}

export async function ensureSchema(poolArg) {
  const pool = poolArg || getPool();
  if (globalThis.__etSchemaPromise && !poolArg) {
    return globalThis.__etSchemaPromise;
  }

  const run = (async () => {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS et_user (
        id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
        username VARCHAR(64) NOT NULL,
        display_name VARCHAR(80) NOT NULL,
        password_hash VARCHAR(255) NOT NULL,
        monthly_budget_paise BIGINT UNSIGNED NOT NULL DEFAULT 1200000,
        created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        UNIQUE KEY uq_et_user_username (username)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS et_session (
        token_hash CHAR(64) NOT NULL PRIMARY KEY,
        user_id INT UNSIGNED NOT NULL,
        expires_at DATETIME NOT NULL,
        created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        KEY idx_et_session_user (user_id),
        CONSTRAINT fk_et_session_user FOREIGN KEY (user_id) REFERENCES et_user(id) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS et_account (
        user_id INT UNSIGNED NOT NULL,
        id VARCHAR(64) NOT NULL,
        name VARCHAR(48) NOT NULL,
        account_type VARCHAR(16) NOT NULL,
        opening_paise BIGINT NOT NULL DEFAULT 0,
        created_at_ms BIGINT NOT NULL,
        PRIMARY KEY (user_id, id),
        CONSTRAINT fk_et_account_user FOREIGN KEY (user_id) REFERENCES et_user(id) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS et_expense (
        user_id INT UNSIGNED NOT NULL,
        id VARCHAR(64) NOT NULL,
        tx_type VARCHAR(16) NOT NULL DEFAULT 'expense',
        expense_date CHAR(10) NOT NULL,
        category VARCHAR(32) NOT NULL,
        account_id VARCHAR(64) NOT NULL DEFAULT 'acc_upi',
        to_account_id VARCHAR(64) NULL DEFAULT NULL,
        mode VARCHAR(16) NOT NULL,
        note VARCHAR(120) NOT NULL,
        amount_paise BIGINT UNSIGNED NOT NULL,
        is_sample TINYINT(1) NOT NULL DEFAULT 0,
        recurring_id VARCHAR(64) NULL DEFAULT NULL,
        created_at_ms BIGINT NOT NULL,
        PRIMARY KEY (user_id, id),
        KEY idx_et_expense_user_date (user_id, expense_date, created_at_ms),
        CONSTRAINT fk_et_expense_user FOREIGN KEY (user_id) REFERENCES et_user(id) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);

    const [cols] = await pool.query('SHOW COLUMNS FROM et_expense');
    const colNames = new Set(cols.map((c) => c.Field));
    if (!colNames.has('tx_type')) {
      await pool.query("ALTER TABLE et_expense ADD COLUMN tx_type VARCHAR(16) NOT NULL DEFAULT 'expense' AFTER id");
    }
    if (!colNames.has('account_id')) {
      await pool.query("ALTER TABLE et_expense ADD COLUMN account_id VARCHAR(64) NOT NULL DEFAULT 'acc_upi' AFTER category");
    }
    if (!colNames.has('to_account_id')) {
      await pool.query('ALTER TABLE et_expense ADD COLUMN to_account_id VARCHAR(64) NULL DEFAULT NULL AFTER account_id');
    }
    if (!colNames.has('recurring_id')) {
      await pool.query('ALTER TABLE et_expense ADD COLUMN recurring_id VARCHAR(64) NULL DEFAULT NULL AFTER is_sample');
    }

    await pool.query(`
      CREATE TABLE IF NOT EXISTS et_category_budget (
        user_id INT UNSIGNED NOT NULL,
        category VARCHAR(32) NOT NULL,
        limit_paise BIGINT UNSIGNED NOT NULL,
        PRIMARY KEY (user_id, category),
        CONSTRAINT fk_et_cat_budget_user FOREIGN KEY (user_id) REFERENCES et_user(id) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS et_recurring (
        user_id INT UNSIGNED NOT NULL,
        id VARCHAR(64) NOT NULL,
        tx_type VARCHAR(16) NOT NULL DEFAULT 'expense',
        category VARCHAR(32) NOT NULL,
        account_id VARCHAR(64) NOT NULL,
        note VARCHAR(120) NOT NULL,
        amount_paise BIGINT UNSIGNED NOT NULL,
        frequency VARCHAR(16) NOT NULL DEFAULT 'monthly',
        next_date CHAR(10) NOT NULL,
        anchor_day TINYINT UNSIGNED NOT NULL DEFAULT 1,
        active TINYINT(1) NOT NULL DEFAULT 1,
        created_at_ms BIGINT NOT NULL,
        PRIMARY KEY (user_id, id),
        KEY idx_et_recurring_due (user_id, active, next_date),
        CONSTRAINT fk_et_recurring_user FOREIGN KEY (user_id) REFERENCES et_user(id) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);
  })();

  if (!poolArg) {
    globalThis.__etSchemaPromise = run.catch((err) => {
      globalThis.__etSchemaPromise = null;
      throw err;
    });
  }
  return run;
}

export async function getReadyPool() {
  const pool = getPool();
  await ensureSchema();
  return pool;
}
