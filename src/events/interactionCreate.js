'use strict';

const {
    ModalBuilder, ActionRowBuilder, TextInputBuilder, TextInputStyle,
    RoleSelectMenuBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder,
    AttachmentBuilder, PermissionFlagsBits, ChannelType
} = require('discord.js');

const setupCommand = require('../commands/setup');
const settings = require('../database/settings');
const categories = require('../database/categories');
const panel = require('../database/panel');
const tickets = require('../database/tickets');
const { isGuildAdmin } = require('../utils/permissions');

function input(id, label, style, maxLength, required = true) {
    return new TextInputBuilder().setCustomId(id).setLabel(label)
        .setStyle(style).setMaxLength(maxLength).setRequired(required);
}

async function ticketStaff(interaction, ticket) {
    if (isGuildAdmin(interaction)) return true;
    const member = await interaction.guild.members.fetch(interaction.user.id);
    return tickets.getCategoryStaffRoles(interaction.guildId, ticket.category_id)
        .some(roleId => member.roles.cache.has(roleId));
}

async function ticketAccess(interaction, ticket) {
    return ticket.user_id === interaction.user.id ||
        await ticketStaff(interaction, ticket);
}

async function setupButton(interaction) {
    if (!isGuildAdmin(interaction)) {
        await interaction.reply({ content: 'Na tuto akci nemáš oprávnění.', ephemeral: true });
        return;
    }

    if (interaction.customId === 'roxy_setup_finish') {
        const row = new ActionRowBuilder().addComponents(
            new ButtonBuilder().setCustomId('roxy_setup_publish_confirm')
                .setLabel('Ano, dokončit setup').setStyle(ButtonStyle.Success),
            new ButtonBuilder().setCustomId('roxy_setup_publish_cancel')
                .setLabel('Zrušit').setStyle(ButtonStyle.Secondary)
        );
        await interaction.reply({
            content: '**Dokončení ticket setupu**\nZkontroluj nastavení a potvrď publikování panelu.',
            components: [row], ephemeral: true
        });
        return;
    }

    if (interaction.customId === 'roxy_setup_publish_cancel') {
        await interaction.update({ content: 'Publikování bylo zrušeno.', components: [] });
        return;
    }

    if (interaction.customId === 'roxy_setup_publish_confirm') {
        await interaction.deferUpdate();
        try {
            const message = await panel.publishPanel(interaction.guild);
            await interaction.editReply({
                content: '✅ Ticket setup dokončen. Panel byl publikován v <#' + message.channelId + '>.',
                components: []
            });
        } catch (error) {
            console.error('[PANEL] Publish failed:', error);
            await interaction.editReply({
                content: '❌ Panel se nepodařilo publikovat: ' + error.message,
                components: []
            });
        }
        return;
    }

    let modal = null;
    if (interaction.customId === 'roxy_setup_category') {
        modal = new ModalBuilder().setCustomId('roxy_modal_category')
            .setTitle('Přidat ticket kategorii').addComponents(
                new ActionRowBuilder().addComponents(input('category_name', 'Název kategorie', TextInputStyle.Short, 80)),
                new ActionRowBuilder().addComponents(input('category_emoji', 'Emoji kategorie', TextInputStyle.Short, 32, false))
            );
    } else if (interaction.customId === 'roxy_setup_panel') {
        modal = new ModalBuilder().setCustomId('roxy_modal_panel')
            .setTitle('Nastavení ticket panelu').addComponents(
                new ActionRowBuilder().addComponents(input('channel_id', 'ID kanálu pro ticket panel', TextInputStyle.Short, 20)),
                new ActionRowBuilder().addComponents(input('panel_text', 'Text ticket panelu', TextInputStyle.Paragraph, 2000))
            );
    } else if (interaction.customId === 'roxy_setup_intro') {
        modal = new ModalBuilder().setCustomId('roxy_modal_intro')
            .setTitle('Uvítací text ticketu').addComponents(
                new ActionRowBuilder().addComponents(input('intro_text', 'Text uvítací zprávy', TextInputStyle.Paragraph, 2000))
            );
    } else if (interaction.customId === 'roxy_setup_transcript') {
        modal = new ModalBuilder().setCustomId('roxy_modal_transcript')
            .setTitle('Transcript kanál').addComponents(
                new ActionRowBuilder().addComponents(input('channel_id', 'ID transcript kanálu', TextInputStyle.Short, 20))
            );
    } else if (interaction.customId === 'roxy_setup_color') {
        modal = new ModalBuilder().setCustomId('roxy_modal_color')
            .setTitle('Barva embedů').addComponents(
                new ActionRowBuilder().addComponents(input('color', 'HEX barva, například #5865F2', TextInputStyle.Short, 7))
            );
    }

    if (modal) await interaction.showModal(modal);
}

