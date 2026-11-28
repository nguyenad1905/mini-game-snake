import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

/** Everything the proxy needs. The key never leaves this module. */
export interface ServerConfig {
  readonly apiKey: string;
  readonly model: string;
  readonly jevBaseUrl: string;
  readonly maxCalls: number;
  /** Total calls allowed per client IP per fixed window, across all session ids. 0 = unlimited. */
  readonly maxCallsPerIp: number;
  readonly timeoutMs: number;
  readonly port: number;
  readonly host: '127.0.0.1';
}

export const DEFAULT_MAX_CALLS = 500;
/** Fixed (non-sliding) window for the aggregate per-IP budget. */
export const IP_BUDGET_WINDOW_MS = 60_000;
export const DEFAULT_TIMEOUT_MS = 12_000;

type Env = Readonly<Record<string, string | undefined>>;

/** Minimal .env reader: no dependency, no interpolation, no secret logging. */
function parseEnvFile(text: string): Record<string, string> {
  const values: Record<string, string> = {};
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (line === '' || line.startsWith('#')) continue;
    const separator = line.indexOf('=');
    if (separator < 0) continue;
    const name = line.slice(0, separator).trim().replace(/^export\s+/, '');
    if (name === '') continue;
    let value = line.slice(separator + 1).trim();
    if (
      value.length >= 2 &&
      ((value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'")))
    ) {
      value = value.slice(1, -1);
    } else {
      value = value.replace(/\s+#.*$/, '').trim();
    }
    values[name] = value;
  }
  return values;
}

function readEnvFile(cwd: string): Record<string, string> {
  try {
    return parseEnvFile(readFileSync(resolve(cwd, '.env'), 'utf8'));
  } catch (error) {
    const code = (error as { code?: string }).code;
    if (code === 'ENOENT') return {};
    throw error;
  }
}

function integer(value: string | undefined, fallback: number, minimum: number): number {
  if (value === undefined || value.trim() === '') return fallback;
  const parsed = Number(value.trim());
  return Number.isInteger(parsed) && parsed >= minimum ? parsed : fallback;
}

/**
 * Builds the server configuration from the environment, falling back to a
 * local .env file. Tests pass a plain object so a developer's real key can
 * never leak into a test run.
 */
export function loadConfig(env: Env, cwd: string): ServerConfig {
  const file = readEnvFile(cwd);
  const read = (name: string): string | undefined => {
    const fromEnv = env[name];
    if (fromEnv !== undefined && fromEnv.trim() !== '') return fromEnv.trim();
    return file[name]?.trim();
  };

  const maxCalls = integer(read('JEV_MAX_CALLS'), DEFAULT_MAX_CALLS, 0);
  return {
    apiKey: read('TYPESAFE_API_KEY') ?? '',
    model: read('JEV_MODEL') || 'jev-latest',
    jevBaseUrl: read('JEV_BASE_URL') || 'https://api.typesafe.ai/v1/systemone',
    maxCalls,
    // New name follows the review; the older name stays as a fallback so an
    // existing .env.example keeps working until Guard-Bot updates its docs.
    maxCallsPerIp: integer(
      read('JEV_MAX_CALLS_PER_IP_PER_MINUTE') ?? read('JEV_MAX_CALLS_PER_IP'),
      maxCalls * 2,
      0,
    ),
    timeoutMs: integer(read('JEV_TIMEOUT_MS'), DEFAULT_TIMEOUT_MS, 1),
    port: integer(read('PORT'), 3000, 1),
    host: '127.0.0.1',
  };
}
