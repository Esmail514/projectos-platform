---
name: cloudflare-security-audit
description: Multi-phase adversarial source-code security auditing skill modeled on cloudflare/security-audit-skill. Covers 6 phases (Reconnaissance, Coverage-Led Hunting against ATTACK-CLASSES, Adversarial Candidate Validation, Findings Classification, Record Verification, and Target-Neutral Remediation).
---

# Cloudflare Security Audit (`cloudflare/security-audit-skill`)

Source Repository: `https://github.com/cloudflare/security-audit-skill`

## 6-Phase Security Audit Methodology

1. **Phase 1 — Reconnaissance**: Map trust boundaries, entry points (API routes, Server Components, SSR/client hydration, filesystem/OS commands, outbound fetches), authentication/session resolvers, RBAC/ABAC checks, and sensitive data stores.
2. **Phase 2 — Coverage-Led Hunting (`ATTACK-CLASSES`)**:
   - **Injection (Direct & Indirect)**: Trace untrusted input (body params, headers, query params, object keys, stored values) to dangerous sinks (`$queryRawUnsafe`, `$executeRawUnsafe`, dynamic SQL concatenation, command execution, template sinks).
   - **Authorization & Access Control**: Verify *every* HTTP method (`GET`, `POST`, `PUT`, `PATCH`, `DELETE`) checks authentication AND resource/action-appropriate permission (no missing `GET` auth checks, no self/role escalation such as `ADMIN` promoting users to `SUPER_ADMIN` or escalating ABAC overrides).
   - **SSRF & Outbound Destinations**: Validate outbound webhook URLs (e.g., Discord webhooks, external endpoints) against HTTPS-only allowlists and block private/loopback/link-local metadata IPs (`127.0.0.0/8`, `10.0.0.0/8`, `169.254.169.254`, `192.168.0.0/16`, `::1`).
   - **Secret & Credential Hygiene**: Never log `passwordHash`, `apiKey`, or raw session/bot tokens in `AuditLog`, public `GET` telemetry/alert endpoints, or error traces; mask secrets on read.
   - **Fail-Closed Defaults & Bootstrap Gates**: When user accounts exist, fail closed (`401`/`403`), and eliminate race/unauthenticated gaps across monitoring, docs, projects, and table endpoints.
   - **Web Protocol & Browser Hardening**: Security HTTP headers (`X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, CSP), cookie attributes, error sanitization (no raw internal DB errors in 500 JSON responses).
3. **Phase 3 — Adversarial Validation**: Every candidate bug must have a concrete source -> sink path or broken authorization boundary before marking `confirmed`.
4. **Phase 4–6 — Classification & Remediation**: Classify findings as `confirmed`, `needs_validation`, or `rejected`, remediate all confirmed high/critical gaps directly, and document any runtime/environment assumptions cleanly.
