import { Directory, File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';

export type ExportKind = 'json' | 'csv';
const mime = { json: 'application/json', csv: 'text/csv' };
const maxImportSize = 64 * 1024 * 1024;

export class BackupTooLarge extends Error {}

export async function pickBackup() {
  const picked = await File.pickFileAsync({
    mimeTypes: [mime.json, 'text/plain', 'application/octet-stream'],
  });
  if (picked.canceled) return null;
  const file = picked.result;
  if (file.size > maxImportSize) throw new BackupTooLarge();
  return file.text();
}

function filename(kind: ExportKind) {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const label = kind === 'json' ? 'backup' : 'vocabulary';
  return 'all-reader-' + label + '-' + stamp + '.' + kind;
}

export async function saveExport(kind: ExportKind, contents: string) {
  let folder: Directory;
  try {
    folder = await Directory.pickDirectoryAsync();
  } catch (error) {
    if (error instanceof Error && /cancel/i.test(error.name + error.message)) return null;
    throw error;
  }
  const name = filename(kind);
  const file = folder.createFile(name, mime[kind]);
  await file.write(contents);
  return name;
}

function exportCache() {
  return new Directory(Paths.cache, 'all-reader-exports');
}

export function clearExportCache() {
  const dir = exportCache();
  if (dir.exists) dir.delete();
}

export async function shareExport(kind: ExportKind, contents: string, title: string) {
  if (!(await Sharing.isAvailableAsync())) return false;
  const dir = exportCache();
  dir.create({ idempotent: true, intermediates: true });
  // A share target may still read the file after the sheet has closed.
  for (const previous of dir.list()) {
    if (
      previous instanceof File &&
      previous.modificationTime &&
      previous.modificationTime < Date.now() - 86400000
    ) {
      previous.delete();
    }
  }
  const file = dir.createFile(filename(kind), mime[kind]);
  await file.write(contents);
  await Sharing.shareAsync(
    file.uri,
    Platform.OS === 'android' ? { mimeType: mime[kind], dialogTitle: title } : {},
  );
  return true;
}
