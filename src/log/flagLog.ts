import { appendFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import type { AuditReport } from '../audit.js';

/** Internal only. Stored under internal/, which is git-ignored. */
export const DEFAULT_LOG_PATH = resolve(process.cwd(), 'internal', 'flag-log.jsonl');

/** Appends one line per flag. Stores no photo and no profile data. */
export function appendFlagLog(
  report: AuditReport,
  path: string = DEFAULT_LOG_PATH,
  now: Date = new Date(),
): number {
  if (report.flags.length === 0) return 0;
  mkdirSync(dirname(path), { recursive: true });
  const lines = report.flags.map((flag) =>
    JSON.stringify({
      at: now.toISOString(),
      category: report.category,
      ruleId: flag.ruleId,
      claimText: flag.claimText,
      clause: flag.clause,
      clauseVerified: flag.clauseVerified,
    }),
  );
  appendFileSync(path, lines.join('\n') + '\n', 'utf8');
  return lines.length;
}
