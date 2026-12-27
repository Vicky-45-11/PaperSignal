# Security

## Reporting
Please report vulnerabilities privately to the maintainers rather than in a public issue.

## Controls in place
| Area | Control |
|---|---|
| Passwords | Argon2id (argon2-cffi defaults); minimum 8 characters; generic error for wrong email or password |
| Sessions | Signed JWT in an `HttpOnly`, `SameSite=Lax` cookie (`Secure` when `PAPERSIGNAL_COOKIE_SECURE=true`); per-user token version so "sign out everywhere" revokes all sessions |
| CSRF | Double-submit: `ps_csrf` cookie must match the `X-CSRF-Token` header on every state-changing request |
| Secrets | `PAPERSIGNAL_SECRET_KEY` is required (32+ characters) when `PAPERSIGNAL_ENV=production`; the app refuses to start otherwise. No secret is ever sent to the browser; the browser talks to the API only through the same-origin `/api` rewrite |
| Authorisation | Every query is scoped to the owner; other users' resources return 404 (existence is never confirmed). Demo subjects are readable by anyone and writable by no one. Admin routes require the `admin` role |
| Database | PostgreSQL row-level security on every owner-scoped table as defence in depth for other roles |
| Files | Type checked by content, size and page limits, SHA-256 duplicate detection, stored outside the web root with `0600` permissions under per-owner directories; served only through HMAC-signed links that expire after 5 minutes and are bound to the viewer; responses carry `Cache-Control: private, no-store`, `nosniff` and `Content-Security-Policy: sandbox` |
| Parsing | Untrusted documents are parsed in a subprocess with memory, CPU, output-size and wall-clock limits |
| Rate limits | Global per-IP, stricter per-IP auth limit, per-user upload/Copilot/feedback limits. `X-Forwarded-For` is trusted only from `PAPERSIGNAL_TRUSTED_PROXIES` |
| Headers | CSP (`default-src 'self'`, `frame-ancestors 'none'`), `X-Frame-Options: DENY`, `nosniff`, strict referrer policy, permissions policy; HSTS when cookies are secure; `noindex` on the workspace and API |
| Privacy | Admin views mask filenames; error logs exclude document content; full export (ZIP) and hard deletion of documents or account |
| Audit | Security-relevant actions (sign-in, uploads, deletions, admin actions, moderation) are written to `audit_logs` |

## Known limitations
- The rate limiter is in-process. With several API instances, enforce limits at the edge or move the limiter to a shared store.
- `script-src` allows `'unsafe-inline'` (needed by Next.js inline bootstrap and the theme script). A nonce-based CSP would be stronger.
- Email verification and password reset are not implemented yet; they need an email provider.
- No malware scanning of uploads beyond type sniffing and sandboxed parsing.
- No external penetration test has been performed.
