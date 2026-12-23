import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { parseEnv } from "node:util";
import path from "node:path";
import { WorkspaceState } from "@brainstorm/shared";
import { connectStudioSql } from "../src/lib/server/studio-sql";

const settings = parseEnv(readFileSync(path.resolve(import.meta.dirname, "../.env.local"), "utf8"));
assert.ok(settings.DATABASE_URL, "Configure this project's isolated database first.");
const sql = connectStudioSql(settings.DATABASE_URL);
const id = randomUUID(), rollback = new Error("rollback synthetic connection check");
try {
  const marker = await sql`SELECT application,version FROM studio_schema WHERE id=1`;
  assert.equal(marker[0]?.application, "brainstorm-studio"); assert.equal(Number(marker[0]?.version), 1);
  const now = new Date().toISOString();
  const state = WorkspaceState.parse({ id, title: "Connection check (rolled back)", idea: {}, revision: 0, confirmedRevision: null,
    messages: [], positions: {}, createdAt: now, updatedAt: now });
  try {
    await sql.begin(async (tx) => {
      await tx`INSERT INTO studio_workspaces(id,owner,data) VALUES(${id},${"0".repeat(64)},${tx.json(state)})`;
      const rows = await tx`SELECT data FROM studio_workspaces WHERE id=${id} FOR UPDATE`;
      const saved = WorkspaceState.parse(rows[0]?.data); assert.equal(saved.title, state.title);
      saved.title = "Updated connection check";
      await tx`UPDATE studio_workspaces SET data=${tx.json(saved)} WHERE id=${id}`;
      throw rollback;
    });
  } catch (error) { if (error !== rollback) throw error; }
  const remaining = await sql`SELECT id FROM studio_workspaces WHERE id=${id}`;
  assert.equal(remaining.length, 0, "The synthetic transaction did not roll back.");
  console.log(JSON.stringify({ connected: true, ownedSchema: true, readWriteAndRowLock: true, transactionRollback: true, syntheticRowsRetained: 0 }));
} catch (error) {
  console.error(`TiDB connection check failed. Code: ${(error as { code?: string }).code ?? "validation failed"}.`);
  process.exitCode = 1;
} finally { await sql.end(); }
