// npm test must never send actual mail or reuse a shared application database.
// postgres.test.mjs explicitly opts in to its disposable TEST_DATABASE_URL.
process.env.NODE_ENV = 'test';
process.env.SQLITE_PATH = ':memory:';
for (const key of ['DATABASE_URL', 'GMAIL_SENDER', 'GMAIL_CLIENT_ID', 'GMAIL_CLIENT_SECRET',
    'GMAIL_REFRESH_TOKEN', 'APP_ORIGIN', 'ADMIN_EMAIL', 'ADMIN_BOOTSTRAP_PASSWORD']) delete process.env[key];

for(const key of ['NOVA_PROXY_SECRET','NOVA_PAGES_ORIGIN','NOVA_API_ORIGIN','NOVA_API_ENABLED','NOVA_FILES_BUCKET','REDIS_URL','NOVA_TRUST_LAST_PROXY','NOVA_JOBS'])delete process.env[key];
