// Cria (ou recria) o banco database/hubvendas.db a partir de schema.sql + seed.sql
// Uso: npm run db:init
const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');
require('dotenv').config();

const dbPath = path.resolve(process.env.DB_PATH || path.join(__dirname, 'hubvendas.db'));
if (fs.existsSync(dbPath)) fs.unlinkSync(dbPath);
const db = new Database(dbPath);
db.pragma('foreign_keys = ON');
db.exec(fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8'));
db.exec(fs.readFileSync(path.join(__dirname, 'seed.sql'), 'utf8'));

const tabelas = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all();
let total = 0;
for (const { name } of tabelas) {
  const n = db.prepare(`SELECT COUNT(*) AS n FROM ${name}`).get().n;
  total += n;
  console.log(`${name.padEnd(16)} ${n}`);
}
const fk = db.prepare('PRAGMA foreign_key_check').all();
console.log(`TOTAL            ${total} registros | violações de FK: ${fk.length}`);
console.log(`Banco criado em ${dbPath}`);
