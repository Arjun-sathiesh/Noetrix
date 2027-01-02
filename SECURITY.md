Noetrix security changes

Access to every dataset endpoint requires a valid session and ownership of the
dataset. A missing or invalid session returns 401. A dataset owned by another
account returns 404. This policy includes exports, model downloads, dashboards,
cleaning approval, framing, training, tuning and deletion.

Session cookies are HttpOnly and SameSite=Lax. Production requires Secure cookies.
Tokens are hashed in SQLite. The migration revokes sessions stored by older
versions, so existing users must sign in again. Frontend code removes the previous
localStorage token on startup.

New password accounts require email verification. Registration returns the same
message for new and existing addresses. Verification links expire after one hour
and can be used once. Passwords must contain 12 to 128 characters. Existing
password accounts retain their previous registration status. Google login requires
a configured audience and a verified Google identity. Matching email addresses
never link a password account to a Google account.

During local development, outgoing verification messages are written to
`artifacts/local-mail` next to the SQLite database. Open the verification link in
the message to activate a test account. This directory is never served by the
application. Production registration requires an SMTP service. SMTP uses STARTTLS
with certificate verification.

ML approval now has a server-side record. The AutoML proposal is generated first,
then the owner explicitly approves the exact settings. Training and tuning compare
their requested settings with that record. Editing settings requires approval
again. Tuning requires a reviewed leaderboard and derives the baseline from that
leaderboard instead of trusting a client-provided score. Model downloads are
available only when their review artifact has been published.

Uploads are limited during request streaming and again during file reading.
Dataset dimensions, workbook expansion, processing memory, elapsed time, storage,
request frequency and concurrent jobs have configurable limits. Parsing and ML
execute in isolated processes that can be terminated. Stream disconnects cancel
the ML worker. A database lease prevents concurrent mutation of the same run and
limits each user to one active processing request. The lease is renewed while
the request runs.

The process monitor samples memory and storage. It complements operating-system
limits and does not provide a full sandbox or an absolute instantaneous memory
ceiling. Analytics computations outside the isolated parser and ML processes are
bounded by dataset dimensions, graph retry limits and provider timeouts. Do not
expose the application without an infrastructure request timeout and memory limit.

CSV exports prefix formula-like strings with an apostrophe. Numeric values remain
numeric. Deletion removes dataset files, the local graph checkpoints and the
database record. Every request checks the database ownership record, so another
worker cannot serve a deleted run from an old checkpoint. Historical backups are
outside application deletion and need a separate retention policy.

Cloud analysis is disabled for a dataset until its owner explicitly enables it
at upload or in Audit & Trace. The consent covers metadata, selected analysis results and ML goals,
which may contain data values. Common email addresses, long digit sequences and
credential patterns are redacted before provider invocation unless explicitly
configured otherwise. This is heuristic redaction, not a complete PII detector.
Prompt-injection instructions, structured output validation, restricted tools,
critics and human approval gates reduce risk but cannot guarantee correct
reasoning or complete resistance to prompt injection.

The API adds no-store, nosniff, framing restrictions and a restrictive content
policy. The frontend adds framing, object, base URI and form-action restrictions.
The current frontend uses a per-request script nonce. Inline styles remain
allowed for existing charting and animation components.

Deployment configuration

