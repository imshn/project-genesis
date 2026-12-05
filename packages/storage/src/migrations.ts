import { SAVE_FORMAT_VERSION, ValidationError } from '@genesis/core';
import { saveFileSchema, type SaveFile } from './schema.ts';

/**
 * Save-format migrations. `migrations[n]` upgrades a version-n document to version n+1.
 * Version 1 is the first released format, so the built-in registry is empty; every future
 * format change must add an entry here plus a fixture test.
 */
export type Migration = (doc: Record<string, unknown>) => Record<string, unknown>;
export const BUILTIN_MIGRATIONS: Readonly<Record<number, Migration>> = {};

export function migrateAndValidate(
  raw: unknown,
  migrations: Readonly<Record<number, Migration>> = BUILTIN_MIGRATIONS,
  currentVersion: number = SAVE_FORMAT_VERSION,
  schema: { safeParse(d: unknown): { success: true; data: unknown } | { success: false; error: { issues: { path: PropertyKey[]; message: string }[] } } } = saveFileSchema,
): SaveFile {
  if (typeof raw !== 'object' || raw === null) throw new ValidationError('Save data is not an object');
  let doc = raw as Record<string, unknown>;
  if (doc.format !== 'project-genesis-save') throw new ValidationError('Not a Project Genesis save file');
  let version = doc.formatVersion;
  if (typeof version !== 'number' || !Number.isInteger(version) || version < 1) throw new ValidationError('Save file has no valid formatVersion');
  if (version > currentVersion) {
    throw new ValidationError(`Save format v${version} was written by a newer version of Project Genesis (this build reads ≤ v${currentVersion})`);
  }
  while (version < currentVersion) {
    const m = migrations[version];
    if (!m) throw new ValidationError(`No migration from save format v${version}`);
    doc = { ...m(doc), formatVersion: version + 1 };
    version++;
  }
  const parsed = schema.safeParse(doc);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `${i.path.map(String).join('.') || '(root)'}: ${i.message}`);
    throw new ValidationError(`Save file failed validation: ${issues.slice(0, 3).join('; ')}`, issues);
  }
  return parsed.data as SaveFile;
}
