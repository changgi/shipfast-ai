import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const sql = readFileSync(
  path.resolve(process.cwd(), "supabase/migrations/0001_init.sql"),
  "utf8",
);

const USER_TABLES = [
  "profiles",
  "subscriptions",
  "credit_ledger",
  "chats",
  "messages",
  "api_keys",
  "mcp_servers",
] as const;

/** Extract the `create table [if not exists] public.<name> ( ... );` block. */
function tableBlock(name: string): string {
  const start = sql.search(
    new RegExp(`create table (?:if not exists )?public\\.${name}\\s*\\(`, "i"),
  );
  expect(start, `table ${name} should exist`).toBeGreaterThan(-1);
  const end = sql.indexOf(");", start);
  return sql.slice(start, end + 2);
}

function rlsEnabled(name: string): boolean {
  return new RegExp(
    `alter table public\\.${name}\\s+enable row level security;`,
    "i",
  ).test(sql);
}

function policyCount(table: string): number {
  return [...sql.matchAll(new RegExp(`create policy\\s+"[^"]+"\\s+on public\\.${table}\\b`, "gi"))]
    .length;
}

describe("supabase/migrations/0001_init.sql", () => {
  it.each([...USER_TABLES, "polar_events"])("creates table %s", (name) => {
    expect(tableBlock(name).length).toBeGreaterThan(20);
  });

  it("enables RLS on every table", () => {
    for (const name of [...USER_TABLES, "polar_events"]) {
      expect(rlsEnabled(name), `${name} RLS`).toBe(true);
    }
  });

  it("defines owner-scoped policies for every user table", () => {
    for (const name of USER_TABLES) {
      expect(policyCount(name), `${name} policies`).toBeGreaterThan(0);
    }
  });

  it("scopes profiles policies to auth.uid() = id", () => {
    const block = sql.slice(sql.indexOf("-- profiles"), sql.indexOf("-- subscriptions"));
    const policies = [...block.matchAll(/create policy[\s\S]*?;/gi)].map((match) => match[0]);
    expect(policies.length).toBeGreaterThanOrEqual(3);
    for (const policy of policies) {
      expect(policy).toContain("auth.uid() = id");
    }
  });

  it("scopes subscriptions, credit_ledger, chats, api_keys, mcp_servers to auth.uid() = user_id", () => {
    for (const table of [
      "subscriptions",
      "credit_ledger",
      "chats",
      "api_keys",
      "mcp_servers",
    ]) {
      const policies = [
        ...sql.matchAll(
          new RegExp(
            `create policy\\s+"[^"]+"\\s+on public\\.${table}[\\s\\S]*?;`,
            "gi",
          ),
        ),
      ].map((match) => match[0]);
      expect(policies.length, table).toBeGreaterThan(0);
      for (const policy of policies) {
        expect(policy, `${table} policy`).toContain("auth.uid() = user_id");
      }
    }
  });

  it("scopes messages through the owning chat (auth.uid() = chats.user_id)", () => {
    const block = sql.slice(
      sql.indexOf("create table if not exists public.messages"),
      sql.indexOf("-- api_keys"),
    );
    expect(block).toContain("c.user_id = auth.uid()");
    expect(block).toContain("c.id = messages.chat_id");
  });

  it("keeps billing tables read-only for users (select policy only, no insert/update)", () => {
    for (const table of ["subscriptions", "credit_ledger"]) {
      const policies = [
        ...sql.matchAll(
          new RegExp(`create policy\\s+"[^"]+"\\s+on public\\.${table}\\s+for (\\w+)`, "gi"),
        ),
      ].map((match) => match[1].toLowerCase());
      expect(policies).toEqual(["select"]);
    }
    // polar_events is service-role only: RLS on, zero policies.
    expect(policyCount("polar_events")).toBe(0);
  });

  it("grants deletes on user-owned tables", () => {
    for (const table of ["chats", "messages", "api_keys", "mcp_servers"]) {
      expect(
        new RegExp(`on public\\.${table} for delete`, "i").test(sql),
        `${table} delete policy`,
      ).toBe(true);
    }
  });

  it("creates the new-user trigger that fills profiles", () => {
    expect(sql).toMatch(/create or replace function public\.handle_new_user\(\)/i);
    expect(sql).toMatch(/create trigger on_auth_user_created/i);
    expect(sql).toMatch(/after insert on auth\.users/i);
    expect(sql).toMatch(/insert into public\.profiles/i);
    expect(sql).toMatch(/security definer/i);
  });

  it("has the expected columns for each table", () => {
    expect(tableBlock("profiles")).toMatch(/id uuid primary key references auth\.users/i);
    expect(tableBlock("profiles")).toContain("email text");
    expect(tableBlock("profiles")).toContain("full_name text");

    const subs = tableBlock("subscriptions");
    for (const col of [
      "user_id",
      "polar_customer_id",
      "polar_subscription_id",
      "plan",
      "status",
      "current_period_end",
    ]) {
      expect(subs).toContain(col);
    }

    const ledger = tableBlock("credit_ledger");
    for (const col of ["id", "user_id", "amount", "reason", "ref", "created_at"]) {
      expect(ledger).toContain(col);
    }
    expect(ledger).toMatch(/amount integer not null/i);

    const chats = tableBlock("chats");
    for (const col of ["id", "user_id", "title", "created_at"]) {
      expect(chats).toContain(col);
    }

    const messages = tableBlock("messages");
    for (const col of [
      "id",
      "chat_id",
      "role",
      "content",
      "tokens",
      "credits",
      "created_at",
    ]) {
      expect(messages).toContain(col);
    }

    const apiKeys = tableBlock("api_keys");
    for (const col of ["user_id", "provider", "ciphertext", "iv", "tag", "last4", "created_at"]) {
      expect(apiKeys).toContain(col);
    }
    // unique user_id + provider
    expect(apiKeys).toMatch(/primary key \(user_id, provider\)/i);
    // never store plaintext
    expect(apiKeys.toLowerCase()).not.toContain("plaintext");
    expect(apiKeys.toLowerCase()).not.toContain("api_key text");

    const mcp = tableBlock("mcp_servers");
    for (const col of ["id", "user_id", "name", "url", "transport", "enabled"]) {
      expect(mcp).toContain(col);
    }

    const events = tableBlock("polar_events");
    for (const col of ["event_id", "type", "received_at", "processed_at"]) {
      expect(events).toContain(col);
    }
    expect(events).toMatch(/event_id text primary key/i);
  });
});
