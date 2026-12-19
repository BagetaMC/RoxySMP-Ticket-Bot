'use strict';

const {
    ChannelType,
    PermissionFlagsBits,
    EmbedBuilder,
    ActionRowBuilder,
    ButtonBuilder,
    ButtonStyle
} = require('discord.js');

const db = require('./db');
const settings = require('./settings');
const categories = require('./categories');

const locks = new Set();

function cleanName(value) {
    return String(value)
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9-]/g, '-')
        .replace(/-+/g, '-')
        .replace(/^-|-$/g, '')
        .slice(0, 35) || 'ticket';
}

function getTicket(guildId, channelId) {
    return db.get(
        'SELECT * FROM tickets WHERE guild_id = ? AND channel_id = ?',
        [guildId, channelId]
    );
}

function getCategoryStaffRoles(guildId, categoryId) {
    return categories.getCategoryRoles(guildId, categoryId);
}

async function createTicket(interaction, categoryId) {
    if (!interaction.inGuild() || !interaction.guild || !interaction.user) {
        throw new Error('Ticket lze vytvořit pouze na serveru.');
    }

    const guild = interaction.guild;
    const user = interaction.user;
    const lockKey = guild.id + ':' + user.id;
    if (locks.has(lockKey)) throw new Error('Vytváření ticketu již probíhá.');
    locks.add(lockKey);

    let createdChannel = null;
    let databaseSaved = false;

    try {
        if (!Number.isSafeInteger(categoryId) || categoryId < 1) {
            throw new Error('Neplatná kategorie ticketu.');
        }

        const category = db.get(
            'SELECT * FROM categories WHERE id = ? AND guild_id = ? AND enabled = 1',
            [categoryId, guild.id]
        );
        if (!category) throw new Error('Tato kategorie již není dostupná.');

        const config = settings.getSettings(guild.id);
        if (!config) throw new Error('Server nemá nastavenou konfiguraci.');

        const openTickets = db.get(
            'SELECT COUNT(*) AS total FROM tickets WHERE guild_id = ? AND user_id = ? AND status = ?',
            [guild.id, user.id, 'open']
        );
        const limit = Number(config.max_open_tickets) || 3;
        if (Number(openTickets.total) >= limit) {
            throw new Error('Dosáhl jsi limitu otevřených ticketů (' + limit + ').');
        }

        const roleIds = getCategoryStaffRoles(guild.id, categoryId);
        if (!roleIds.length) throw new Error('Kategorie nemá nastavené přístupové role.');

        const validRoles = [];
        for (const roleId of roleIds) {
            const role = await guild.roles.fetch(roleId);
            if (role && role.id !== guild.id) validRoles.push(role.id);
        }
        if (!validRoles.length) throw new Error('Žádná přístupová role již neexistuje.');

        const botMember = await guild.members.fetchMe();
        if (!botMember.permissions.has(PermissionFlagsBits.ManageChannels)) {
            throw new Error('Bot nemá serverové oprávnění Manage Channels.');
        }

        const overwrites = [
            { id: guild.id, deny: [PermissionFlagsBits.ViewChannel] },
            {
                id: user.id,
                allow: [
                    PermissionFlagsBits.ViewChannel,
                    PermissionFlagsBits.SendMessages,
                    PermissionFlagsBits.ReadMessageHistory,
                    PermissionFlagsBits.AttachFiles,
                    PermissionFlagsBits.EmbedLinks
                ]
            },
            {
                id: botMember.id,
                allow: [
                    PermissionFlagsBits.ViewChannel,
                    PermissionFlagsBits.SendMessages,
                    PermissionFlagsBits.ReadMessageHistory,
                    PermissionFlagsBits.ManageChannels,
                    PermissionFlagsBits.ManageMessages,
                    PermissionFlagsBits.AttachFiles,
                    PermissionFlagsBits.EmbedLinks
                ]
            },
            ...validRoles.map(roleId => ({
                id: roleId,
                allow: [
                    PermissionFlagsBits.ViewChannel,
                    PermissionFlagsBits.SendMessages,
                    PermissionFlagsBits.ReadMessageHistory,
                    PermissionFlagsBits.AttachFiles,
                    PermissionFlagsBits.EmbedLinks
                ]
            }))
        ];

        createdChannel = await guild.channels.create({
            name: cleanName(category.name) + '-' + cleanName(user.username),
            type: ChannelType.GuildText,
            permissionOverwrites: overwrites,
            reason: 'RoxySMP ticket created by ' + user.id
        });

        const createdAt = Date.now();
        db.run(
            'INSERT INTO tickets (guild_id, channel_id, user_id, category_id, status, created_at) VALUES (?, ?, ?, ?, ?, ?)',
            [guild.id, createdChannel.id, user.id, categoryId, 'open', createdAt]
        );
        databaseSaved = true;

        const embed = new EmbedBuilder()
            .setColor(config.embed_color || '#5865F2')
            .setAuthor({ name: 'RoxySMP | Ticket Support' })
            .setTitle((category.emoji || '🎫') + ' ' + category.name)
            .setDescription(config.ticket_intro ||
                'Děkujeme za vytvoření ticketu. Náš tým se ti bude co nejdříve věnovat.')
            .addFields(
                { name: 'Vytvořil', value: '<@' + user.id + '>', inline: true },
                { name: 'Kategorie', value: category.name, inline: true },
                { name: 'Stav', value: '🟢 Otevřený', inline: true }
            )
            .setFooter({ text: 'RoxySMP Ticket System' })
            .setTimestamp(new Date(createdAt));

        const controls = new ActionRowBuilder().addComponents(
            new ButtonBuilder()
                .setCustomId('roxy_ticket_close')
                .setLabel('Zavřít ticket')
                .setEmoji('🔒')
                .setStyle(ButtonStyle.Danger),
            new ButtonBuilder()
                .setCustomId('roxy_ticket_transcript')
                .setLabel('Transcript')
                .setEmoji('📄')
                .setStyle(ButtonStyle.Secondary)
        );

        await createdChannel.send({
            content: '<@' + user.id + '>',
            embeds: [embed],
            components: [controls],
            allowedMentions: { users: [user.id] }
        });
        return createdChannel;
    } catch (error) {
        if (createdChannel) {
            if (databaseSaved) {
                try {
                    db.run(
                        'DELETE FROM tickets WHERE guild_id = ? AND channel_id = ?',
                        [guild.id, createdChannel.id]
                    );
                } catch (databaseError) {
                    console.error('[TICKET] Rollback failed:', databaseError);
                }
            }
            await createdChannel.delete('Ticket creation failed').catch(deleteError => {
                console.error('[TICKET] Channel cleanup failed:', deleteError);
            });
        }
        throw error;
    } finally {
        locks.delete(lockKey);
    }
}

function setTicketClosed(guildId, channelId) {
    const ticket = getTicket(guildId, channelId);
    if (!ticket) throw new Error('Ticket nebyl nalezen v databázi.');
    if (ticket.status !== 'open') throw new Error('Tento ticket je již zavřený.');

    db.run(
        'UPDATE tickets SET status = ?, closed_at = ? WHERE guild_id = ? AND channel_id = ? AND status = ?',
        ['closed', Date.now(), guildId, channelId, 'open']
    );
    return getTicket(guildId, channelId);
}

function deleteTicketRecord(guildId, channelId) {
    return db.run(
        'DELETE FROM tickets WHERE guild_id = ? AND channel_id = ?',
        [guildId, channelId]
    );
}

module.exports = {
    createTicket,
    getTicket,
    getCategoryStaffRoles,
    setTicketClosed,
    deleteTicketRecord
};
