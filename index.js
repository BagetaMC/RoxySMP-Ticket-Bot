'use strict';
const { Client, GatewayIntentBits, Events, REST, Routes } = require('discord.js');
const database = require('./src/database/db');
const setupCommand = require('./src/commands/setup');
const handleInteraction = require('./src/events/interactionCreate');
async function start() {
    try {
        await database.initializeDatabase();
        const check = database.integrityCheck();
        if (check.integrity !== 'ok' || check.foreignKeyErrors.length) {
            throw new Error('SQLite integrity check failed: ' + JSON.stringify(check));
        }
        console.log('[DATABASE] Integrity check OK.');
        const backupPath = database.backupDatabase('startup');
        console.log('[DATABASE] Startup backup saved: ' + backupPath);
        database.startBackupScheduler();
        const token = process.env.BOT_TOKEN;
        if (!token) throw new Error('BOT_TOKEN není nastaven.');
        const client = new Client({ intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMessages, GatewayIntentBits.MessageContent] });
        client.on(Events.InteractionCreate, async interaction => {
            try { await handleInteraction(interaction); }
            catch (error) {
                console.error('[INTERACTION ERROR]', error);
                const response = { content: 'Nastala neočekávaná chyba. Zkus to znovu.', ephemeral: true };
                if (interaction.deferred || interaction.replied) await interaction.followUp(response).catch(() => {});
                else await interaction.reply(response).catch(() => {});
            }
        });
        client.once(Events.ClientReady, async readyClient => {
            console.log(`[BOT] Přihlášen jako ${readyClient.user.tag}`);
            try {
                const rest = new REST({ version: '10' }).setToken(token);
                await rest.put(Routes.applicationCommands(readyClient.user.id), { body: [setupCommand.data.toJSON()] });
                console.log('[COMMANDS] Slash příkazy zaregistrovány.');
            } catch (error) { console.error('[COMMANDS] Registrace selhala:', error); }
        });
        await client.login(token);
    } catch (error) { console.error('[STARTUP ERROR]', error); process.exitCode = 1; }
}
start();
