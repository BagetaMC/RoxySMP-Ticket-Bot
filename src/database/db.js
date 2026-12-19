'use strict';

const fs = require('node:fs');
const path = require('node:path');
const initSqlJs = require('sql.js');

const DATA_DIR = path.join(__dirname, 'data');
const DB_PATH = path.join(DATA_DIR, 'roxysmp.sqlite');
const TEMP_PATH = DB_PATH + '.tmp';
let database = null;

function saveDatabase() {
    if (!database) throw new Error('Database is not initialized.');
    const buffer = Buffer.from(database.export());
    const fd = fs.openSync(TEMP_PATH, 'w');
    try {
        fs.writeFileSync(fd, buffer);
        fs.fsyncSync(fd);
    } finally {
        fs.closeSync(fd);
    }
    fs.renameSync(TEMP_PATH, DB_PATH);
}

async function initializeDatabase() {
    if (database) return database;
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const SQL = await initSqlJs();
    database = fs.existsSync(DB_PATH)
        ? new SQL.Database(fs.readFileSync(DB_PATH))
        : new SQL.Database();
    database.run('PRAGMA foreign_keys = ON');

    database.exec(`
        CREATE TABLE IF NOT EXISTS guild_settings (
            guild_id TEXT PRIMARY KEY,
            panel_channel_id TEXT,
            transcript_channel_id TEXT,
            panel_message_id TEXT,
            panel_text TEXT NOT NULL DEFAULT 'Vyberte kategorii ticketu.',
            ticket_intro TEXT NOT NULL DEFAULT 'Děkujeme za vytvoření ticketu.',
            embed_color TEXT NOT NULL DEFAULT '#5865F2',
            max_open_tickets INTEGER NOT NULL DEFAULT 3,
            created_at INTEGER NOT NULL,
            updated_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS categories (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            guild_id TEXT NOT NULL,
            name TEXT NOT NULL,
            emoji TEXT,
            position INTEGER NOT NULL DEFAULT 0,
            enabled INTEGER NOT NULL DEFAULT 1,
            FOREIGN KEY (guild_id) REFERENCES guild_settings(guild_id) ON DELETE CASCADE,
            UNIQUE (guild_id, name)
        );
        CREATE TABLE IF NOT EXISTS category_roles (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            guild_id TEXT NOT NULL,
            category_id INTEGER NOT NULL,
            role_id TEXT NOT NULL,
            FOREIGN KEY (guild_id) REFERENCES guild_settings(guild_id) ON DELETE CASCADE,
            FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE CASCADE,
            UNIQUE (category_id, role_id)
        );
        CREATE TABLE IF NOT EXISTS tickets (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            guild_id TEXT NOT NULL,
            channel_id TEXT NOT NULL UNIQUE,
            user_id TEXT NOT NULL,
            category_id INTEGER NOT NULL,
            status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed')),
            created_at INTEGER NOT NULL,
            closed_at INTEGER,
            FOREIGN KEY (guild_id) REFERENCES guild_settings(guild_id) ON DELETE CASCADE,
            FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE RESTRICT
        );
        CREATE INDEX IF NOT EXISTS idx_categories_guild ON categories(guild_id, position);
        CREATE INDEX IF NOT EXISTS idx_roles_category ON category_roles(category_id);
        CREATE INDEX IF NOT EXISTS idx_tickets_guild_user ON tickets(guild_id, user_id, status);
        CREATE INDEX IF NOT EXISTS idx_tickets_guild_status ON tickets(guild_id, status);
    `);
    saveDatabase();
    console.log('[DATABASE] Initialized successfully.');
    return database;
}

function run(sql, params = []) {
    if (!database) throw new Error('Database not initialized.');
    database.run(sql, params);
    const changes = database.getRowsModified();
    saveDatabase();
    return changes;
}

function get(sql, params = []) {
    if (!database) throw new Error('Database not initialized.');
    const statement = database.prepare(sql);
    try {
        statement.bind(params);
        return statement.step() ? statement.getAsObject() : null;
    } finally {
        statement.free();
    }
}

function all(sql, params = []) {
    if (!database) throw new Error('Database not initialized.');
    const statement = database.prepare(sql);
    try {
        statement.bind(params);
        const rows = [];
        while (statement.step()) rows.push(statement.getAsObject());
        return rows;
    } finally {
        statement.free();
    }
}

module.exports = { initializeDatabase, saveDatabase, run, get, all };
