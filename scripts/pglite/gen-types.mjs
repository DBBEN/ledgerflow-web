// Generates src/lib/db.types.ts from the migrated PGlite database in the same shape as
// `supabase gen types typescript` (Tables/Views/Functions/Enums + helper types). Used while
// Docker isn't available; `npm run db:types` (Supabase CLI) produces the reference output.

import { writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createDatabase } from "./run-db-tests.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const out = join(root, "src/lib/db.types.ts");

const db = await createDatabase();
const q = async (sql) => (await db.query(sql)).rows;

const enums = await q(`
  select t.typname as name, array_agg(e.enumlabel order by e.enumsortorder) as labels
  from pg_type t join pg_enum e on e.enumtypid = t.oid join pg_namespace n on n.oid = t.typnamespace
  where n.nspname = 'public' group by t.typname order by t.typname`);
const enumNames = new Set(enums.map((e) => e.name));

function tsType(udt, isArray = false) {
  const base = (() => {
    if (enumNames.has(udt)) return `Database["public"]["Enums"]["${udt}"]`;
    switch (udt) {
      case "int2": case "int4": case "int8": case "float4": case "float8": case "numeric": return "number";
      case "bool": return "boolean";
      case "json": case "jsonb": return "Json";
      case "void": return "undefined";
      // Same as the Supabase CLI: range and other non-JSON-native types are untyped.
      case "daterange": case "tsrange": case "tstzrange": case "int4range": case "numrange": return "unknown";
      default: return "string";
    }
  })();
  return isArray ? `${base}[]` : base;
}

const columns = await q(`
  select c.relname as table_name, c.relkind as kind, a.attname as column_name, a.attnum,
         t.typname as udt, t.typcategory = 'A' as is_array, et.typname as elem_udt,
         not a.attnotnull as nullable, a.atthasdef or a.attidentity <> '' as has_default
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
  join pg_attribute a on a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped
  join pg_type t on t.oid = a.atttypid
  left join pg_type et on et.oid = t.typelem
  where n.nspname = 'public' and c.relkind in ('r', 'v')
  order by c.relname, a.attnum`);

const fks = await q(`
  select con.conname, src.relname as table_name, dst.relname as referenced,
         array(select attname from pg_attribute where attrelid = con.conrelid and attnum = any (con.conkey) order by array_position(con.conkey, attnum)) as cols,
         array(select attname from pg_attribute where attrelid = con.confrelid and attnum = any (con.confkey) order by array_position(con.confkey, attnum)) as ref_cols,
         exists (select 1 from pg_constraint u where u.conrelid = con.conrelid and u.contype in ('u', 'p')
                 and u.conkey::int[] @> con.conkey::int[] and u.conkey::int[] <@ con.conkey::int[]) as one_to_one
  from pg_constraint con
  join pg_class src on src.oid = con.conrelid join pg_namespace sn on sn.oid = src.relnamespace
  join pg_class dst on dst.oid = con.confrelid join pg_namespace dn on dn.oid = dst.relnamespace
  where con.contype = 'f' and sn.nspname = 'public' and dn.nspname = 'public'
  order by src.relname, con.conname`);

const functions = await q(`
  select p.proname as name, p.proretset as returns_set, rt.typname as ret_udt, rt.typtype as ret_kind,
         coalesce(p.proargnames, '{}') as arg_names, coalesce(p.proargmodes::text[], '{}') as arg_modes,
         array(select t.typname from unnest(coalesce(p.proallargtypes, p.proargtypes::oid[])) with ordinality as x(oid, ord)
               join pg_type t on t.oid = x.oid order by ord) as arg_types,
         p.pronargs as nargs, p.pronargdefaults as ndefaults
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace join pg_type rt on rt.oid = p.prorettype
  where n.nspname = 'public' and p.prokind = 'f' and rt.typname <> 'trigger'
  order by p.proname`);

const relations = new Map();
for (const c of columns) {
  if (!relations.has(c.table_name)) relations.set(c.table_name, { kind: c.kind, cols: [] });
  relations.get(c.table_name).cols.push(c);
}