async function modalSubmit(interaction) {
    if (!isGuildAdmin(interaction)) {
        await interaction.reply({ content: 'Na tuto akci nemáš oprávnění.', ephemeral: true });
        return;
    }

    const guildId = interaction.guildId;
    settings.ensureGuild(guildId);

    if (interaction.customId === 'roxy_modal_category') {
        const name = interaction.fields.getTextInputValue('category_name').trim();
        const emoji = interaction.fields.getTextInputValue('category_emoji').trim();
        const category = categories.createCategory(guildId, name, emoji);
        const menu = new RoleSelectMenuBuilder()
            .setCustomId('roxy_category_roles:' + category.id)
            .setPlaceholder('Vyber přístupové role').setMinValues(1).setMaxValues(10);
        await interaction.reply({
            content: 'Kategorie **' + category.name + '** byla vytvořena. Vyber přístupové role.',
            components: [new ActionRowBuilder().addComponents(menu)], ephemeral: true
        });
        return;
    }

    if (interaction.customId === 'roxy_modal_panel') {
        settings.setPanel(guildId,
            interaction.fields.getTextInputValue('channel_id').trim(),
            interaction.fields.getTextInputValue('panel_text'));
    } else if (interaction.customId === 'roxy_modal_intro') {
        settings.setIntro(guildId, interaction.fields.getTextInputValue('intro_text'));
    } else if (interaction.customId === 'roxy_modal_transcript') {
        settings.setTranscriptChannel(guildId,
            interaction.fields.getTextInputValue('channel_id').trim());
    } else if (interaction.customId === 'roxy_modal_color') {
        settings.setEmbedColor(guildId, interaction.fields.getTextInputValue('color').trim());
    }

    await interaction.reply({ content: '✅ Nastavení bylo uloženo do databáze.', ephemeral: true });
}

async function roleSelect(interaction) {
    if (!isGuildAdmin(interaction)) {
        await interaction.reply({ content: 'Na tuto akci nemáš oprávnění.', ephemeral: true });
        return;
    }

    const parts = interaction.customId.split(':');
    const categoryId = Number(parts[1]);
    if (parts.length !== 2 || !Number.isSafeInteger(categoryId) || categoryId < 1) {
        await interaction.reply({ content: 'Neplatná kategorie.', ephemeral: true });
        return;
    }

    const roleIds = [];
    for (const roleId of interaction.values) {
        const role = await interaction.guild.roles.fetch(roleId);
        if (!role || role.id === interaction.guild.id) {
            await interaction.reply({ content: 'Některá vybraná role není platná.', ephemeral: true });
            return;
        }
        roleIds.push(role.id);
    }

    categories.setCategoryRoles(interaction.guildId, categoryId, roleIds);
    await interaction.update({ content: '✅ Přístupové role byly uloženy.', components: [] });
}

async function categorySelect(interaction) {
    await interaction.deferReply({ ephemeral: true });
    try {
        const categoryId = Number(interaction.values[0]);
        if (!Number.isSafeInteger(categoryId) || categoryId < 1) throw new Error('Neplatná kategorie.');
        const channel = await tickets.createTicket(interaction, categoryId);
        await interaction.editReply({ content: '✅ Tvůj ticket byl vytvořen: ' + channel.toString() });
    } catch (error) {
        console.error('[TICKET] Create failed:', error);
        await interaction.editReply({ content: '❌ ' + error.message });
    }
}

async function closeTicket(interaction) {
    const ticket = tickets.getTicket(interaction.guildId, interaction.channelId);
    if (!ticket) {
        await interaction.reply({ content: 'Tento kanál není evidovaný ticket.', ephemeral: true });
        return;
    }
    if (!(await ticketAccess(interaction, ticket))) {
        await interaction.reply({ content: 'Nemáš oprávnění zavřít tento ticket.', ephemeral: true });
        return;
    }
    if (ticket.status !== 'open') {
        await interaction.reply({ content: 'Tento ticket je již zavřený.', ephemeral: true });
        return;
    }

    const row = new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId('roxy_ticket_close_confirm')
            .setLabel('Ano, zavřít ticket').setStyle(ButtonStyle.Danger),
        new ButtonBuilder().setCustomId('roxy_ticket_close_cancel')
            .setLabel('Zpět').setStyle(ButtonStyle.Secondary)
    );
    await interaction.reply({
        content: 'Opravdu chceš zavřít tento ticket?',
        components: [row], ephemeral: true
    });
}

