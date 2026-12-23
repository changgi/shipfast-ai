import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Minimal in-memory Supabase fake for unit tests (not used at runtime).
 * Supports the query shapes used by P3: select/insert/upsert/update/delete with
 * eq/in/lt/gte/order/limit/single/maybeSingle and rpc.
 */

export type Row = Record<string, unknown>;
export type FakeResponse = {
  data: unknown;
  error: { code?: string; message?: string } | null;
};

type Filter = (row: Row) => boolean;

export type FakeSupabase = {
  client: SupabaseClient;
  tables: Record<string, Row[]>;
  rpcCalls: { fn: string; params: Record<string, unknown> }[];
  setUser(user: { id: string; email?: string } | null): void;
  setRpcHandler(
    handler: ((fn: string, params: Record<string, unknown>) => FakeResponse) | null,
  ): void;
  failNext(error: { table?: string; code?: string; message?: string }): void;
};

function project(row: Row, cols: string | null): Row {
  if (!cols || cols.trim() === "*") return { ...row };
  const out: Row = {};
  for (const col of cols.split(",")) {
    const key = col.trim();
    if (key) out[key] = row[key];
  }
  return out;
}

export function createFakeSupabase(
  seed: Record<string, Row[]> = {},
  initialUser: { id: string; email?: string } | null = { id: "user-1", email: "u1@example.com" },
): FakeSupabase {
  const tables: Record<string, Row[]> = {};
  for (const [name, rows] of Object.entries(seed)) {
    tables[name] = rows.map((row) => ({ ...row }));
  }
  for (const name of ["api_keys", "mcp_servers", "credit_ledger", "profiles"]) {
    if (!tables[name]) tables[name] = [];
  }

  let user: { id: string; email?: string } | null = initialUser;
  let rpcHandler:
    | ((fn: string, params: Record<string, unknown>) => FakeResponse)
    | null = null;
  let pendingFailure: { table?: string; code?: string; message?: string } | null = null;
  const rpcCalls: { fn: string; params: Record<string, unknown> }[] = [];

  function from(table: string) {
    let op: "select" | "insert" | "upsert" | "update" | "delete" = "select";
    const filters: Filter[] = [];
    let payload: Row | Row[] | null = null;
    let upsertOptions: { onConflict?: string } | undefined;
    let selectCols: string | null = null;
    let wantSingle = false;
    let wantMaybeSingle = false;
    let orderBy: { column: string; ascending: boolean } | null = null;
    let limitN: number | null = null;

    const run = (): FakeResponse => {
      if (pendingFailure && (pendingFailure.table === undefined || pendingFailure.table === table)) {
        const error = { code: pendingFailure.code, message: pendingFailure.message };
        pendingFailure = null;
        return { data: null, error };
      }

      tables[table] ??= [];
      const rows = tables[table];

      if (op === "select") {
        let out = rows.filter((row) => filters.every((filter) => filter(row)));
        if (orderBy) {
          const { column, ascending } = orderBy;
          out = [...out].sort((a, b) => {
            const av = String(a[column] ?? "");
            const bv = String(b[column] ?? "");
            return ascending ? av.localeCompare(bv) : bv.localeCompare(av);
          });
        }
        if (limitN !== null) out = out.slice(0, limitN);
        const projected = out.map((row) => project(row, selectCols));
        if (wantSingle) {
          return projected.length
            ? { data: projected[0], error: null }
            : { data: null, error: { code: "PGRST116", message: "no rows" } };
        }
        if (wantMaybeSingle) return { data: projected[0] ?? null, error: null };
        return { data: projected, error: null };
      }

      if (op === "insert") {
        const incoming = (Array.isArray(payload) ? payload : [payload as Row]).map((row) => ({
          id: crypto.randomUUID(),
          created_at: new Date().toISOString(),
          ...row,
        }));
        rows.push(...incoming);
        const data = wantSingle ? (incoming[0] ?? null) : incoming;
        return { data: selectCols ? data : null, error: null };
      }

      if (op === "upsert") {
        const incoming = (Array.isArray(payload) ? payload : [payload as Row]) as Row[];
        const conflictCols = (upsertOptions?.onConflict ?? "id")
          .split(",")
          .map((col) => col.trim());
        const results: Row[] = [];
        for (const row of incoming) {
          const index = rows.findIndex((existing) =>
            conflictCols.every((col) => existing[col] === row[col]),
          );
          if (index >= 0) {
            rows[index] = { ...rows[index], ...row };
            results.push(rows[index]);
          } else {
            const fresh = {
              id: crypto.randomUUID(),
              created_at: new Date().toISOString(),
              ...row,
            };
            rows.push(fresh);
            results.push(fresh);
          }
        }
        const data = wantSingle ? results[0] : results;
        return { data: selectCols ? data : null, error: null };
      }

      if (op === "update") {
        const matched = rows.filter((row) => filters.every((filter) => filter(row)));
        for (const row of matched) Object.assign(row, payload as Row);
        return {
          data: selectCols ? matched.map((row) => project(row, selectCols)) : null,
          error: null,
        };
      }

      if (op === "delete") {
        tables[table] = rows.filter((row) => !filters.every((filter) => filter(row)));
        return { data: null, error: null };
      }

      return { data: null, error: null };
    };

    const builder: Record<string, unknown> = {
      select(cols?: string) {
        selectCols = cols ?? "*";
        return builder;
      },
      insert(value: Row | Row[]) {
        op = "insert";
        payload = value;
        return builder;
      },
      upsert(value: Row | Row[], options?: { onConflict?: string }) {
        op = "upsert";
        payload = value;
        upsertOptions = options;
        return builder;
      },
      update(patch: Row) {
        op = "update";
        payload = patch;
        return builder;
      },
      delete() {
        op = "delete";
        return builder;
      },
      eq(column: string, value: unknown) {
        filters.push((row) => row[column] === value);
        return builder;
      },
      in(column: string, values: unknown[]) {
        filters.push((row) => values.includes(row[column]));
        return builder;
      },
      lt(column: string, value: unknown) {
        filters.push((row) => {
          const cell = row[column];
          if (typeof cell === "number" && typeof value === "number") return cell < value;
          return String(cell ?? "") < String(value);
        });
        return builder;
      },
      gte(column: string, value: unknown) {
        filters.push((row) => {
          const cell = row[column];
          if (typeof cell === "number" && typeof value === "number") return cell >= value;
          return String(cell ?? "") >= String(value);
        });
        return builder;
      },
      order(column: string, options?: { ascending?: boolean }) {
        orderBy = { column, ascending: options?.ascending !== false };
        return builder;
      },
      limit(count: number) {
        limitN = count;
        return builder;
      },
      single() {
        wantSingle = true;
        return builder;
      },
      maybeSingle() {
        wantMaybeSingle = true;
        return builder;
      },
      then(
        resolve: (value: FakeResponse) => unknown,
        reject?: (reason: unknown) => unknown,
      ) {
        try {
          return Promise.resolve(run()).then(resolve, reject);
        } catch (error) {
          return Promise.reject(error).then(resolve, reject);
        }
      },
    };

    return builder;
  }

  const client = {
    from,
    rpc(fn: string, params: Record<string, unknown> = {}) {
      rpcCalls.push({ fn, params });
      if (rpcHandler) return Promise.resolve(rpcHandler(fn, params));
      return Promise.resolve({
        data: null,
        error: {
          code: "PGRST202",
          message: `Could not find the function public.${fn}`,
        },
      });
    },
    auth: {
      async getUser() {
        return { data: { user }, error: null };
      },
    },
  } as unknown as SupabaseClient;

  return {
    client,
    tables,
    rpcCalls,
    setUser(next) {
      user = next;
    },
    setRpcHandler(handler) {
      rpcHandler = handler;
    },
    failNext(error) {
      pendingFailure = error;
    },
  };
}
