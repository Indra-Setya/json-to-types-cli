import test from "node:test";
import assert from "node:assert/strict";
import { generatePostgresDDL, generateTypeScript, generateZod } from "../src/index.js";

const SAMPLE_EMPLOYEES = [
  {
    id: "550e8400-e29b-41d4-a716-446655440000",
    email: "indra@example.com",
    website: "https://example.com",
    age: 24,
    score: 98.5,
    isActive: true,
    department: { code: "ENG", name: "Engineering" },
    tags: ["backend", "devops"],
    createdAt: "2026-11-15T08:30:00Z",
    deletedAt: null,
  },
  {
    id: "123e4567-e89b-12d3-a456-426614174000",
    email: "siti@example.com",
    website: "https://siti.dev",
    age: 27,
    score: 95.0,
    isActive: false,
    department: { code: "HR", name: "People Ops" },
    tags: ["hris"],
    nickname: "Siti",
    createdAt: "2026-11-16T09:00:00Z",
    deletedAt: null,
  },
];

test("generateTypeScript hoists nested interfaces and marks optional keys", () => {
  const ts = generateTypeScript(SAMPLE_EMPLOYEES, "Employee");
  assert.match(ts, /export interface Department \{/);
  assert.match(ts, /code: string;/);
  assert.match(ts, /nickname\?: string;/);
  assert.match(ts, /export type Employee = /);
});

test("generateZod detects uuid, email, url, datetime, int, and optional refinements", () => {
  const zod = generateZod(SAMPLE_EMPLOYEES[0], "Employee");
  assert.match(zod, /import \{ z \} from "zod";/);
  assert.match(zod, /id: z\.string\(\)\.uuid\(\)/);
  assert.match(zod, /email: z\.string\(\)\.email\(\)/);
  assert.match(zod, /website: z\.string\(\)\.url\(\)/);
  assert.match(zod, /age: z\.number\(\)\.int\(\)/);
  assert.match(zod, /createdAt: z\.string\(\)\.datetime\(\)/);
  assert.match(zod, /export type Employee = z\.infer<typeof EmployeeSchema>;/);
});

test("generatePostgresDDL maps UUID, TIMESTAMPTZ, BIGINT, DOUBLE PRECISION, BOOLEAN, JSONB", () => {
  const sql = generatePostgresDDL(SAMPLE_EMPLOYEES, "employees");
  assert.match(sql, /CREATE TABLE IF NOT EXISTS "employees"/);
  assert.match(sql, /"id" UUID NOT NULL PRIMARY KEY/);
  assert.match(sql, /"age" BIGINT NOT NULL/);
  assert.match(sql, /"score" DOUBLE PRECISION NOT NULL/);
  assert.match(sql, /"is_active" BOOLEAN NOT NULL/);
  assert.match(sql, /"department" JSONB NOT NULL/);
  assert.match(sql, /"created_at" TIMESTAMPTZ NOT NULL/);
  assert.match(sql, /"nickname" TEXT\b(?! NOT NULL)/);
});
