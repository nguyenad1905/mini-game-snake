import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const CURRENT_DIR = dirname(fileURLToPath(import.meta.url));
const PROJECT_DIR = resolve(CURRENT_DIR, '../..');
const CORE_DIR = resolve(PROJECT_DIR, 'src/core');
const UI_DIR = resolve(PROJECT_DIR, 'src/ui');
const PLATFORM_DIR = resolve(PROJECT_DIR, 'src/platform');

/** Browser and I/O identifiers that must never appear in the pure core. */
const DOM_IDENTIFIERS = [
  'window',
  'document',
  'localStorage',
  'requestAnimationFrame',
  'HTMLCanvasElement',
  'navigator',
  'fetch',
  'setTimeout',
  'setInterval',
  'XMLHttpRequest',
] as const;

/** Core modules the engine layer is built on. */
const REQUIRED_CORE_FILES = [
  'types.ts',
  'constants.ts',
  'random.ts',
  'food.ts',
  'engine.ts',
  'input.ts',
  'score.ts',
] as const;

/** Matches the module specifier of every import statement. */
const IMPORT_PATTERN = /(?:^|\n)\s*import\s+(?:[^'"]*?\s+from\s+)?['"]([^'"]+)['"]/g;

/** Lists every TypeScript file under src/core, including nested modules. */
function listCoreFiles(directory: string = CORE_DIR): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      const nested = listCoreFiles(resolve(directory, entry.name));
      files.push(...nested.map((name) => join(entry.name, name)));
    } else if (entry.isFile() && entry.name.endsWith('.ts')) {
      files.push(entry.name);
    }
  }
  return files.sort();
}

function readCoreFile(name: string): string {
  return readFileSync(resolve(CORE_DIR, name), 'utf8');
}

/**
 * Removes comments and string literals from the source.
 *
 * The purity guard only looks at executable code, so a word that appears in
 * a comment or inside a string does not raise a false positive.
 */
function stripCommentsAndLiterals(source: string): string {
  let result = '';
  let index = 0;

  while (index < source.length) {
    const char = source[index];
    const next = source[index + 1];

    if (char === '/' && next === '/') {
      while (index < source.length && source[index] !== '\n') index += 1;
      continue;
    }

    if (char === '/' && next === '*') {
      index += 2;
      while (index < source.length && !(source[index] === '*' && source[index + 1] === '/')) {
        index += 1;
      }
      index += 2;
      continue;
    }

    if (char === '"' || char === "'" || char === '`') {
      const quote = char;
      index += 1;
      while (index < source.length) {
        if (source[index] === '\\') {
          index += 2;
          continue;
        }
        if (source[index] === quote) {
          index += 1;
          break;
        }
        index += 1;
      }
      result += ' ';
      continue;
    }

    result += char;
    index += 1;
  }

  return result;
}

function listImportSpecifiers(source: string): string[] {
  const specifiers: string[] = [];
  for (const match of source.matchAll(IMPORT_PATTERN)) {
    const specifier = match[1];
    if (specifier !== undefined) specifiers.push(specifier);
  }
  return specifiers;
}

function isInsideDirectory(target: string, directory: string): boolean {
  return target === directory || target.startsWith(directory + sep);
}

describe('src/core purity', () => {
  const coreFiles = listCoreFiles();

  it('contains every required core module', () => {
    for (const required of REQUIRED_CORE_FILES) {
      expect(
        coreFiles,
        `src/core is missing the required module ${required}`,
      ).toContain(required);
    }
  });

  it('finds at least one core module to check', () => {
    expect(coreFiles.length).toBeGreaterThan(0);
  });

  it('covers the agent module in the purity guard', () => {
    for (const module of ['agent', 'types']) {
      expect(coreFiles).toContain(join('agent', `${module}.ts`));
    }
    expect(coreFiles.some((file) => file.startsWith('planner'))).toBe(false);
  });

  it.each(coreFiles)('%s does not use browser identifiers', (fileName) => {
    const code = stripCommentsAndLiterals(readCoreFile(fileName));

    for (const identifier of DOM_IDENTIFIERS) {
      const pattern = new RegExp(`\\b${identifier}\\b`);
      expect(
        pattern.test(code),
        `${fileName} must stay free of the browser identifier "${identifier}"`,
      ).toBe(false);
    }
  });

  it.each(coreFiles)('%s does not import from src/ui or src/platform', (fileName) => {
    const source = readCoreFile(fileName);

    for (const specifier of listImportSpecifiers(source)) {
      if (!specifier.startsWith('.')) continue;

      const target = resolve(dirname(resolve(CORE_DIR, fileName)), specifier);
      expect(
        isInsideDirectory(target, UI_DIR) || isInsideDirectory(target, PLATFORM_DIR),
        `${fileName} must not import "${specifier}" from src/ui or src/platform`,
      ).toBe(false);
    }
  });
});
