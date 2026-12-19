'use strict';

const db = require('./db');
const ID_PATTERN = /^\d{17,20}$/;

function validateId(value, label) {
    if (typeof value !== 'string' || !ID_PATTERN.test(value)) {
        throw new Error('Invalid ' + label + '.');
    }
}

function ensureGuild(guildId) {
    validateId(guildId, 'guild ID');
    const now = Date.now();
    db.run(
        'INSERT OR IGNORE INTO guild_settings (guild_id, created_at, updated_at) VALUES (?, ?, ?)',
        [guildId, now, now]
    );
    return getSettings(guildId);
}

function getSettings(guildId) {
    validateId(guildId, 'guild ID');
    return db.get(
        'SELECT * FROM guild_settings WHERE guild_id = ?',
        [guildId]
    );
}

function setPanel(guildId, channelId, text) {
    ensureGuild(guildId);
    validateId(channelId, 'channel ID');
    if (typeof text !== 'string' || text.trim().length < 1 || text.length > 2000) {
        throw new Error('Invalid panel text.');
    }
    db.run(
        'UPDATE guild_settings SET panel_channel_id = ?, panel_text = ?, updated_at = ? WHERE guild_id = ?',
        [channelId, text, Date.now(), guildId]
    );
}

function setPanelMessageId(guildId, messageId) {
    ensureGuild(guildId);
    validateId(messageId, 'message ID');
    db.run(
        'UPDATE guild_settings SET panel_message_id = ?, updated_at = ? WHERE guild_id = ?',
        [messageId, Date.now(), guildId]
    );
}

function clearPanel(guildId) {
    ensureGuild(guildId);
    db.run(
        'UPDATE guild_settings SET panel_message_id = NULL, updated_at = ? WHERE guild_id = ?',
        [Date.now(), guildId]
    );
}

function setIntro(guildId, text) {
    ensureGuild(guildId);
    if (typeof text !== 'string' || text.trim().length < 1 || text.length > 2000) {
        throw new Error('Invalid ticket intro.');
    }
    db.run(
        'UPDATE guild_settings SET ticket_intro = ?, updated_at = ? WHERE guild_id = ?',
        [text, Date.now(), guildId]
    );
}

function setTranscriptChannel(guildId, channelId) {
    ensureGuild(guildId);
    validateId(channelId, 'channel ID');
    db.run(
        'UPDATE guild_settings SET transcript_channel_id = ?, updated_at = ? WHERE guild_id = ?',
        [channelId, Date.now(), guildId]
    );
}

function setEmbedColor(guildId, color) {
    ensureGuild(guildId);
    if (typeof color !== 'string' || !/^#[0-9A-Fa-f]{6}$/.test(color)) {
        throw new Error('Invalid embed color.');
    }
    db.run(
        'UPDATE guild_settings SET embed_color = ?, updated_at = ? WHERE guild_id = ?',
        [color, Date.now(), guildId]
    );
}

module.exports = {
    ensureGuild,
    getSettings,
    setPanel,
    setPanelMessageId,
    clearPanel,
    setIntro,
    setTranscriptChannel,
    setEmbedColor
};
