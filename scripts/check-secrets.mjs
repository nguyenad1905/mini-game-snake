#!/usr/bin/env node
/**
 * Secret gate: fails when a real-looking secret is committed in a tracked file.
 *
 * Rules (plan chuẩn §6 / §13):
 * - `TYPESAFE_API_KEY=<value>` with a non-empty value is a failure.
 * - Common token shapes (`sk-...`, long `Bearer <token>` literals, private keys) fail too.
 * - Placeholders and test fixtures are allowed, so the gate never blocks a normal PR.
 *
 * The script NEVER prints a secret value: only the file, the line number and the
 * rule that matched (log redaction, plan §6.3).
 *
 * Zero dependencies: it only uses node builtins and `git ls-files`.
 */
import { execFileSync } from 'node:child_process';
import { readFileSync, statSync } from 'node:fs';
import { extname } from 'node:path';

const TEXT_EXTENSIONS = new Set([
  '.ts',
  '.tsx',
  '.js',
  '.mjs',
  '.cjs',
  '.jsx',
  '.json',
  '.md',
  '.yml',
  '.yaml',
  '.txt',
  '.env',
  '.example',
  '.html',
  '.css',
  '.sh',
  '.ps1',
]);

const PLACEHOLDER_HINTS = [
  'test',
  'fake',
  'dummy',
  'example',
  'placeholder',
  'changeme',
  'your-',
  'yourkey',
  'not-a-real',
  'xxxx',
  'replace',
  'redacted',
  'todo',
  'abc123',
  'secret-key',
];

/** A value counts as "filled in" only when it looks like a real credential. */
function looksFilled(value) {
  const trimmed = value.trim();
  if (trimmed.length < 8) return false;
  if (!/^[A-Za-z0-9._~+/=-]+$/.test(trimmed)) return false;
  const lower = trimmed.toLowerCase();
  return !PLACEHOLDER_HINTS.some((hint) => lower.includes(hint));
}

const RULES = [
  {
    id: 'typesafe-api-key',
    pattern: /TYPESAFE_API_KEY\s*=\s*["']?([^\s"'`]+)["']?/g,
    extract: (match) => match[1],
  },
  {
    id: 'openai-style-token',
    pattern: /\bsk-[A-Za-z0-9_-]{16,}\b/g,
    extract: (match) => match[0],
  },
  {
    id: 'bearer-literal',
    pattern: /\bBearer\s+([A-Za-z0-9._~+/=-]{24,})\b/g,
    extract: (match) => match[1],
  },
  {
    id: 'private-key-block',
    pattern: /-----BEGIN [A-Z ]*PRIVATE KEY-----/g,
    extract: (match) => match[0],
  },
];

function trackedFiles() {
  const output = execFileSync('git', ['ls-files', '-z'], { encoding: 'utf8' });
  return output.split('\0').filter((name) => name.length > 0);
}

function shouldScan(name) {
  if (name.includes('/node_modules/') || name.startsWith('dist/')) return false;
  const extension = extname(name).toLowerCase();
  if (extension === '') return name === '.env' || name.startsWith('.env.');
  return TEXT_EXTENSIONS.has(extension);
}

function scanFile(name) {
  let content;
  try {
    if (statSync(name).size > 2 * 1024 * 1024) return [];
    content = readFileSync(name, 'utf8');
  } catch {
    return [];
  }

  const findings = [];
  const lines = content.split(/\r?\n/);
  lines.forEach((line, index) => {
    for (const rule of RULES) {
      rule.pattern.lastIndex = 0;
      let match = rule.pattern.exec(line);
      while (match !== null) {
        const value = rule.extract(match);
        if (rule.id === 'private-key-block' || looksFilled(value)) {
          findings.push({ file: name, line: index + 1, rule: rule.id });
        }
        match = rule.pattern.exec(line);
      }
    }
  });
  return findings;
}

const findings = [];
for (const name of trackedFiles()) {
  if (shouldScan(name)) findings.push(...scanFile(name));
}

if (findings.length > 0) {
  console.error('[check-secrets] Secret-like values found in tracked files:');
  for (const finding of findings) {
    console.error(`  ${finding.file}:${finding.line}  rule=${finding.rule}`);
  }
  console.error('[check-secrets] Values are redacted on purpose. Remove or replace them.');
  process.exit(1);
}

console.log('[check-secrets] OK: no secret-like value in tracked files.');
