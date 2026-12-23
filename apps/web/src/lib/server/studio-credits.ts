import { randomUUID } from "node:crypto";
import { ResearchLimit, ResearchSourceError, type ResearchAccounting, abortable } from "@brainstorm/sources";
import { db, digest, getRun } from "./studio-db";

export async function reservedCredits(runId: string): Promise<number> {
  const sql = await db(); const rows = await sql`SELECT COALESCE(sum(credits),0) AS total FROM studio_credit_reservations WHERE run_id=${runId}`;
  return Number(rows[0]?.total ?? 0);
}
const finite = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value) && value >= 0;
export function creditAccounting(runId: string, key: string, limit: number, http: typeof fetch = fetch): ResearchAccounting {
  const keyHash = digest(key);
  return {
    async reserve(cost, signal) {
      signal.throwIfAborted();
      const run = await getRun(runId);
      if (run.cancelRequested || !["queued", "running"].includes(run.status)) throw new ResearchLimit("cancelled");
      if (run.startedAt && Date.now() - Date.parse(run.startedAt) >= (run.mode === "focused" ? 60_000 : 180_000)) throw new ResearchLimit("time_limit");
      const sql = await db();
      return sql.begin(async (tx) => {
        // Serialize balance verification and reservations across server instances.
        const month = new Date().toISOString().slice(0, 7);
        await tx`INSERT INTO studio_credit_ledger(key_hash,month) VALUES(${keyHash},${month}) ON DUPLICATE KEY UPDATE key_hash=key_hash`;
        const rows = await tx`SELECT * FROM studio_credit_ledger WHERE key_hash=${keyHash} AND month=${month} FOR UPDATE`;
        const ledger = rows[0]!;
        let floor = Number(ledger.floor), keyFloor = Number(ledger.key_floor);
        let planLimit = Number(ledger.plan_limit), keyLimit: number | null = ledger.key_limit == null ? null : Number(ledger.key_limit);
        let checkedAt = Number(ledger.checked_at);
        if (Date.now() - checkedAt >= 600_000) {
          const timeout = AbortSignal.any([signal, AbortSignal.timeout(20_000)]);
          const response = await abortable(http("https://api.tavily.com/usage", {
            headers: { Authorization: `Bearer ${key}` }, signal: timeout,
          }), timeout);
          if (!response.ok) throw new ResearchSourceError("usage", response.status);
          const usage = await abortable(response.json(), timeout);
          const account = usage.account ?? {}, credential = usage.key ?? {};
          if (!finite(account.plan_usage) || !finite(account.plan_limit) || account.plan_limit > 1000 ||
            !["free", "researcher"].includes(String(account.current_plan).toLowerCase()) ||
            !(account.paygo_limit == null || account.paygo_limit === 0) || account.paygo_usage !== 0 ||
            !finite(credential.usage) || !(credential.limit == null || finite(credential.limit))) throw new ResearchLimit("monthly_limit");
          floor = Math.max(floor, account.plan_usage); keyFloor = Math.max(keyFloor, credential.usage);
          planLimit = account.plan_limit; keyLimit = credential.limit ?? null; checkedAt = Date.now();
        }
        const totals = await tx`SELECT COALESCE(sum(credits),0) AS total FROM studio_credit_reservations WHERE run_id=${runId}`;
        if (Number(totals[0]?.total ?? 0) + cost > limit) throw new ResearchLimit("credit_limit");
        if (floor + cost > planLimit || keyLimit !== null && keyFloor + cost > keyLimit) throw new ResearchLimit("monthly_limit");
        signal.throwIfAborted();
        const id = randomUUID();
        await tx`UPDATE studio_credit_ledger SET floor=${floor + cost},key_floor=${keyFloor + cost},plan_limit=${planLimit},key_limit=${keyLimit},checked_at=${checkedAt} WHERE key_hash=${keyHash} AND month=${month}`;
        await tx`INSERT INTO studio_credit_reservations(id,run_id,key_hash,month,credits) VALUES(${id},${runId},${keyHash},${month},${cost})`;
        return id;
      });
    },
    async refund(id, credits) {
      if (credits <= 0) return;
      const sql = await db();
      await sql.begin(async (tx) => {
        const lookup = await tx`SELECT month FROM studio_credit_reservations WHERE id=${id} AND run_id=${runId}`;
        if (!lookup[0]) return;
        await tx`SELECT key_hash FROM studio_credit_ledger WHERE key_hash=${keyHash} AND month=${String(lookup[0].month)} FOR UPDATE`;
        const rows = await tx`SELECT * FROM studio_credit_reservations WHERE id=${id} AND run_id=${runId} FOR UPDATE`;
        const row = rows[0]; if (!row) return;
        const refund = Math.min(credits, Number(row.credits));
        await tx`UPDATE studio_credit_reservations SET credits=credits-${refund} WHERE id=${id}`;
        await tx`UPDATE studio_credit_ledger SET floor=GREATEST(0,floor-${refund}),key_floor=GREATEST(0,key_floor-${refund}) WHERE key_hash=${keyHash} AND month=${String(row.month)}`;
      });
    },
  };
}
