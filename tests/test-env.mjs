// npm test must never send actual mail or reuse a shared application database.
// postgres.test.mjs explicitly opts in to its disposable TEST_DATABASE_URL.
process.env.NODE_ENV = 'test';
process.env.SQLITE_PATH = ':memory:';
for (const key of ['DATABASE_URL', 'GMAIL_SENDER', 'GMAIL_CLIENT_ID', 'GMAIL_CLIENT_SECRET',
    'GMAIL_REFRESH_TOKEN', 'APP_ORIGIN', 'ADMIN_EMAIL', 'ADMIN_BOOTSTRAP_PASSWORD']) delete process.env[key];

for(const key of ['NOVA_PROXY_SECRET','NOVA_PAGES_ORIGIN','NOVA_API_ORIGIN','NOVA_API_ENABLED','NOVA_FILES_BUCKET','REDIS_URL','NOVA_TRUST_LAST_PROXY','NOVA_JOBS'])delete process.env[key];
// Clear branded aliases too: tests never inherit real deployment settings.
for (const suffix of ['PROXY_SECRET','PAGES_ORIGIN','API_ORIGIN','API_ENABLED','FILES_BUCKET','TRUST_LAST_PROXY','JOBS','WORKER_RUNTIME','ROUTING_ORIGIN']) {
  delete process.env['VEYLQON_'+suffix];
  delete process.env['NOVA_'+suffix];
}

for(const key of ['VEYLQON_AIR_MODEL_ORIGIN','VEYLQON_AIR_API_KEY','VEYLQON_AIR_MODEL','VEYLQON_AIR_AGENT_MODEL','VEYLQON_AIR_EXECUTION_ENABLED'])delete process.env[key];

for(const key of ['VEYLQON_AIR_BACKEND','VEYLQON_AIR_CF_ACCOUNT_ID','VEYLQON_AIR_CF_TOKEN','VEYLQON_AIR_CF_MODEL','VEYLQON_AIR_CF_AGENT_MODEL','VEYLQON_AIR_CF_DAILY_REQUESTS','VEYLQON_AIR_CF_USER_DAILY_REQUESTS','VEYLQON_AIR_RESEARCH_ENABLED'])delete process.env[key];

// A test suite must never reuse a live Fitvyn authenticator encryption key.
delete process.env.VEYLQON_FITVYN_MFA_KEY;

// MentorSlate tests use only disposable evidence, authenticator and relay values.
for(const key of ['VEYLQON_SKILQON_MFA_KEY','VEYLQON_SKILQON_EVIDENCE_KEY','VEYLQON_SKILQON_MESSAGE_KEY','VEYLQON_SKILQON_LIVE_ENABLED','VEYLQON_SKILQON_TURN_URL','VEYLQON_SKILQON_TURN_SECRET'])delete process.env[key];