async function closeConfirm(interaction) {
    await interaction.deferReply({ ephemeral: true });
    const ticket = tickets.getTicket(interaction.guildId, interaction.channelId);
    if (!ticket || !(await ticketAccess(interaction, ticket)) || ticket.status !== 'open') {
        await interaction.editReply({ content: 'Ticket neexistuje, již je zavřený nebo nemáš oprávnění.' });
        return;
    }

    try {
        await interaction.channel.permissionOverwrites.edit(ticket.user_id, {
            SendMessages: false
        }, { reason: 'RoxySMP ticket closed by ' + interaction.user.id });

        const closed = tickets.setTicketClosed(interaction.guildId, interaction.channelId);
        const config = settings.getSettings(interaction.guildId);
        const embed = new EmbedBuilder()
            .setColor(config?.embed_color || '#5865F2')
            .setTitle('🔒 Ticket byl uzavřen')
            .setDescription('Ticket uzavřel <@' + interaction.user.id + '>. Historie zůstává dostupná oprávněnému týmu.')
            .setFooter({ text: 'RoxySMP Ticket System' })
            .setTimestamp(new Date(closed.closed_at));

        const row = new ActionRowBuilder().addComponents(
            new ButtonBuilder().setCustomId('roxy_ticket_transcript')
                .setLabel('Transcript').setEmoji('📄').setStyle(ButtonStyle.Secondary),
            new ButtonBuilder().setCustomId('roxy_ticket_delete')
                .setLabel('Smazat ticket').setEmoji('🗑️').setStyle(ButtonStyle.Danger)
        );
        await interaction.channel.send({ embeds: [embed], components: [row], allowedMentions: { parse: [] } });
        await interaction.editReply({ content: '✅ Ticket byl uzavřen.' });
    } catch (error) {
        console.error('[TICKET] Close failed:', error);
        await interaction.editReply({ content: '❌ Ticket se nepodařilo uzavřít. Zkontroluj oprávnění bota.' });
    }
}

async function makeTranscript(channel, ticket) {
    const collected = [];
    let before;
    while (collected.length < 500) {
        const batch = await channel.messages.fetch({
            limit: Math.min(100, 500 - collected.length),
            ...(before ? { before } : {})
        });
        if (!batch.size) break;
        collected.push(...batch.values());
        let oldest = null;
        for (const message of batch.values()) {
            if (!oldest || BigInt(message.id) < BigInt(oldest.id)) oldest = message;
        }
        if (!oldest || batch.size < 100) break;
        before = oldest.id;
    }

    collected.sort((a, b) => BigInt(a.id) < BigInt(b.id) ? -1 : BigInt(a.id) > BigInt(b.id) ? 1 : 0);
    const lines = [
        'ROXYSMP TICKET TRANSCRIPT',
        'Server ID: ' + ticket.guild_id,
        'Channel ID: ' + ticket.channel_id,
        'Ticket owner ID: ' + ticket.user_id,
        'Category ID: ' + ticket.category_id,
        'Status: ' + ticket.status,
        'Created: ' + new Date(ticket.created_at).toISOString(),
        'Closed: ' + (ticket.closed_at ? new Date(ticket.closed_at).toISOString() : 'Not closed'),
        'Messages: ' + collected.length,
        '----------------------------------------'
    ];

    for (const message of collected) {
        const attachments = [...message.attachments.values()].map(file => file.url).join('\n');
        const text = [
            '[' + message.createdAt.toISOString() + '] ' + message.author.tag + ' (' + message.author.id + ')',
            message.content || '[No text content]',
            attachments ? 'Attachments:\n' + attachments : '',
            '----------------------------------------'
        ].filter(Boolean).join('\n');
        if (lines.join('\n').length + text.length > 350000) {
            lines.push('[Transcript truncated: size limit reached.]');
            break;
        }
        lines.push(text);
    }
    return Buffer.from(lines.join('\n'), 'utf8');
}

