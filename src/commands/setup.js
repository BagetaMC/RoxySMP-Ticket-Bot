'use strict';

const {
    SlashCommandBuilder,
    EmbedBuilder,
    ActionRowBuilder,
    ButtonBuilder,
    ButtonStyle,
    PermissionFlagsBits
} = require('discord.js');

const settings = require('../database/settings');
const categories = require('../database/categories');
const { isGuildAdmin } = require('../utils/permissions');

const data = new SlashCommandBuilder()
    .setName('setup')
    .setDescription('Otevře administrační panel RoxySMP.')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild);

async function execute(interaction) {
    if (!interaction.inGuild()) {
        await interaction.reply({
            content: 'Tento příkaz lze použít pouze na serveru.',
            ephemeral: true
        });
        return;
    }

    if (!isGuildAdmin(interaction)) {
        await interaction.reply({
            content: 'Na tento panel nemáš oprávnění.',
            ephemeral: true
        });
        return;
    }

    settings.ensureGuild(interaction.guildId);

    const config = settings.getSettings(interaction.guildId);
    const categoryList = categories.listCategories(interaction.guildId);
    const categoryText = categoryList.length
        ? categoryList.map(category =>
            (category.emoji || '📁') + ' **' + category.name + '**'
        ).join('\n')
        : 'Zatím nebyly vytvořeny žádné kategorie.';

    const embed = new EmbedBuilder()
        .setColor(config.embed_color || '#5865F2')
        .setTitle('RoxySMP | Administration')
        .setDescription('Správa ticket systému.')
        .addFields(
            {
                name: 'Ticket panel kanál',
                value: config.panel_channel_id
                    ? '<#' + config.panel_channel_id + '>'
                    : 'Nenastaveno'
            },
            {
                name: 'Transcript kanál',
                value: config.transcript_channel_id
                    ? '<#' + config.transcript_channel_id + '>'
                    : 'Nenastaveno'
            },
            {
                name: 'Kategorie (' + categoryList.length + ')',
                value: categoryText.slice(0, 1024)
            },
            {
                name: 'Barva embedů',
                value: config.embed_color || '#5865F2'
            },
            {
                name: 'Publikovaný panel',
                value: config.panel_message_id
                    ? 'Zpráva je uložena v databázi.'
                    : 'Zatím nebyl publikován.'
            }
        )
        .setFooter({ text: 'RoxySMP Ticket System' });

    const row1 = new ActionRowBuilder().addComponents(
        new ButtonBuilder()
            .setCustomId('roxy_setup_category')
            .setLabel('Přidat kategorii')
            .setEmoji('➕')
            .setStyle(ButtonStyle.Success),
        new ButtonBuilder()
            .setCustomId('roxy_setup_panel')
            .setLabel('Ticket panel')
            .setStyle(ButtonStyle.Primary),
        new ButtonBuilder()
            .setCustomId('roxy_setup_intro')
            .setLabel('Uvítací text')
            .setStyle(ButtonStyle.Secondary)
    );

    const row2 = new ActionRowBuilder().addComponents(
        new ButtonBuilder()
            .setCustomId('roxy_setup_transcript')
            .setLabel('Transcript')
            .setStyle(ButtonStyle.Secondary),
        new ButtonBuilder()
            .setCustomId('roxy_setup_color')
            .setLabel('Barva embedů')
            .setStyle(ButtonStyle.Secondary)
    );

    const row3 = new ActionRowBuilder().addComponents(
        new ButtonBuilder()
            .setCustomId('roxy_setup_finish')
            .setLabel('Dokončit setup')
            .setEmoji('✅')
            .setStyle(ButtonStyle.Success)
    );

    await interaction.reply({
        embeds: [embed],
        components: [row1, row2, row3],
        ephemeral: true
    });
}

module.exports = { data, execute };
