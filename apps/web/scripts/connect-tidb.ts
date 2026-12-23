import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { parseArgs, parseEnv } from "node:util";
import { spawnSync } from "node:child_process";
import { homedir } from "node:os";
import path from "node:path";
import mysql, { type RowDataPacket, type Connection } from "mysql2/promise";
import { STUDIO_SCHEMA } from "../src/lib/server/studio-schema";

const { values } = parseArgs({ options: { credentials: { type: "string" }, cluster: { type: "string" }, region: { type: "string", default: "aws-ap-southeast-1" } } });
const webRoot = path.resolve(import.meta.dirname, "..");
const database = "brainstorm_studio";
let stage = "validate arguments", admin: Connection | undefined, application: Connection | undefined;
function privateWrite(filename: string, value: string, flag = "wx") {
  mkdirSync(path.dirname(filename), { recursive: true, mode: 0o700 });
  writeFileSync(filename, value, { flag, mode: 0o600 });
  if (process.platform === "win32") {
    const result = spawnSync("icacls", [filename, "/inheritance:r", "/grant:r", `${process.env.USERDOMAIN}\\${process.env.USERNAME}:(F)`], { encoding: "utf8", windowsHide: true });
    assert.equal(result.status, 0, "Could not protect the local settings file.");
  }
}
try {
  assert.ok(values.credentials && values.cluster && /^\d+$/.test(values.cluster), "Provide --credentials and --cluster.");
  const credentials = parseEnv(readFileSync(path.resolve(values.credentials), "utf8"));
  assert.ok(credentials.TIDB_CLOUD_PUBLIC_KEY && credentials.TIDB_CLOUD_PRIVATE_KEY, "TiDB management credentials are missing.");
  const cli = path.join(homedir(), ".ti", "bin", process.platform === "win32" ? "ti.exe" : "ti");
  function cloud(args: string[]) {
    const result = spawnSync(cli, [...args, "--region", values.region!, "--output", "json"], {
      env: { ...process.env, ...credentials, TI_TELEMETRY: "off" }, encoding: "utf8", windowsHide: true, timeout: 45_000,
    });
    assert.equal(result.status, 0, "TiDB management request failed.");
    return JSON.parse(result.stdout);
  }
  stage = "verify the existing free instance";
  const instance = cloud(["db", "describe-db-cluster", "--db-cluster-id", values.cluster!]);
  assert.equal(instance.id, values.cluster); assert.equal(instance.state, "ACTIVE");
  assert.equal(instance.service_plan, "Starter"); assert.equal(Number(instance.spending_limit?.monthly), 0, "Refusing a paid spending limit.");
  const formatted = cloud(["db", "format-db-connection-string", "--db-cluster-id", values.cluster!, "--database", "test", "--admin"]);
  const address = new URL(formatted.connection_string);
  assert.equal(address.protocol, "mysql:"); assert.equal(address.hostname, instance.endpoints.public.host);
  assert.match(address.hostname, /^[a-zA-Z0-9.-]+\.tidbcloud\.com$/); assert.equal(Number(address.port), 4000);
  const tls = { rejectUnauthorized: true };
  admin = await mysql.createConnection({ host: address.hostname, port: 4000, user: decodeURIComponent(address.username),
    password: decodeURIComponent(address.password), ssl: tls, connectTimeout: 20_000, multipleStatements: false });
  const [version] = await admin.query<RowDataPacket[]>("SELECT VERSION() AS version");
  assert.match(String(version[0]?.version), /TiDB/);
  stage = "prepare Brainstorm’s separate database";
  const [tables] = await admin.execute<RowDataPacket[]>("SELECT TABLE_NAME AS name FROM information_schema.TABLES WHERE TABLE_SCHEMA=?", [database]);
  const expected = new Set(["studio_schema", "studio_workspaces", "studio_runs", "studio_markets", "studio_validations", "studio_credit_ledger", "studio_credit_reservations"]);
  if (tables.length) {
    assert.ok(tables.some((table) => table.name === "studio_schema"), "Refusing to adopt an unmarked database.");
    assert.ok(tables.every((table) => expected.has(table.name)), "Unexpected tables in the target database.");
    const [marker] = await admin.query<RowDataPacket[]>("SELECT application,version FROM brainstorm_studio.studio_schema WHERE id=1");
    assert.equal(marker[0]?.application, "brainstorm-studio"); assert.ok([0, 1].includes(Number(marker[0]?.version)));
  }
  await admin.query("CREATE DATABASE IF NOT EXISTS brainstorm_studio CHARACTER SET utf8mb4 COLLATE utf8mb4_bin");
  await admin.query("USE brainstorm_studio");
  await admin.query(STUDIO_SCHEMA.find((statement) => statement.startsWith("CREATE TABLE IF NOT EXISTS studio_schema"))!);
  await admin.query("INSERT INTO studio_schema(id,application,version) VALUES(1,'brainstorm-studio',0) ON DUPLICATE KEY UPDATE id=id");
  for (const statement of STUDIO_SCHEMA) await admin.query(statement);

  stage = "create a dedicated application login";
  const username = `${instance.user_prefix}.brainstorm_app`;
  const savedPath = path.join(webRoot, ".data", "tidb-workspace.env");
  const previous = existsSync(savedPath) ? parseEnv(readFileSync(savedPath, "utf8")) : null;
  const previousAddress = previous?.DATABASE_URL ? new URL(previous.DATABASE_URL) : null;
  if (previousAddress) {
    assert.equal(previousAddress.hostname, address.hostname); assert.equal(decodeURIComponent(previousAddress.username), username);
    assert.equal(previousAddress.pathname, `/${database}`);
  }
  const password = previousAddress ? decodeURIComponent(previousAddress.password) : randomBytes(32).toString("hex");
  if (!previousAddress) {
    const [users] = await admin.execute<RowDataPacket[]>("SELECT User FROM mysql.user WHERE User=?", [username]);
    assert.equal(users.length, 0, "A login already exists without matching saved credentials; refusing to reset it.");
  }
  const appAddress = new URL(`mysql://${address.hostname}:4000/${database}`);
  appAddress.username = username; appAddress.password = password;
  if (!previousAddress) privateWrite(savedPath, `DATABASE_URL=${appAddress.href}\n`);
  await admin.query("CREATE USER IF NOT EXISTS ? IDENTIFIED BY ?", [username, password]);
  await admin.query("GRANT SELECT,INSERT,UPDATE,DELETE ON brainstorm_studio.* TO ?", [username]);
  application = await mysql.createConnection({ host: address.hostname, port: 4000, user: username, password, database, ssl: tls, connectTimeout: 20_000 });
  const [identity] = await application.query<RowDataPacket[]>("SELECT DATABASE() AS selectedDatabase");
  assert.equal(identity[0]?.selectedDatabase, database);
  const [grants] = await application.query<RowDataPacket[]>("SHOW GRANTS");
  for (const row of grants) {
    const grant = String(Object.values(row)[0]);
    assert.ok(!/ALL PRIVILEGES|GRANT OPTION|CREATE|ALTER|DROP/i.test(grant), "The app login has excessive permissions.");
    assert.ok(/USAGE ON \*\.\*/.test(grant) || /ON `?brainstorm_studio`?\.\*/.test(grant), "The app login can access another database.");
  }
  stage = "save this project’s private connection";
  const envPath = path.join(webRoot, ".env.local");
  const before = existsSync(envPath) ? readFileSync(envPath, "utf8") : "";
  privateWrite(path.join(webRoot, ".data", `workspace-env-before-tidb-${Date.now()}.env`), before);
  const line = `DATABASE_URL=${appAddress.href}`;
  const after = /^DATABASE_URL=.*$/m.test(before) ? before.replace(/^DATABASE_URL=.*$/m, line) : `${before}\n${line}\n`;
  privateWrite(envPath, after, "w");
  privateWrite(path.join(webRoot, ".data", "tidb-workspace-report.json"), JSON.stringify({ database, plan: instance.service_plan,
    monthlySpendingLimit: 0, tls: true, restrictedLogin: true, websiteDeployed: false }, null, 2), "w");
  console.log(JSON.stringify({ connected: true, database, plan: "Starter", monthlySpendingLimit: 0, tls: true, restrictedLogin: true, websiteDeployed: false }));
} catch (error) {
  // Driver/CLI errors can contain connection strings. Never print raw messages.
  console.error(`TiDB setup failed during ${stage}. Code: ${(error as { code?: string }).code ?? "validation failed"}.`);
  process.exitCode = 1;
} finally { await Promise.allSettled([admin?.end(), application?.end()]); }