const ind = (n) => "  ".repeat(n);
function rowType(cols, depth) {
  return `{\n${cols.map((c) => `${ind(depth + 1)}${c.column_name}: ${tsType(c.is_array ? c.elem_udt : c.udt, c.is_array)}${c.nullable ? " | null" : ""}`).join("\n")}\n${ind(depth)}}`;
}
function writeType(cols, depth, optionalAll) {
  return `{\n${cols.map((c) => {
    const optional = optionalAll || c.nullable || c.has_default;
    return `${ind(depth + 1)}${c.column_name}${optional ? "?" : ""}: ${tsType(c.is_array ? c.elem_udt : c.udt, c.is_array)}${c.nullable ? " | null" : ""}`;
  }).join("\n")}\n${ind(depth)}}`;
}
function relationships(table, depth) {
  const list = fks.filter((f) => f.table_name === table);
  if (!list.length) return "[]";
  return `[\n${list.map((f) => `${ind(depth + 1)}{\n${ind(depth + 2)}foreignKeyName: "${f.conname}"\n${ind(depth + 2)}columns: [${f.cols.map((c) => `"${c}"`).join(", ")}]\n${ind(depth + 2)}isOneToOne: ${f.one_to_one}\n${ind(depth + 2)}referencedRelation: "${f.referenced}"\n${ind(depth + 2)}referencedColumns: [${f.ref_cols.map((c) => `"${c}"`).join(", ")}]\n${ind(depth + 1)}},`).join("\n")}\n${ind(depth)}]`;
}

const tables = [...relations].filter(([, r]) => r.kind === "r");
const views = [...relations].filter(([, r]) => r.kind === "v");

function functionReturn(f, depth) {
  if (f.ret_kind === "c") {
    const rel = relations.get(f.ret_udt);
    const shape = rel ? rowType(rel.cols, depth) : "Json";
    return f.returns_set ? `${shape}[]` : shape;
  }
  if (f.arg_modes.includes("t")) {
    const outs = f.arg_names.map((n, i) => ({ n, mode: f.arg_modes[i], t: f.arg_types[i] })).filter((a) => a.mode === "t");
    return `{\n${outs.map((a) => `${ind(depth + 1)}${a.n}: ${tsType(a.t)}`).join("\n")}\n${ind(depth)}}[]`;
  }
  const base = tsType(f.ret_udt);
  return f.returns_set ? `${base}[]` : base;
}
function functionArgs(f, depth) {
  const ins = f.arg_names
    .map((n, i) => ({ n, mode: f.arg_modes[i] ?? "i", t: f.arg_types[i] }))
    .filter((a) => a.mode === "i" || a.mode === "b");
  if (!ins.length) return "never";
  const firstDefault = f.nargs - f.ndefaults;
  return `{\n${ins.map((a, i) => `${ind(depth + 1)}${a.n}${i >= firstDefault ? "?" : ""}: ${tsType(a.t)}`).join("\n")}\n${ind(depth)}}`;
}

const src = `// Generated by scripts/pglite/gen-types.mjs from supabase/migrations. Do not edit.
// Same shape as \`supabase gen types typescript\`; regenerate with \`npm run db:types:pglite\`.

export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  __InternalSupabase: {
    PostgrestVersion: "13"
  }
  public: {
    Tables: {
${tables.map(([name, r]) => `      ${name}: {
        Row: ${rowType(r.cols, 4)}
        Insert: ${writeType(r.cols, 4, false)}
        Update: ${writeType(r.cols, 4, true)}
        Relationships: ${relationships(name, 4)}
      }`).join("\n")}
    }
    Views: {
${views.map(([name, r]) => `      ${name}: {
        Row: ${rowType(r.cols.map((c) => ({ ...c, nullable: true })), 4)}
        Relationships: []
      }`).join("\n")}
    }
    Functions: {
${functions.map((f) => `      ${f.name}: {
        Args: ${functionArgs(f, 4)}
        Returns: ${functionReturn(f, 4)}
      }`).join("\n")}
    }
    Enums: {
${enums.map((e) => `      ${e.name}: ${e.labels.map((l) => `"${l}"`).join(" | ")}`).join("\n")}
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type PublicSchema = Database["public"]

export type Tables<T extends keyof PublicSchema["Tables"]> = PublicSchema["Tables"][T]["Row"]
export type TablesInsert<T extends keyof PublicSchema["Tables"]> = PublicSchema["Tables"][T]["Insert"]
export type TablesUpdate<T extends keyof PublicSchema["Tables"]> = PublicSchema["Tables"][T]["Update"]
export type Views<T extends keyof PublicSchema["Views"]> = PublicSchema["Views"][T]["Row"]
export type Enums<T extends keyof PublicSchema["Enums"]> = PublicSchema["Enums"][T]

export const Constants = {
  public: {
    Enums: {
${enums.map((e) => `      ${e.name}: [${e.labels.map((l) => `"${l}"`).join(", ")}],`).join("\n")}
    },
  },
} as const
`;

writeFileSync(out, src);
await db.close();
console.log(`wrote ${out}`);
