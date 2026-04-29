import "server-only";
import path from "node:path";
import fs from "node:fs";
import { createDb } from "./db";

const DB_PATH = path.join(process.cwd(), "data", "menu.db");
let _db: ReturnType<typeof createDb> | null = null;

export function getDb() {
  if (!_db) {
    fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
    _db = createDb(DB_PATH);
  }
  return _db;
}
