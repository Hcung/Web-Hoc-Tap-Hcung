//! Identity without an identity provider, and without collecting what we do not need.
//!
//! ## What is deliberately absent
//!
//! No IP address is read, logged, or stored anywhere in this server. No user agent
//! string, no geolocation, no fingerprint hash, no cross-site identifier. That is a
//! deliberate constraint, not an oversight: the brief asks for a login that does not
//! harvest data that would create obligations under privacy rules.
//!
//! ## What replaces it
//!
//! A **device id** the browser generates itself and keeps in localStorage. It is a
//! random string, not derived from anything about the machine. On first visit the
//! client posts it and gets a guest account. When the visitor later picks a username
//! and password, the same device id is attached to that account, so progress made
//! before signing up is not lost.
//!
//! A **session token** is random 32 bytes, stored hashed in the database, and sent as
//! an `HttpOnly` cookie. It carries no user data, so interception reveals nothing but
//! a random string.
//!
//! ## Why this is not weaker than an email flow for this app
//!
//! There is nothing behind the login worth stealing: the account holds a display
//! name and a score. Password hashing uses Argon2id at interactive parameters, so a
//! leaked database does not hand over reusable credentials.

use argon2::password_hash::{rand_core::OsRng, PasswordHash, PasswordHasher, PasswordVerifier, SaltString};
use argon2::Argon2;
use axum::extract::FromRequestParts;
use axum::http::{request::Parts, StatusCode};
use rand::RngCore;
use sha2::{Digest, Sha256};


pub const COOKIE: &str = "exam_session";

pub struct Identity {
    pub user_id: String,
    pub username: String,
    pub display_name: String,
    pub role: String,
    pub device_id: String,
}

pub fn hash_password(pw: &str) -> anyhow::Result<String> {
    let salt = SaltString::generate(&mut OsRng);
    Argon2::default()
        .hash_password(pw.as_bytes(), &salt)
        .map(|h| h.to_string())
        .map_err(|e| anyhow::anyhow!("hash: {e}"))
}

pub fn verify_password(pw: &str, hash: &str) -> bool {
    PasswordHash::new(hash)
        .map(|h| Argon2::default().verify_password(pw.as_bytes(), &h).is_ok())
        .unwrap_or(false)
}

/// 32 random bytes, base64url. The raw value goes to the browser; only its digest is
/// stored, so a database reader cannot mint a session.
pub fn new_token() -> String {
    let mut buf = [0u8; 32];
    rand::thread_rng().fill_bytes(&mut buf);
    base64url(&buf)
}

pub fn token_digest(token: &str) -> String {
    let mut h = Sha256::new();
    h.update(token.as_bytes());
    base64url(&h.finalize())
}

pub fn base64url(bytes: &[u8]) -> String {
    use base64::Engine;
    base64::engine::general_purpose::URL_SAFE_NO_PAD.encode(bytes)
}

pub fn new_id() -> String {
    let mut buf = [0u8; 12];
    rand::thread_rng().fill_bytes(&mut buf);
    base64url(&buf)
}

/// Pull the session cookie and resolve it. Any failure is a plain 401 — the client
/// then shows the sign-in panel, which also offers the guest path.
#[axum::async_trait]
impl FromRequestParts<crate::AppState> for Identity {
    type Rejection = (StatusCode, &'static str);

    async fn from_request_parts(
        parts: &mut Parts,
        state: &crate::AppState,
    ) -> Result<Self, Self::Rejection> {
        let token = parts
            .headers
            .get(axum::http::header::COOKIE)
            .and_then(|v| v.to_str().ok())
            .and_then(|raw| {
                raw.split(';')
                    .filter_map(|kv| kv.trim().split_once('='))
                    .find(|(k, _)| *k == COOKIE)
                    .map(|(_, v)| v.to_string())
            })
            .ok_or((StatusCode::UNAUTHORIZED, "no session"))?;

        let digest = token_digest(&token);
        let pool = state.db.clone();
        let row = tokio::task::spawn_blocking(move || -> Option<Identity> {
            let conn = pool.get().ok()?;
            let now = chrono::Utc::now().to_rfc3339();
            conn.query_row(
                "SELECT u.id, u.username, u.display_name, u.role, s.device_id
                 FROM sessions s JOIN users u ON u.id = s.user_id
                 WHERE s.token = ?1 AND s.expires_at > ?2 AND u.banned = 0",
                rusqlite::params![digest, now],
                |r| {
                    Ok(Identity {
                        user_id: r.get(0)?,
                        username: r.get(1)?,
                        display_name: r.get(2)?,
                        role: r.get(3)?,
                        device_id: r.get(4)?,
                    })
                },
            )
            .ok()
        })
        .await
        .ok()
        .flatten();

        row.ok_or((StatusCode::UNAUTHORIZED, "invalid session"))
    }
}

impl Identity {
    pub fn is_admin(&self) -> bool {
        self.role == "admin"
    }
}
