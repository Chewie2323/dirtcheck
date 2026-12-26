import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { poolConfig } from "./db";
import { showDemoLogin } from "./features";

describe("production login", () => {
  it("hides the demo password in production unless SHOW_DEMO_LOGIN=1", () => {
    const env = process.env as Record<string, string | undefined>;
    const previous = { node: env.NODE_ENV, show: env.SHOW_DEMO_LOGIN };
    try {
      env.NODE_ENV = "production";
      delete env.SHOW_DEMO_LOGIN;
      assert.equal(showDemoLogin(), false);
      env.SHOW_DEMO_LOGIN = "1";
      assert.equal(showDemoLogin(), true);
      env.NODE_ENV = "development";
      delete env.SHOW_DEMO_LOGIN;
      assert.equal(showDemoLogin(), true);
    } finally {
      if (previous.node === undefined) delete env.NODE_ENV;
      else env.NODE_ENV = previous.node;
      if (previous.show === undefined) delete env.SHOW_DEMO_LOGIN;
      else env.SHOW_DEMO_LOGIN = previous.show;
    }
  });
});

describe("database TLS", () => {
  it("leaves local Postgres without SSL", () => {
    const config = poolConfig("postgresql://dirtcheck:dirtcheck@127.0.0.1:5432/dirtcheck");
    assert.equal(config.ssl, undefined);
    assert.match(String(config.connectionString), /127\.0\.0\.1/);
  });

  it("enables TLS for Supabase pooler URLs and strips sslmode so Node 20-26 does not force verify-full", () => {
    const config = poolConfig(
      "postgresql://postgres.abc:secret@aws-0-us-east-1.pooler.supabase.com:6543/postgres?sslmode=require",
    );
    assert.equal(typeof config.ssl, "object");
    assert.deepEqual(config.ssl, { rejectUnauthorized: false });
    assert.equal(String(config.connectionString).includes("sslmode"), false);
  });

  it("verifies the chain when DATABASE_SSL_CA is set", () => {
    const previous = process.env.DATABASE_SSL_CA;
    process.env.DATABASE_SSL_CA = "-----BEGIN CERTIFICATE-----\nMIIB\n-----END CERTIFICATE-----";
    try {
      const config = poolConfig("postgresql://user:pass@db.example.supabase.co:5432/postgres");
      assert.equal(typeof config.ssl, "object");
      if (config.ssl && typeof config.ssl === "object") {
        assert.equal(config.ssl.ca, process.env.DATABASE_SSL_CA);
      }
    } finally {
      if (previous === undefined) delete process.env.DATABASE_SSL_CA;
      else process.env.DATABASE_SSL_CA = previous;
    }
  });
});
