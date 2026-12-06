#!/usr/bin/env node
import fs from "node:fs";
import { generatePostgresDDL, generateTypeScript, generateZod } from "../src/index.js";

function usage() {
  console.log(`json-to-types — Generate TypeScript interfaces, Zod schemas, or PostgreSQL DDL from JSON

Usage:
  json-to-types <file.json> [options]
  cat payload.json | json-to-types [options]

Options:
  --target <ts|zod|sql>   Output target [default: ts]
  --name <RootName>       Root type/schema/table name [default: Root]
  -o, --out <file>        Write output to file instead of stdout
  -h, --help              Show this help message
`);
}

function readInput(filePath) {
  if (filePath) {
    return fs.readFileSync(filePath, "utf8");
  }
  return fs.readFileSync(0, "utf8");
}

function main() {
  const argv = process.argv.slice(2);
  if (argv.includes("-h") || argv.includes("--help")) {
    usage();
    process.exit(0);
  }

  let filePath = "";
  let target = "ts";
  let name = "Root";
  let outFile = "";

  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--target" && argv[i + 1]) target = argv[++i].toLowerCase();
    else if (a === "--name" && argv[i + 1]) name = argv[++i];
    else if ((a === "-o" || a === "--out") && argv[i + 1]) outFile = argv[++i];
    else if (!a.startsWith("-") && !filePath) filePath = a;
  }

  try {
    const raw = readInput(filePath);
    const parsed = JSON.parse(raw);
    let output;
    if (target === "ts" || target === "typescript") {
      output = generateTypeScript(parsed, name);
    } else if (target === "zod") {
      output = generateZod(parsed, name);
    } else if (target === "sql" || target === "postgres") {
      output = generatePostgresDDL(parsed, name);
    } else {
      throw new Error(`Unsupported target "${target}". Use ts, zod, or sql.`);
    }

    if (outFile) {
      fs.writeFileSync(outFile, output, "utf8");
    } else {
      process.stdout.write(output);
    }
  } catch (err) {
    console.error(`Error: ${err.message}`);
    process.exit(1);
  }
}

main();
