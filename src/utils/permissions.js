'use strict';

const { PermissionFlagsBits } = require('discord.js');

function isGuildAdmin(interaction) {
    if (!interaction.inGuild()) return false;

    const permissions = interaction.memberPermissions;
    if (!permissions) return false;

    return (
        permissions.has(PermissionFlagsBits.Administrator) ||
        permissions.has(PermissionFlagsBits.ManageGuild)
    );
}

module.exports = { isGuildAdmin };