import { describe, expect, it } from "vitest";
import { mysqlOptions } from "./studio-sql";

describe("isolated TiDB connection", () => {
  it.each(["other_app", "other_app_test", "mysql", "test"])("rejects an unrelated database: %s", (database) => {
    expect(() => mysqlOptions(`mysql://app:test@example.tidbcloud.com:4000/${database}`)).toThrow("isolated");
  });
  it("always verifies remote TLS, including when a URL asks to disable it", () => {
    const options = mysqlOptions("mysql://app:test@example.tidbcloud.com:4000/brainstorm_studio?ssl=false");
    expect(options.ssl).toEqual({ rejectUnauthorized: true }); expect(options.multipleStatements).toBe(false);
  });
  it("allows the loopback test database without requiring a cloud certificate", () => {
    expect(mysqlOptions("mysql://root:test@127.0.0.1:55306/brainstorm_test").ssl).toBeUndefined();
  });
});
