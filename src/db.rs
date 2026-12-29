//! SQLite storage: schema, connection pool, and the handful of queries that every
//! module shares.
//!
//! ## Why SQLite and not Postgres
//!
//! The brief asks for something that can be carried to another machine and run as a
//! server. SQLite is a single file, needs no service, and with WAL enabled it handles
//! the concurrency this app actually has: many readers, writes serialised at a few
//! hundred per second. That is well past what a class or a school produces. Postgres
//! would add an install step to every deployment and buy nothing at this size.
//!
//! ## Privacy note baked into the schema
//!
//! No table stores an IP address. Identity is a self-generated device id plus an
//! optional username. See `auth.rs` for why.

use r2d2::Pool;
use r2d2_sqlite::SqliteConnectionManager;
use rusqlite::params;
use std::path::Path;

pub type DbPool = Pool<SqliteConnectionManager>;

pub fn init(path: &Path) -> anyhow::Result<DbPool> {
    if let Some(dir) = path.parent() {
        std::fs::create_dir_all(dir)?;
    }
    let manager = SqliteConnectionManager::file(path).with_init(|c| {
        // WAL lets readers run while a writer holds the lock, which is exactly the
        // pattern this server has. busy_timeout stops a concurrent write from
        // returning SQLITE_BUSY to a user mid-answer.
        c.execute_batch(
            "PRAGMA journal_mode = WAL;
             PRAGMA synchronous = NORMAL;
             PRAGMA busy_timeout = 5000;
             PRAGMA foreign_keys = ON;
             PRAGMA temp_store = MEMORY;",
        )
    });
    let pool = Pool::builder().max_size(16).build(manager)?;
    migrate(&pool)?;
    Ok(pool)
}

