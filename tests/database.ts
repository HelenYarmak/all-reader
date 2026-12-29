import type { SQLiteDatabase } from 'expo-sqlite';
import type { SQLInputValue } from 'node:sqlite';

// Exercise the real SQL with SQLite built into Node. Only the Expo bridge is replaced.
export function openTestDb(path = ':memory:') {
  const { DatabaseSync } = process.getBuiltinModule('node:sqlite');
  const sql = new DatabaseSync(path, { enableForeignKeyConstraints: false });
  const db = {
    async execAsync(source: string) {
      sql.exec(source);
    },
    async getAllAsync<T>(source: string, ...args: SQLInputValue[]) {
      return sql.prepare(source).all(...args) as T[];
    },
    async getFirstAsync<T>(source: string, ...args: SQLInputValue[]) {
      return (sql.prepare(source).get(...args) as T | undefined) ?? null;
    },
    async runAsync(source: string, ...args: SQLInputValue[]) {
      const { changes, lastInsertRowid } = sql.prepare(source).run(...args);
      return { changes: Number(changes), lastInsertRowId: Number(lastInsertRowid) };
    },
    async withTransactionAsync(task: () => Promise<void>) {
      sql.exec('BEGIN');
      try {
        await task();
        sql.exec('COMMIT');
      } catch (error) {
        sql.exec('ROLLBACK');
        throw error;
      }
    },
    async closeAsync() {
      sql.close();
    },
  };
  return { sql, db: db as SQLiteDatabase };
}
