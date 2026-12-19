'use strict';

const db = require('./db');
const settings = require('./settings');

const ID_PATTERN = /^\d{17,20}$/;

function validateGuildId(guildId) {
    if (typeof guildId !== 'string' || !ID_PATTERN.test(guildId)) {
        throw new Error('Invalid guild ID.');
    }
}

function validateCategoryId(categoryId) {
    if (!Number.isSafeInteger(categoryId) || categoryId < 1) {
        throw new Error('Invalid category ID.');
    }
}

function createCategory(guildId, name, emoji = '') {
    validateGuildId(guildId);
    settings.ensureGuild(guildId);
    if (typeof name !== 'string' || name.trim().length < 1 || name.trim().length > 80) {
        throw new Error('Název kategorie musí mít 1 až 80 znaků.');
    }
    if (typeof emoji !== 'string' || emoji.length > 32) {
        throw new Error('Neplatné emoji kategorie.');
    }

    const cleanName = name.trim();
    const existing = db.get(
        'SELECT id FROM categories WHERE guild_id = ? AND name = ?',
        [guildId, cleanName]
    );
    if (existing) throw new Error('Tato kategorie již existuje.');

    const position = db.get(
        'SELECT COALESCE(MAX(position), -1) + 1 AS next_position FROM categories WHERE guild_id = ?',
        [guildId]
    );
    db.run(
        'INSERT INTO categories (guild_id, name, emoji, position, enabled) VALUES (?, ?, ?, ?, 1)',
        [guildId, cleanName, emoji.trim() || null, position.next_position]
    );
    const inserted = db.get('SELECT last_insert_rowid() AS id');
    return db.get(
        'SELECT * FROM categories WHERE id = ? AND guild_id = ?',
        [inserted.id, guildId]
    );
}

function listCategories(guildId) {
    validateGuildId(guildId);
    return db.all(
        'SELECT * FROM categories WHERE guild_id = ? ORDER BY position ASC, id ASC',
        [guildId]
    );
}

function setCategoryRoles(guildId, categoryId, roleIds) {
    validateGuildId(guildId);
    validateCategoryId(categoryId);
    if (!Array.isArray(roleIds) || roleIds.length > 10) {
        throw new Error('Vyber maximálně 10 přístupových rolí.');
    }

    const uniqueRoles = [...new Set(roleIds)];
    for (const roleId of uniqueRoles) {
        if (typeof roleId !== 'string' || !ID_PATTERN.test(roleId)) {
            throw new Error('Neplatné ID role.');
        }
    }

    const category = db.get(
        'SELECT id FROM categories WHERE id = ? AND guild_id = ?',
        [categoryId, guildId]
    );
    if (!category) throw new Error('Kategorie nebyla na tomto serveru nalezena.');

    // Replacing a role list is deliberately validated before any database mutation.
    db.run(
        'DELETE FROM category_roles WHERE category_id = ? AND guild_id = ?',
        [categoryId, guildId]
    );
    for (const roleId of uniqueRoles) {
        db.run(
            'INSERT INTO category_roles (guild_id, category_id, role_id) VALUES (?, ?, ?)',
            [guildId, categoryId, roleId]
        );
    }
    return getCategoryRoles(guildId, categoryId);
}

function getCategoryRoles(guildId, categoryId) {
    validateGuildId(guildId);
    validateCategoryId(categoryId);
    return db.all(
        'SELECT role_id FROM category_roles WHERE guild_id = ? AND category_id = ?',
        [guildId, categoryId]
    ).map(row => row.role_id);
}

module.exports = { createCategory, listCategories, setCategoryRoles, getCategoryRoles };
