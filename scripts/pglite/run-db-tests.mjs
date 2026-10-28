// Applies supabase/migrations to an in-process Postgres (PGlite) with a Supabase shim, then
// runs every supabase/tests/*.sql pgTAP file and reports TAP results. Lets migrations and
// RLS tests run without Docker; `supabase test db` remains the reference runner.
//
// Usage: node scripts/pglite/run-db-tests.mjs [--seed] [test-file-filter]

import { readFileSync, readdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import { btree_gist } from "@electric-sql/pglite/contrib/btree_gist";
import { pg_trgm } from "@electric-sql/pglite/contrib/pg_trgm";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "../..");
const args = process.argv.slice(2);
const withSeed = args.includes("--seed");
const filter = args.find((a) => !a.startsWith("--"));

// Inlines psql `\ir <file>` includes relative to the including file.
function readSql(path) {
  return readFileSync(path, "utf8").replace(/^\\ir\s+(\S+)\s*$/gm, (_, rel) =>
    readSql(join(dirname(path), rel)),
  );
}

export async function createDatabase({ seed = false } = {}) {
  const db = await PGlite.create({ extensions: { btree_gist, pg_trgm, pgcrypto } });
  await db.exec(readSql(join(here, "supabase-shim.sql")));
  await db.exec(readSql(join(here, "pgtap-shim.sql")));

  const migrationsDir = join(root, "supabase/migrations");
  for (const file of readdirSync(migrationsDir).filter((f) => f.endsWith(".sql")).sort()) {
    try {
      await db.exec(readSql(join(migrationsDir, file)));
    } catch (error) {
      throw new Error(`Migration ${file} failed: ${error.message}`);
    }
  }
  if (seed) {
    try {
      await db.exec(readSql(join(root, "supabase/seed.sql")));
    } catch (error) {
      throw new Error(`seed.sql failed: ${error.message}`);
    }
  }
  return db;
}

async function main() {
  const testsDir = join(root, "supabase/tests");
  const files = readdirSync(testsDir)
    .filter((f) => f.endsWith(".sql") && (!filter || f.includes(filter)))
    .sort();

  let failedFiles = 0;
  let totalTests = 0;
  for (const file of files) {
    const db = await createDatabase({ seed: withSeed });
    let lines = [];
    let error = null;
    try {
      const results = await db.exec(readSql(join(testsDir, file)));
      for (const result of results) {
        for (const row of result.rows) {
          for (const value of Object.values(row)) {
            if (typeof value === "string") lines.push(...value.split("\n"));
          }
        }
      }
    } catch (e) {
      error = e;
    }
    await db.close();

    const plan = lines.find((l) => /^1\.\.\d+$/.test(l));
    const planned = plan ? Number(plan.slice(3)) : 0;
    const ran = lines.filter((l) => /^(not )?ok \d+/.test(l)).length;
    const failures = lines.filter((l) => l.startsWith("not ok") || l.startsWith("# Looks like"));
    const ok = !error && failures.length === 0 && planned === ran && planned > 0;
    totalTests += ran;
    console.log(`${ok ? "PASS" : "FAIL"} ${file} (${ran}/${planned})`);
    if (!ok) {
      failedFiles++;
      for (const [i, l] of lines.entries()) {
        if (l.startsWith("not ok")) {
          console.log(`  ${l}`);
          for (const d of lines.slice(i + 1)) {
            if (!d.startsWith("#") || d.startsWith("# Looks like")) break;
            console.log(`    ${d}`);
          }
        } else if (l.startsWith("# Looks like")) {
          console.log(`  ${l}`);
        }
      }
      if (error) console.log(`  error: ${error.message}`);
    }
  }
  console.log(`\n${files.length - failedFiles}/${files.length} files passed, ${totalTests} assertions run`);
  process.exit(failedFiles ? 1 : 0);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => {
    console.error(e.message);
    process.exit(1);
  });
}
