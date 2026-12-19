'use strict';

const {
    EmbedBuilder,
    ActionRowBuilder,
    StringSelectMenuBuilder,
    ChannelType,
    PermissionFlagsBits
} = require('discord.js');

const settings = require('./settings');
const categories = require('./categories');

async function publishPanel(guild) {
    const config = settings.getSettings(guild.id);
    if (!config || !config.panel_channel_id) {
        throw new Error('Nejdříve nastav panelový kanál.');
    }

    const categoryList = categories.listCategories(guild.id)
        .filter(category => Number(category.enabled) === 1);
    if (categoryList.length === 0) {
        throw new Error('Musíš vytvořit alespoň jednu aktivní kategorii.');
    }
    if (categoryList.length > 25) {
        throw new Error('Panel může obsahovat maximálně 25 kategorií.');
    }

    for (const category of categoryList) {
        const roleIds = categories.getCategoryRoles(guild.id, category.id);
        if (!roleIds.length) {
            throw new Error('Kategorie "' + category.name + '" nemá nastavené přístupové role.');
        }
        for (const roleId of roleIds) {
            const role = await guild.roles.fetch(roleId);
            if (!role || role.id === guild.id) {
                throw new Error('Kategorie "' + category.name + '" obsahuje neplatnou roli.');
            }
        }
    }

    const channel = await guild.channels.fetch(config.panel_channel_id);
    if (!channel || channel.type !== ChannelType.GuildText) {
        throw new Error('Panelový kanál nebyl nalezen nebo není textový.');
    }

    const botMember = await guild.members.fetchMe();
    const permissions = channel.permissionsFor(botMember);
    if (!permissions || !permissions.has([
        PermissionFlagsBits.ViewChannel,
        PermissionFlagsBits.SendMessages,
        PermissionFlagsBits.EmbedLinks
    ])) {
        throw new Error('Bot nemá potřebná oprávnění v panelovém kanálu.');
    }

    const embed = new EmbedBuilder()
        .setColor(config.embed_color || '#5865F2')
        .setTitle('RoxySMP | Ticket Support')
        .setDescription(config.panel_text || 'Vyberte kategorii ticketu.')
        .setFooter({ text: 'RoxySMP Ticket System' })
        .setTimestamp();

    const menu = new StringSelectMenuBuilder()
        .setCustomId('roxy_ticket_category')
        .setPlaceholder('Vyber kategorii ticketu')
        .setMinValues(1)
        .setMaxValues(1)
        .addOptions(categoryList.map(category => ({
            label: category.name.slice(0, 100),
            value: String(category.id),
            description: ('Vytvořit ticket: ' + category.name).slice(0, 100),
            ...(category.emoji ? { emoji: category.emoji } : {})
        })));

    const payload = {
        embeds: [embed],
        components: [new ActionRowBuilder().addComponents(menu)],
        allowedMentions: { parse: [] }
    };

    // Edit the previously published panel instead of posting duplicates.
    if (config.panel_message_id) {
        try {
            const existing = await channel.messages.fetch(config.panel_message_id);
            if (existing && existing.author.id === botMember.id) {
                await existing.edit(payload);
                return existing;
            }
        } catch (error) {
            if (error.code !== 10008 && error.code !== 10003) throw error;
        }
    }

    const message = await channel.send(payload);
    try {
        settings.setPanelMessageId(guild.id, message.id);
    } catch (error) {
        await message.delete().catch(() => {});
        throw error;
    }
    return message;
}

module.exports = { publishPanel };