fn migrate(pool: &DbPool) -> anyhow::Result<()> {
    let conn = pool.get()?;
    conn.execute_batch(
        r#"
        CREATE TABLE IF NOT EXISTS users (
            id            TEXT PRIMARY KEY,
            username      TEXT UNIQUE NOT NULL,
            pass_hash     TEXT NOT NULL,
            display_name  TEXT NOT NULL,
            avatar        TEXT NOT NULL DEFAULT 'owl',
            role          TEXT NOT NULL DEFAULT 'student',
            created_at    TEXT NOT NULL,
            last_seen     TEXT NOT NULL,
            banned        INTEGER NOT NULL DEFAULT 0,
            ban_reason    TEXT
        );

        -- One row per browser. No IP, no geo, no fingerprint beyond what the client
        -- volunteers. This is the "cheap login" the brief asks for.
        CREATE TABLE IF NOT EXISTS devices (
            device_id   TEXT PRIMARY KEY,
            user_id     TEXT REFERENCES users(id) ON DELETE CASCADE,
            created_at  TEXT NOT NULL,
            last_seen   TEXT NOT NULL,
            trust       REAL NOT NULL DEFAULT 1.0
        );

        CREATE TABLE IF NOT EXISTS sessions (
            token       TEXT PRIMARY KEY,
            user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            device_id   TEXT NOT NULL,
            created_at  TEXT NOT NULL,
            expires_at  TEXT NOT NULL
        );

        -- Every graded answer, kept so mastery can be recomputed and so the admin
        -- dashboard can show real activity rather than a guess.
        CREATE TABLE IF NOT EXISTS attempts (
            id          INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            question_id TEXT NOT NULL,
            subject     TEXT NOT NULL,
            correct     INTEGER NOT NULL,
            seconds     REAL NOT NULL,
            suspicion   REAL NOT NULL DEFAULT 0,
            created_at  TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_attempts_user ON attempts(user_id, created_at);

        -- Aggregate per user per subject. `mastery` is the published number; `raw`
        -- is what the answers earned before the integrity cap was applied.
        CREATE TABLE IF NOT EXISTS mastery (
            user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            subject     TEXT NOT NULL,
            raw         REAL NOT NULL DEFAULT 0,
            cap         REAL NOT NULL DEFAULT 100,
            points      INTEGER NOT NULL DEFAULT 0,
            streak      INTEGER NOT NULL DEFAULT 0,
            updated_at  TEXT NOT NULL,
            PRIMARY KEY (user_id, subject)
        );

        -- Point ledger. Every award is written here so the leaderboard is auditable
        -- and a suspicious burst can be traced to the event that produced it.
        -- `points` is REAL because a completion is worth 0.2. SQLite would have stored a
        -- fractional value in an INTEGER-affinity column anyway (measured), but declaring
        -- REAL stops anyone "correcting" it back and rounding the ledger to zero.
        CREATE TABLE IF NOT EXISTS point_events (
            id          INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            kind        TEXT NOT NULL,
            points      REAL NOT NULL,
            note        TEXT,
            created_at  TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_points_user ON point_events(user_id, created_at);

        -- Daily events the operator schedules; one row per day per slot.
        CREATE TABLE IF NOT EXISTS daily_events (
            id          TEXT PRIMARY KEY,
            day         TEXT NOT NULL,
            title       TEXT NOT NULL,
            body        TEXT NOT NULL,
            subject     TEXT,
            bonus       INTEGER NOT NULL DEFAULT 0,
            starts_at   TEXT NOT NULL,
            ends_at     TEXT NOT NULL,
            created_at  TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_events_day ON daily_events(day);

        -- Proctoring signals, one row per exam session.
        CREATE TABLE IF NOT EXISTS proctor_signals (
            id          INTEGER PRIMARY KEY AUTOINCREMENT,
            session_id  TEXT NOT NULL,
            user_id     TEXT NOT NULL,
            kind        TEXT NOT NULL,
            weight      REAL NOT NULL,
            detail      TEXT,
            created_at  TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_proctor_session ON proctor_signals(session_id);

        -- Site-wide state the admin flips: maintenance mode, banner, exam lock.
        CREATE TABLE IF NOT EXISTS settings (
            key   TEXT PRIMARY KEY,
            value TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS announcements (
            id         TEXT PRIMARY KEY,
            kind       TEXT NOT NULL,
            title      TEXT NOT NULL,
            body       TEXT NOT NULL,
            severity   TEXT NOT NULL DEFAULT 'info',
            active     INTEGER NOT NULL DEFAULT 1,
            created_at TEXT NOT NULL,
            expires_at TEXT
        );

        -- Timed sprints. One row per finished run; the board ranks each user's best.
        CREATE TABLE IF NOT EXISTS sprints (
            id          INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            subject     TEXT NOT NULL,
            score       INTEGER NOT NULL,
            correct     INTEGER NOT NULL,
            total       INTEGER NOT NULL,
            elapsed     INTEGER NOT NULL,
            created_at  TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_sprints_user ON sprints(user_id, created_at);
        CREATE INDEX IF NOT EXISTS idx_sprints_score ON sprints(score DESC);

        -- Papers a user has sat, so score history survives a reload.
        -- `subject` and `ai_detected` are denormalised on purpose: the unlock query runs on
        -- every paper list request and must not join back to a paper table that lives in
        -- memory rather than in SQLite.
        CREATE TABLE IF NOT EXISTS paper_runs (
            id          INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            paper_id    TEXT NOT NULL,
            subject     TEXT NOT NULL DEFAULT '',
            score       REAL NOT NULL,
            max_score   REAL NOT NULL,
            correct     INTEGER NOT NULL,
            total       INTEGER NOT NULL,
            elapsed     INTEGER NOT NULL,
            ai_detected INTEGER NOT NULL DEFAULT 0,
            created_at  TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_paper_runs_user ON paper_runs(user_id, created_at);
        CREATE INDEX IF NOT EXISTS idx_paper_runs_subject ON paper_runs(user_id, subject);

        -- basic / advanced, written from data/exam.json at build time.
        CREATE TABLE IF NOT EXISTS paper_tiers (
            paper_id TEXT PRIMARY KEY,
            tier     TEXT NOT NULL
        );

        -- One row per lesson a learner has opened. `topic` is the bank's chapter string.
        CREATE TABLE IF NOT EXISTS lessons (
            user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            subject    TEXT NOT NULL,
            topic      TEXT NOT NULL,
            opened_at  TEXT NOT NULL,
            done_at    TEXT,
            PRIMARY KEY (user_id, subject, topic)
        );

        INSERT OR IGNORE INTO settings(key, value) VALUES
            ('maintenance', '0'),
            ('maintenance_title', 'Đang bảo trì'),
            ('maintenance_body', 'Hệ thống đang nâng cấp. Vui lòng quay lại sau ít phút.'),
            ('registration_open', '1'),
            ('integrity_cap', '45');
        "#,
    )?;
    Ok(())
}

pub fn setting(pool: &DbPool, key: &str) -> String {
    pool.get()
        .ok()
        .and_then(|c| {
            c.query_row("SELECT value FROM settings WHERE key = ?1", params![key],
                        |r| r.get::<_, String>(0)).ok()
        })
        .unwrap_or_default()
}

pub fn set_setting(pool: &DbPool, key: &str, value: &str) -> anyhow::Result<()> {
    let conn = pool.get()?;
    conn.execute(
        "INSERT INTO settings(key, value) VALUES (?1, ?2)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value",
        params![key, value],
    )?;
    Ok(())
}
