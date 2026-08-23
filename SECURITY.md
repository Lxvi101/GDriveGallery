# Security Policy

## Reporting a Vulnerability

If you discover a security vulnerability in GDrive Gallery, **please do not
file a public GitHub issue**. Instead, use GitHub's
[private vulnerability reporting](https://github.com/Lxvi101/gdrive-gallery/security/advisories/new)
so the issue can be triaged and patched before disclosure.

We aim to acknowledge reports within **72 hours** and ship a fix or
mitigation within **14 days** for high-severity issues.

When reporting, please include:

- A description of the vulnerability and the impact
- Steps to reproduce (or a proof-of-concept)
- The affected version (commit SHA or release tag)
- Your environment (OS, Bun / Node version, browser if relevant)

If you'd like credit, let us know how to attribute you in the changelog.

## Supported Versions

Until v1.0, only the latest commit on `main` is supported. After v1.0
we'll support the most recent two minor releases.

## Threat Model

GDrive Gallery is designed to run on a single user's own machine, talking
to their own Google Drive over OAuth. The threat model assumes:

- The user controls the host machine and trusts other local processes.
- The Google OAuth credentials are kept secret (not committed to git, not
  shared).
- Network traffic between the user's machine and Google APIs is HTTPS.

What we explicitly do NOT defend against:

- Other processes on the same machine reading `~/.gdrive-gallery/`
  (we set file mode `0600` on credential files but the OS-level threat
  is out of scope).
- Browser extensions on the same origin.
- A user choosing to deploy this to a public URL without enabling
  `APP_PASSWORD` or adding a stronger auth layer in front.

## Hardening Guidelines

If you deploy GDrive Gallery beyond `localhost`:

1. **Always run behind HTTPS** with a valid certificate.
2. **Enable an auth layer.** For a single-user deployment, set a long random
   `APP_PASSWORD` to enable the built-in HTTP Basic Auth gate. For stronger
   access control, use an OAuth proxy, authenticated reverse proxy, or private
   tailnet instead.
3. **Restrict outbound traffic** to `*.googleapis.com` and
   `*.googleusercontent.com` if your environment supports egress filtering.
4. **Set `NODE_ENV=production`** so the rotating file logger is used
   (otherwise pretty-printed logs go to stdout only).

## Cryptography

Persisted refresh tokens are encrypted at rest with AES-256-GCM. The key
is derived from `GOOGLE_CLIENT_SECRET` plus a per-install random salt
(`~/.gdrive-gallery/credentials.salt`, mode `0600`) via `scryptSync`.
Rotating the OAuth client secret invalidates persisted credentials.