async function transcript(interaction) {
    await interaction.deferReply({ ephemeral: true });
    try {
        const ticket = tickets.getTicket(interaction.guildId, interaction.channelId);
        if (!ticket) throw new Error('Ticket nebyl nalezen.');
        if (!(await ticketAccess(interaction, ticket))) throw new Error('Nemáš oprávnění vytvořit transcript.');

        const file = new AttachmentBuilder(await makeTranscript(interaction.channel, ticket), {
            name: 'roxysmp-ticket-' + ticket.channel_id + '.txt'
        });
        const config = settings.getSettings(interaction.guildId);

        if (config?.transcript_channel_id) {
            const target = await interaction.guild.channels.fetch(config.transcript_channel_id);
            if (!target || target.type !== ChannelType.GuildText) throw new Error('Transcript kanál není platný textový kanál.');
            const bot = await interaction.guild.members.fetchMe();
            const perms = target.permissionsFor(bot);
            if (!perms || !perms.has([
                PermissionFlagsBits.ViewChannel,
                PermissionFlagsBits.SendMessages,
                PermissionFlagsBits.AttachFiles
            ])) throw new Error('Bot nemá oprávnění odeslat transcript.');

            const embed = new EmbedBuilder()
                .setColor(config.embed_color || '#5865F2')
                .setTitle('📄 RoxySMP | Ticket Transcript')
                .addFields(
                    { name: 'Autor ticketu', value: '<@' + ticket.user_id + '>', inline: true },
                    { name: 'Ticket kanál', value: ticket.channel_id, inline: true }
                )
                .setTimestamp();
            await target.send({ embeds: [embed], files: [file], allowedMentions: { parse: [] } });
            await interaction.editReply({ content: '✅ Transcript byl odeslán do <#' + target.id + '>.' });
        } else {
            await interaction.editReply({ content: 'Transcript je připraven.', files: [file] });
        }
    } catch (error) {
        console.error('[TICKET] Transcript failed:', error);
        await interaction.editReply({ content: '❌ ' + error.message });
    }
}

async function deleteTicket(interaction) {
    await interaction.deferReply({ ephemeral: true });
    const ticket = tickets.getTicket(interaction.guildId, interaction.channelId);
    if (!ticket) {
        await interaction.editReply({ content: 'Tento kanál není evidovaný ticket.' });
        return;
    }
    if (!(await ticketStaff(interaction, ticket))) {
        await interaction.editReply({ content: 'Mazat tickety mohou pouze oprávnění pracovníci.' });
        return;
    }

    const row = new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId('roxy_ticket_delete_confirm')
            .setLabel('Ano, trvale smazat').setStyle(ButtonStyle.Danger),
        new ButtonBuilder().setCustomId('roxy_ticket_delete_cancel')
            .setLabel('Zrušit').setStyle(ButtonStyle.Secondary)
    );
    await interaction.editReply({
        content: '⚠️ Opravdu chceš smazat ticket? Doporučujeme nejdříve uložit transcript.',
        components: [row]
    });
}

async function deleteConfirm(interaction) {
    await interaction.deferUpdate();
    const ticket = tickets.getTicket(interaction.guildId, interaction.channelId);
    if (!ticket || !(await ticketStaff(interaction, ticket))) {
        await interaction.editReply({ content: 'Ticket neexistuje nebo nemáš oprávnění.', components: [] });
        return;
    }

    const channel = interaction.channel;
    await channel.delete('RoxySMP ticket deleted by ' + interaction.user.id);
    try {
        tickets.deleteTicketRecord(interaction.guildId, channel.id);
    } catch (error) {
        console.error('[TICKET] Database cleanup failed after channel deletion:', error);
    }
}

async function ticketButton(interaction) {
    if (!interaction.inGuild()) {
        await interaction.reply({ content: 'Tuto akci lze použít pouze na serveru.', ephemeral: true });
        return;
    }
    switch (interaction.customId) {
        case 'roxy_ticket_close': return closeTicket(interaction);
        case 'roxy_ticket_close_confirm': return closeConfirm(interaction);
        case 'roxy_ticket_close_cancel':
            return interaction.update({ content: 'Zavření ticketu bylo zrušeno.', components: [] });
        case 'roxy_ticket_transcript': return transcript(interaction);
        case 'roxy_ticket_delete': return deleteTicket(interaction);
        case 'roxy_ticket_delete_confirm': return deleteConfirm(interaction);
        case 'roxy_ticket_delete_cancel':
            return interaction.update({ content: 'Mazání ticketu bylo zrušeno.', components: [] });
        default: return;
    }
}

async function handleInteraction(interaction) {
    if (interaction.isChatInputCommand()) {
        if (interaction.commandName === 'setup') await setupCommand.execute(interaction);
        return;
    }
    if (interaction.isButton()) {
        if (interaction.customId.startsWith('roxy_ticket_')) await ticketButton(interaction);
        else if (interaction.customId.startsWith('roxy_setup_')) await setupButton(interaction);
        return;
    }
    if (interaction.isModalSubmit()) {
        await modalSubmit(interaction);
        return;
    }
    if (interaction.isRoleSelectMenu()) {
        await roleSelect(interaction);
        return;
    }
    if (interaction.isStringSelectMenu() && interaction.customId === 'roxy_ticket_category') {
        await categorySelect(interaction);
    }
}

module.exports = handleInteraction;
