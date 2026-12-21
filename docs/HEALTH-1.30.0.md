# NOVA Health 1.30.0 · Android code 42

This is a source release candidate for ARM64 devices. Render remains the default API. No production resources, credentials or user records travel with this package.

## Android acceptance

Run NOVA Health Android APK manually on the review branch with the existing signing secrets. Leave NOVA_API_ORIGIN unset for Render. For an isolated rehearsal, set it to the HTTPS API origin without a trailing slash and rebuild. Do not publish an APK pointing at staging. Review the signature, exact size and largest entries in the GitHub Actions summary. An artifact is retained for testing even if the size check fails. Block publication on any failure. The goal is 50–80 MB for the APK, with a hard ceiling of 80,000,000 bytes. Native code uses the generic and baseline ARM64 CPU variants and compressed libraries. Expect larger installed storage and potentially slower inference than an optimized variant.

Install over the last release on a real phone using the same key. Confirm that sign-in, previous workouts, pending GPS uploads, maps, notifications and previous local models survive. Open Settings → Storage & downloads → Manage offline AI packs or AI Coach → Offline AI & model packs. Choose Lite or Standard. Pause, background, relaunch, resume, interrupt the network, test low disk space, then let verification and the first local inference finish. Test in airplane mode, switch models, remove a model and confirm storage is reclaimed. Downloads use the existing pinned public Qwen files. No personal API key is needed. Only AI packs are downloadable in this release.

Once accepted, publish tag health-android-v1.30.0 with title NOVA Health v1.30.0 and the raw signed file NOVA-Health-1.30.0.apk. The update registry ignores draft and prerelease tags. Keep the existing signing key private.

## Local rehearsal

Use Node 22.16 or 24. Run npm ci --ignore-scripts, npm run build, npm test and npm run web:stage. Use a separate device build for native checks. For Docker use docker compose up --build --wait, open http://127.0.0.1:3300/ready and stop with docker compose down. The local stack uses disposable credentials and no external jobs. Keep its volume isolated from production.

## AWS staging only

Get cost approval first. The load balancer, container, storage, network, domain, secrets and database can incur charges. Use a dedicated AWS staging account, budget alerts, a fresh hosted subdomain, private test data and test credentials. Never connect a public rehearsal to live records or enable production email or push jobs there.

1. Prepare a VPC with public and private subnets across two zones and outbound access from private subnets to the image registry, logs, secrets, object storage and required APIs. Supply a restricted ECS execution role with image pull, logging and read access to the two secret ARNs. Provision a separate PostgreSQL database and Redis with TLS reachable from the task subnets. Store full connection URLs as separate secret strings. Use a direct PostgreSQL endpoint and sslmode=verify-full. Choose an unused api-stage subdomain in Route 53 and issue its regional ACM certificate. Use the exact host in ApiHost.
2. Build and push the Dockerfile as linux/amd64 to a private ECR repository. Pass the immutable repository@sha256 digest. Fill parameters from infra/staging.yml using ARNs only. Review a change set first, for example with the following command and your own parameter file outside the repository.

       aws cloudformation deploy --stack-name nova-stage --template-file infra/staging.yml --capabilities CAPABILITY_IAM --parameter-overrides file:///secure/stage-parameters.json --no-execute-changeset

3. Review actual resource costs and permissions before executing. Start with Jobs off. The template creates one Fargate API, HTTPS load balancer, DNS, private retained S3 bucket and Amplify staging branch with same-origin API rewrites. A task replacement can briefly interrupt this staging configuration. No autoscaling is claimed. Check the stack outputs. Adjust database and cache firewall rules to allow only required connections. Verify the certificate and /ready. Registration is deliberately closed. Use synthetic test accounts.
4. Run python3 scripts/publish-stage.py nova-stage to package just web assets and the QR decoder. Set NOVA_APPROVE_STAGE_UPLOAD=yes only when authorized to upload. The publisher checks /ready and the web proxy /health. For Git-connected hosting use amplify.yml and customHttp.yml instead. Test authenticated POST, cookie forwarding, authorization headers, sign-out, upload limits and response caching through the deployed endpoint. Confirm separate users cannot read each other's cached data. Check rate limits behind the actual proxy chain since a CDN may share an address between users. Keep the trusted last proxy setting restricted to the load balancer. Do not promote unless all checks pass.
5. To test S3 use Jobs on with synthetic data only. One worker checks ten pending NOVA Cloud files every 30 seconds, verifies returned bytes, retains database originals and reconciles deletions. Check that both queries below settle at zero and sample real downloads with owner, recipient and revoked accounts. Redis shares rate limits. A Redis outage returns 503 when configured. Unset REDIS_URL and NOVA_FILES_BUCKET for the original single-process and database-only behavior.

       SELECT count(*) FROM nx2_files f LEFT JOIN nx2_object_mirrors m ON f.id=m.id WHERE m.digest IS NULL;
       SELECT count(*) FROM nx2_object_mirrors m LEFT JOIN nx2_files f ON f.id=m.id WHERE f.id IS NULL;

## Data transfer and rollback

Keeping the current PostgreSQL instance when moving just the API avoids divergent writes. For a database move, rehearse first. Use trusted PostgreSQL client tools compatible with the source version, direct URLs from a secret manager and encrypted storage outside the repo. Backups include sensitive data and are not encrypted by this script. Restrict access and expiry, and configure provider snapshots separately. Never pass passwords as command arguments.

1. Stop every writer including jobs and legacy clients. Set DATABASE_URL privately. Run python3 scripts/transfer-db.py backup /secure/new-directory. Check the digest and keep a protected copy of the manifest separately.
2. Set RESTORE_DATABASE_URL to a fresh empty database before starting the new API. Run python3 scripts/transfer-db.py restore /secure/new-directory. The tool verifies SHA-256, restores in one transaction and compares all public table counts. Counts alone do not prove every record is correct. If changing buckets, reset only the restored target's mirror digests to NULL before enabling its single worker. Protect retained buckets and remove test copies under your retention policy.
3. Compare user IDs, workouts, coordinates, permissions, sessions and file checksums. Check authentication, mail delivery, GPS sync and web/mobile support. Before a live cutover, configure production secrets, production host and exact APP_ORIGIN, the website domain certificate and DNS, logs, uptime alarms and tested recovery. Keep the legacy Render endpoint serving compatible clients against the one authoritative database with duplicate jobs disabled. Do not send new traffic until approved.
4. If verification fails before writes, route back to Render and resume its jobs. Once the new database accepts writes, freeze traffic and reconcile or migrate changes back before switching databases. Never roll back to an outdated snapshot. A rollback of the API alone should use the current database. Shut down paid staging infrastructure after rehearsal and account separately for retained buckets, backups and external services.
