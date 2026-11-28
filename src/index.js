/**
 * Zero-dependency JSON -> TypeScript Interfaces, Zod Schemas, and PostgreSQL DDL generator.
 */

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const URL_RE = /^https?:\/\/[^\s/$.?#].[^\s]*$/i;

export function toPascalCase(str) {
  return String(str)
    .replace(/[^a-zA-Z0-9]+/g, " ")
    .trim()
    .split(/\s+/)
    .map((w) => (w ? w[0].toUpperCase() + w.slice(1) : ""))
    .join("") || "Root";
}

export function toSnakeCase(str) {
  return String(str)
    .replace(/([a-z0-9])([A-Z])/g, "$1_$2")
    .replace(/[^a-zA-Z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .toLowerCase() || "table_name";
}

function singularize(name) {
  if (name.endsWith("ies") && name.length > 3) return name.slice(0, -3) + "y";
  if (name.endsWith("s") && !name.endsWith("ss") && name.length > 2) return name.slice(0, -1);
  return name;
}

function isPlainObject(v) {
  return v !== null && typeof v === "object" && !Array.isArray(v);
}

function inferStringFormat(val) {
  if (UUID_RE.test(val)) return "uuid";
  if (ISO_DATE_RE.test(val)) return "datetime";
  if (EMAIL_RE.test(val)) return "email";
  if (URL_RE.test(val)) return "url";
  return "plain";
}

/**
 * Infer a normalized IR node from a list of JSON sample values.
 */
function inferNode(samples, nameHint) {
  const nullable = samples.some((v) => v === null || v === undefined);
  const defined = samples.filter((v) => v !== null && v !== undefined);

  if (defined.length === 0) {
    return { kind: "unknown", nullable: true };
  }

  if (defined.every((v) => typeof v === "boolean")) {
    return { kind: "boolean", nullable };
  }
  if (defined.every((v) => typeof v === "number")) {
    const integer = defined.every((v) => Number.isInteger(v));
    return { kind: "number", integer, nullable };
  }
  if (defined.every((v) => typeof v === "string")) {
    const formats = new Set(defined.map(inferStringFormat));
    const format = formats.size === 1 ? [...formats][0] : "plain";
    return { kind: "string", format, nullable };
  }
  if (defined.every(Array.isArray)) {
    const flattened = defined.flat();
    const itemName = singularize(nameHint);
    const element = flattened.length > 0 ? inferNode(flattened, itemName) : { kind: "unknown", nullable: false };
    return { kind: "array", element, nullable };
  }
  if (defined.every(isPlainObject)) {
    const keyCounts = new Map();
    const keySamples = new Map();
    for (const obj of defined) {
      for (const [k, v] of Object.entries(obj)) {
        keyCounts.set(k, (keyCounts.get(k) || 0) + 1);
        if (!keySamples.has(k)) keySamples.set(k, []);
        keySamples.get(k).push(v);
      }
    }
    const fields = [];
    for (const [k, vals] of keySamples.entries()) {
      const optional = keyCounts.get(k) < defined.length;
      const node = inferNode(vals, toPascalCase(k));
      fields.push({ key: k, optional, node });
    }
    return { kind: "object", name: toPascalCase(nameHint), fields, nullable };
  }

  // Mixed union fallback
  const variants = [];
  const seen = new Set();
  for (const v of defined) {
    const sub = inferNode([v], nameHint);
    const sig = sub.kind;
    if (!seen.has(sig)) {
      seen.add(sig);
      variants.push(sub);
    }
  }
  return { kind: "union", variants, nullable };
}

function formatPropKey(key) {
  return /^[a-zA-Z_$][a-zA-Z0-9_$]*$/.test(key) ? key : JSON.stringify(key);
}

export function generateTypeScript(data, rootName = "Root") {
  const rootNode = inferNode([data], rootName);
  const interfaces = [];
  const usedNames = new Set();

  function allocName(base) {
    let candidate = toPascalCase(base);
    let idx = 2;
    while (usedNames.has(candidate)) {
      candidate = `${toPascalCase(base)}${idx++}`;
    }
    usedNames.add(candidate);
    return candidate;
  }

  function renderType(node, hint) {
    let base;
    switch (node.kind) {
      case "string":
        base = "string";
        break;
      case "number":
        base = "number";
        break;
      case "boolean":
        base = "boolean";
        break;
      case "unknown":
        return "unknown";
      case "array": {
        const inner = renderType(node.element, singularize(hint));
        base = inner.includes("|") ? `(${inner})[]` : `${inner}[]`;
        break;
      }
      case "object": {
        const ifaceName = allocName(node.name || hint);
        const lines = [`export interface ${ifaceName} {`];
        for (const f of node.fields) {
          const propType = renderType(f.node, f.key);
          const opt = f.optional ? "?" : "";
          lines.push(`  ${formatPropKey(f.key)}${opt}: ${propType};`);
        }
        lines.push("}");
        interfaces.push(lines.join("\n"));
        base = ifaceName;
        break;
      }
      case "union":
        base = node.variants.map((v) => renderType(v, hint)).join(" | ");
        break;
      default:
        base = "unknown";
    }
    return node.nullable ? `${base} | null` : base;
  }

  if (rootNode.kind === "object") {
    renderType(rootNode, rootName);
    return interfaces.reverse().join("\n\n") + "\n";
  }

  const rootType = renderType(rootNode, rootName);
  const blocks = [...interfaces.reverse(), `export type ${toPascalCase(rootName)} = ${rootType};`];
  return blocks.join("\n\n") + "\n";
}

export function generateZod(data, rootName = "Root") {
  const rootNode = inferNode([data], rootName);

  function renderZod(node, indent = 0) {
    const pad = "  ".repeat(indent);
    let expr;
    switch (node.kind) {
      case "string":
        if (node.format === "uuid") expr = "z.string().uuid()";
        else if (node.format === "email") expr = "z.string().email()";
        else if (node.format === "url") expr = "z.string().url()";
        else if (node.format === "datetime") expr = "z.string().datetime()";
        else expr = "z.string()";
        break;
      case "number":
        expr = node.integer ? "z.number().int()" : "z.number()";
        break;
      case "boolean":
        expr = "z.boolean()";
        break;
      case "array":
        expr = `z.array(${renderZod(node.element, indent)})`;
        break;
      case "object": {
        const innerLines = node.fields.map((f) => {
          let fieldExpr = renderZod(f.node, indent + 1);
          if (f.optional) fieldExpr += ".optional()";
          return `${pad}  ${formatPropKey(f.key)}: ${fieldExpr},`;
        });
        expr = `z.object({\n${innerLines.join("\n")}\n${pad}})`;
        break;
      }
      case "union":
        expr = `z.union([${node.variants.map((v) => renderZod(v, indent)).join(", ")}])`;
        break;
      default:
        expr = "z.unknown()";
    }
    return node.nullable && node.kind !== "unknown" ? `${expr}.nullable()` : expr;
  }

  const schemaName = `${toPascalCase(rootName)}Schema`;
  const typeName = toPascalCase(rootName);
  return [
    'import { z } from "zod";',
    "",
    `export const ${schemaName} = ${renderZod(rootNode, 0)};`,
    "",
    `export type ${typeName} = z.infer<typeof ${schemaName}>;`,
    "",
  ].join("\n");
}

export function generatePostgresDDL(data, tableName = "records") {
  const sampleObj = Array.isArray(data) ? data : [data];
  const node = inferNode(sampleObj, tableName);
  if (node.kind !== "array" && node.kind !== "object") {
    throw new Error("PostgreSQL DDL generation requires a JSON object or array of objects");
  }
  const objNode = node.kind === "array" ? node.element : node;
  if (objNode.kind !== "object") {
    throw new Error("PostgreSQL DDL generation requires JSON object rows");
  }

  const tbl = toSnakeCase(tableName);
  const colLines = [];

  for (const f of objNode.fields) {
    const colName = toSnakeCase(f.key);
    let sqlType = "TEXT";
    const n = f.node;
    if (n.kind === "boolean") sqlType = "BOOLEAN";
    else if (n.kind === "number") sqlType = n.integer ? "BIGINT" : "DOUBLE PRECISION";
    else if (n.kind === "string") {
      if (n.format === "uuid") sqlType = "UUID";
      else if (n.format === "datetime") sqlType = "TIMESTAMPTZ";
      else sqlType = "TEXT";
    } else if (n.kind === "object" || n.kind === "array") {
      sqlType = "JSONB";
    }

    const notNull = !f.optional && !n.nullable ? " NOT NULL" : "";
    const pk = colName === "id" ? " PRIMARY KEY" : "";
    colLines.push(`  "${colName}" ${sqlType}${notNull}${pk}`);
  }

  return `CREATE TABLE IF NOT EXISTS "${tbl}" (\n${colLines.join(",\n")}\n);\n`;
}
