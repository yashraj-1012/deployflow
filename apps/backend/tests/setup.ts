const testDatabaseUrl = process.env.DATABASE_URL_TEST;

if (!testDatabaseUrl) {
  throw new Error(
    "DATABASE_URL_TEST is required. Point it to a dedicated test database (for example, deployflow_test).",
  );
}

if (!new URL(testDatabaseUrl).pathname.endsWith("/deployflow_test")) {
  throw new Error(
    "Safety check: DATABASE_URL_TEST must point to the dedicated deployflow_test database.",
  );
}

process.env.DATABASE_URL = testDatabaseUrl;
