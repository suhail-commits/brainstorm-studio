/** MySQL 8 / TiDB schema. Applied only inside Brainstorm's own database. */
export const STUDIO_SCHEMA = [
  `CREATE TABLE IF NOT EXISTS studio_workspaces (
    id VARCHAR(36) PRIMARY KEY, owner CHAR(64) NOT NULL, data JSON NOT NULL,
    updated_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    INDEX studio_workspace_owner(owner, updated_at)
  ) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin`,
  `CREATE TABLE IF NOT EXISTS studio_runs (
    id VARCHAR(36) PRIMARY KEY, workspace_id VARCHAR(36) NOT NULL, status VARCHAR(20) NOT NULL,
    data JSON NOT NULL, created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    active_workspace_id VARCHAR(36) GENERATED ALWAYS AS (CASE WHEN status='running' THEN workspace_id ELSE NULL END) STORED,
    UNIQUE KEY studio_one_active_run(active_workspace_id), INDEX studio_run_workspace(workspace_id,created_at),
    CONSTRAINT studio_run_parent FOREIGN KEY(workspace_id) REFERENCES studio_workspaces(id)
  ) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin`,
  `CREATE TABLE IF NOT EXISTS studio_markets (id VARCHAR(100) PRIMARY KEY, data JSON NOT NULL, dossier JSON)
    CHARACTER SET utf8mb4 COLLATE utf8mb4_bin`,
  `CREATE TABLE IF NOT EXISTS studio_validations (id VARCHAR(100) PRIMARY KEY, data JSON NOT NULL)
    CHARACTER SET utf8mb4 COLLATE utf8mb4_bin`,
  `CREATE TABLE IF NOT EXISTS studio_credit_ledger (
    key_hash CHAR(64) NOT NULL, month CHAR(7) NOT NULL, floor INT NOT NULL DEFAULT 0, key_floor INT NOT NULL DEFAULT 0,
    plan_limit INT NOT NULL DEFAULT 0, key_limit INT, checked_at BIGINT NOT NULL DEFAULT 0,
    PRIMARY KEY(key_hash,month)
  ) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin`,
  `CREATE TABLE IF NOT EXISTS studio_credit_reservations (
    id VARCHAR(36) PRIMARY KEY, run_id VARCHAR(36) NOT NULL, key_hash CHAR(64) NOT NULL, month CHAR(7) NOT NULL,
    credits INT NOT NULL, created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    INDEX studio_credit_run(run_id),
    CONSTRAINT studio_credit_parent FOREIGN KEY(run_id) REFERENCES studio_runs(id)
  ) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin`,
  `CREATE TABLE IF NOT EXISTS studio_schema (id INT PRIMARY KEY, application VARCHAR(60) NOT NULL, version INT NOT NULL)
    CHARACTER SET utf8mb4 COLLATE utf8mb4_bin`,
  `INSERT INTO studio_schema(id,application,version) VALUES(1,'brainstorm-studio',1)
    ON DUPLICATE KEY UPDATE version=VALUES(version)`,
];
