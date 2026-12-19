'use strict';

const {
    Client,
    GatewayIntentBits,
    Events,
    REST,
    Routes
} = require('discord.js');

const database = require('./src/database/db');
const setupCommand = require('./src/commands/setup');
const handleInteraction = require('./src/events/interactionCreate');

async function start() {
    try {
        console.log('[ROXY] Starting...');

        await database.initializeDatabase();

        console.log('[DATABASE] SQLite initialized.');

        const token = process.env.BOT_TOKEN;

        if (!token || typeof token !== 'string') {
            throw new Error('BOT_TOKEN is not configured.');
        }

        const client = new Client({
            intents: [
                GatewayIntentBits.Guilds
            ]
        });

        client.on(Events.InteractionCreate, async interaction => {
            try {
                await handleInteraction(interaction);
            } catch (error) {
                console.error('[INTERACTION] Failed:', error);

                const message = {
                    content: 'Nastala chyba při zpracování požadavku.',
                    ephemeral: true
                };

                try {
                    if (interaction.deferred || interaction.replied) {
                        await interaction.followUp(message);
                    } else if (interaction.isRepliable()) {
                        await interaction.reply(message);
                    }
                } catch (replyError) {
                    console.error('[INTERACTION] Reply failed:', replyError);
                }
            }
        });

        client.on('error', error => {
            console.error('[DISCORD] Client error:', error);
        });

        client.once(Events.ClientReady, async readyClient => {
            console.log('');
            console.log('[ROXY] ROXYSMP SYSTEM ONLINE');
            console.log('[ROXY] Bot: ' + readyClient.user.tag);
            console.log('[ROXY] Servers: ' + readyClient.guilds.cache.size);

            try {
                const rest = new REST({ version: '10' }).setToken(token);

                await rest.put(
                    Routes.applicationCommands(readyClient.user.id),
                    { body: [setupCommand.data.toJSON()] }
                );

                console.log('[COMMANDS] /setup registered.');
            } catch (error) {
                console.error('[COMMANDS] Registration failed:', error);
            }

            console.log('');
        });

        await client.login(token);
    } catch (error) {
        console.error('[ROXY] STARTUP FAILED:', error);
        process.exitCode = 1;
    }
}

start();