| Setting | Required production value or purpose |
| --- | --- |
| `PRODUCTION` | `true` |
| `SECURE_COOKIES` | `true` |
| `ALLOWED_HOSTS` | Explicit API hostnames, comma separated |
| `CORS_ORIGINS` | Explicit HTTPS frontend origins |
| `FRONTEND_URL` | HTTPS frontend URL used in verification emails |
| `GOOGLE_CLIENT_ID` | Google application audience, if Google login is offered |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SENDER` | Verification mail service |
| `SMTP_USER`, `SMTP_PASSWORD` | Mail credentials, when required by the service |
| `SESSION_TTL_DAYS` | Default 1 day |
| `MAX_UPLOAD_MB` | Default 100 MB |
| `MAX_ROWS`, `MAX_COLUMNS`, `MAX_CELLS` | Defaults 200,000 / 200 / 10,000,000 |
| `MAX_EXPANDED_MB` | Default 200 MB for workbook archive expansion |
| `JOB_MEMORY_MB`, `JOB_TIMEOUT_SECONDS` | Defaults 2,048 MB / 600 seconds per isolated job |
| `MAX_JOBS` | Default 2 globally, with one job per user |
| `MAX_STORAGE_MB`, `MAX_RUNS_PER_USER` | Defaults 2,048 MB / 30 datasets |
| `REQUESTS_PER_MINUTE` | Default 120 per client IP |
| `AUTH_ATTEMPTS_PER_MINUTE` | Default 10 per client IP |
| `JOBS_PER_HOUR` | Default 30 processing requests per user |

Frontend and API should use the same HTTPS site so SameSite cookies also work
for download links. Set `NEXT_PUBLIC_API_URL` to the API origin. Cross-site
deployment needs an explicitly designed cookie and CSRF configuration.

Terminate TLS at a trusted proxy and configure Uvicorn to trust forwarded headers
only from that proxy. The application does not trust arbitrary forwarded client IPs.
Configure ingress body limits and timeouts, an operating-system/container memory
limit, restricted filesystem permissions, encrypted storage and encrypted backups.
Keep database files, local mail, environment files and artifacts outside public
web roots. These infrastructure controls are not enabled by an application patch.

Dataset runs created before ownership was recorded remain inaccessible. Do not
automatically assign those datasets to the first user who requests them.

Dependency maintenance

The installed pip and setuptools packages were upgraded after the dependency
audit. LightGBM was removed from the default dependencies and model registry
because the installed release has CVE-2026-92786 with no published fixed release.
XGBoost and the scikit-learn models remain available. Re-enable LightGBM only
after checking a published patched release. Existing LightGBM model bundles are
not rewritten by this change.

Run the backend tests with `python -m pytest -q`, scan Python dependencies with
`python -m pip_audit`, and scan frontend dependencies with `npm audit`. Frontend
validation uses `npm run lint` and `npm run build`. The security tests cover
ownership on every dataset route, cookie/session handling, verification, CSRF,
Google identity collision, exact ML approval, rejected downloads, quotas, export
escaping, deletion, cloud consent, redaction and isolated worker timeout.

Live SMTP, live Google/Gemini, proxy configuration, disk encryption and
backup encryption require deployment verification. Passing tests and clean
dependency audits do not establish that every possible vulnerability is absent.


Additional hardening implemented January 2027

Password accounts support an email sign-in code after password validation. Enable
EMAIL_MFA in development to test it. Production now requires EMAIL_MFA=true,
SMTP delivery and an HTTPS FRONTEND_URL. Codes expire after five minutes, permit
five attempts and are consumed once. This is email verification as a second
sign-in step, not phishing-resistant MFA. Google sign-in continues to rely on the
Google identity provider's account security policy.

The login page supports password recovery and verification resending. Recovery
links expire after 30 minutes, are stored hashed and invalidate all sessions,
login challenges and other reset links on use. Requests return generic responses
and are limited per email address in addition to IP throttling.

Frontend responses now use a fresh script nonce and dynamic rendering. Production
scripts disallow unsafe-eval and unsafe-inline. Inline styles remain permitted for
Motion, Plotly and existing styles. This trades static rendering for script CSP.

Security events are emitted to the noetrix.security logger for authentication,
rejected authorization, throttling and deletions. Events omit tokens, email,
dataset contents and URL parameters. Collect these logs in your hosting log
service and configure alerts there. No external collector has been provisioned.

Deployment templates are in deploy. The API uses native TLS certificates to
avoid trusting forwarded headers, runs as a non-root user with a read-only root,
dropped capabilities and process, memory and CPU limits. The frontend must sit
behind your HTTPS ingress. The services bind host loopback ports only. Prepare
valid certificates, production.env and encrypted data storage before use. These
templates have not been deployed or validated with Docker in this workspace.
Container networking still permits provider and SMTP traffic and is not an
execution sandbox for arbitrary user code.

Use an encrypted host volume (BitLocker on Windows or an encrypted cloud disk)
for NOETRIX_DATA_DIR and separately encrypt backups with managed keys. Application
files remain readable to the running process. No existing datasets, databases or
backups have been encrypted by this change. Never place encryption keys beside
backup ciphertext. Configure backup expiry in the backup service.

Retention maintenance is available with python -m app.core.retention --days 30.
This previews expired datasets. Stop the API and add --apply to delete them,
then restart the API to clear in-memory checkpoints. Schedule that maintenance
window in the deployment scheduler. No automatic deletion schedule was enabled
on existing user data. Local verification mail older than one day is removed on
apply. Backup retention remains a separate deployment setting.

PII filtering now also covers private-key blocks, SSNs and several labelled
identifier values. Heuristic filtering cannot identify every name, address or
sensitive value. Cloud consent remains off by default. Prompt injection cannot
be fully eliminated, and model output continues through deterministic validation
and human approval before sensitive execution.
