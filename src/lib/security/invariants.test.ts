import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const root = process.cwd();

function walk(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return walk(path);
    return path;
  });
}

describe("sécurité statique", () => {
  it("active le RLS sur chaque table publique", () => {
    const dir = join(root, "supabase", "migrations");
    const sql = readdirSync(dir)
      .filter((name) => name.endsWith(".sql"))
      .map((name) => readFileSync(join(dir, name), "utf8"))
      .join("\n")
      .toLowerCase();
    const tables = [
      ...sql.matchAll(/create table (?:if not exists )?public\.([a-z_]+)/g),
    ].map((match) => match[1]);
    expect(tables.length).toBeGreaterThan(10);
    for (const table of tables) {
      expect(sql).toContain("alter table public." + table + " enable row level security");
    }
  });

  it("n'expose pas de clé privilégiée dans le code source", () => {
    const files = walk(join(root, "src")).filter(
      (path) => /\.(ts|tsx)$/.test(path) && !path.endsWith("invariants.test.ts")
    );
    for (const path of files) {
      const text = readFileSync(path, "utf8");
      expect(text).not.toMatch(/SERVICE_ROLE|service_role/);
      expect(text).not.toMatch(/supabase[_-]?secret/i);
    }
  });
});
