import { randomUUID } from "node:crypto";
import { Dossier, Validation } from "@brainstorm/shared";
import type { MarketStore, MarketRecord } from "@brainstorm/engine";
import { db } from "./studio-db";

/** The web shares the same persisted reports across all server instances. */
export class StudioMarketStore implements MarketStore {
  async list(): Promise<MarketRecord[]> {
    const sql = await db(); const rows = await sql`SELECT data FROM studio_markets`;
    return rows.map((row) => row.data as MarketRecord);
  }
  async create(market: Omit<MarketRecord, "id">): Promise<MarketRecord> {
    const record = { ...market, id: `market_${randomUUID()}` }; const sql = await db();
    await sql`INSERT INTO studio_markets(id,data) VALUES(${record.id},${sql.json(record)})`;
    return record;
  }
  async dossier(id: string) {
    const sql = await db(); const rows = await sql`SELECT dossier FROM studio_markets WHERE id=${id}`;
    return rows[0]?.dossier ? Dossier.parse(rows[0].dossier) : null;
  }
  async saveDossier(dossier: Dossier) {
    const sql = await db();
    await sql`UPDATE studio_markets SET dossier=${sql.json(JSON.parse(JSON.stringify(dossier)))} WHERE id=${dossier.marketId}`;
  }
  async saveValidation(validation: Validation, dossier: Dossier) {
    const sql = await db();
    await sql`INSERT INTO studio_validations(id,data) VALUES(${validation.id},${sql.json(JSON.parse(JSON.stringify({ validation, dossier })))}) ON DUPLICATE KEY UPDATE id=id`;
  }
  async validation(id: string) {
    const sql = await db(); const rows = await sql`SELECT data FROM studio_validations WHERE id=${id}`;
    const result = rows[0]?.data as { validation: unknown; dossier: unknown } | undefined;
    return result ? { validation: Validation.parse(result.validation), dossier: Dossier.parse(result.dossier) } : null;
  }
}
