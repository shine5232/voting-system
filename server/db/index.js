const initSqlJs = require('sql.js');
const fs = require('fs');
const path = require('path');

const DB_PATH = path.join(__dirname, '..', 'voting.db');

class Statement {
  constructor(rawDb, sql) {
    this._rawDb = rawDb;
    this._sql = sql;
  }

  run(...params) {
    this._rawDb.run(this._sql, params);
    const id = this._rawDb.exec('SELECT last_insert_rowid() as id');
    const lastId = id && id[0] && id[0].values && id[0].values[0] ? id[0].values[0][0] : null;
    return { lastInsertRowid: lastId };
  }

  get(...params) {
    const stmt = this._rawDb.prepare(this._sql);
    stmt.bind(params);
    let result = null;
    if (stmt.step()) {
      result = stmt.getAsObject();
    }
    stmt.free();
    return result;
  }

  all(...params) {
    const stmt = this._rawDb.prepare(this._sql);
    stmt.bind(params);
    const results = [];
    while (stmt.step()) {
      results.push(stmt.getAsObject());
    }
    stmt.free();
    return results;
  }
}

class Database {
  constructor(rawDb) {
    this._db = rawDb;
  }

  prepare(sql) {
    return new Statement(this._db, sql);
  }

  exec(sql) {
    this._db.run(sql);
  }

  transaction(fn) {
    return (...args) => {
      this._db.run('BEGIN TRANSACTION');
      try {
        const result = fn(...args);
        this._db.run('COMMIT');
        return result;
      } catch (err) {
        this._db.run('ROLLBACK');
        throw err;
      }
    };
  }

  save() {
    const data = this._db.export();
    const buffer = Buffer.from(data);
    fs.writeFileSync(DB_PATH, buffer);
  }

  close() {
    this.save();
    this._db.close();
  }
}

let dbInstance = null;

async function initDatabase() {
  const SQL = await initSqlJs();

  let rawDb;
  if (fs.existsSync(DB_PATH)) {
    const buffer = fs.readFileSync(DB_PATH);
    rawDb = new SQL.Database(buffer);
  } else {
    rawDb = new SQL.Database();
  }

  dbInstance = new Database(rawDb);

  // Auto-save every 5 seconds
  setInterval(() => {
    if (dbInstance) {
      dbInstance.save();
    }
  }, 5000);

  return dbInstance;
}

function getDb() {
  return dbInstance;
}

module.exports = { initDatabase, getDb };
