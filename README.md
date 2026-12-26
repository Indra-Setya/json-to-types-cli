# json-to-types-cli

Zero-dependency **JSON → TypeScript interfaces, Zod schemas, and PostgreSQL `CREATE TABLE` DDL generator** for Node.js 18+.

## Features

- **TypeScript Interfaces (`--target ts`)** — Recursively hoists nested objects into named PascalCase interfaces, merges keys across array elements, and detects optional (`?`) and nullable (`| null`) fields.
- **Zod Runtime Schemas (`--target zod`)** — Automatically infers `.uuid()`, `.email()`, `.url()`, `.datetime()`, `.int()`, `.optional()`, and `.nullable()` refinements plus `z.infer<>`.
- **PostgreSQL DDL (`--target sql`)** — Maps fields to `UUID`, `TIMESTAMPTZ`, `BIGINT`, `DOUBLE PRECISION`, `BOOLEAN`, `JSONB`, and `TEXT` with `snake_case` columns and `PRIMARY KEY` on `id`.
- **Pipe Friendly** — Works from file paths or `stdin` (`curl ... | json-to-types`).

## Quick Start

```bash
# Generate TypeScript interfaces from an API response
curl -s https://jsonplaceholder.typicode.com/users | node bin/json-to-types.js --target ts --name User

# Generate a Zod schema from a local JSON file
node bin/json-to-types.js payload.json --target zod --name Order -o order.schema.ts

# Generate PostgreSQL CREATE TABLE DDL
node bin/json-to-types.js employees.json --target sql --name employees
```

## Programmatic API

```js
import { generateTypeScript, generateZod, generatePostgresDDL } from "json-to-types-cli";

const sample = { id: "550e8400-e29b-41d4-a716-446655440000", email: "dev@example.com", active: true };
console.log(generateTypeScript(sample, "Account"));
console.log(generateZod(sample, "Account"));
console.log(generatePostgresDDL(sample, "accounts"));
```

## Running Tests

```bash
npm test
```

## License

MIT © 2026 Indra Setya Ari Irawan
