import { readdirSync } from 'node:fs';
import { Client, GatewayIntentBits, Options, Partials } from 'discord.js';
import { env } from './config.js';
import { connect, disconnect } from './db.js';
import { loadCommands, registerSlashCommands, dispatchInteraction } from './engine.js';
import { lifecycle } from './util.js';

const client = new Client({
  intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMembers, GatewayIntentBits.GuildMessages, GatewayIntentBits.MessageContent],
  partials: [Partials.Channel, Partials.Message],
  shards: 'auto',
  allowedMentions: { parse: ['users'], repliedUser: false },
  makeCache: Options.cacheWithLimits({
    ...Options.DefaultMakeCacheSettings,
    MessageManager: 100, ReactionManager: 0, PresenceManager: 0, VoiceStateManager: 0, GuildScheduledEventManager: 0,
    GuildInviteManager: 0, GuildStickerManager: 0, StageInstanceManager: 0
  })
});
client.on('error', (error) => console.error('Client error:', error));
process.on('unhandledRejection', (error) => console.error('Unhandled rejection:', error));

await Promise.all([connect(), loadCommands()]);
client.once('ready', async () => {
  try { await registerSlashCommands(client); }
  catch (error) { console.error('Slash command registration failed:', error); }
});
client.on('interactionCreate', (interaction) => { void dispatchInteraction(interaction); });

// Every file in events/ attaches its own listeners; it may return a server to close on shutdown.
const events = new URL('./events/', import.meta.url);
const servers = [];
for (const file of readdirSync(events)) servers.push((await import(new URL(file, events))).default(client));

async function close() {
  for (const server of servers) { server?.close(); server?.closeAllConnections(); }
  await client.destroy();
  await disconnect();
}
let stopping = false;
async function stop() {
  if (stopping) return;
  stopping = true;
  await close();
  process.exit(0);
}
process.once('SIGINT', stop);
process.once('SIGTERM', stop);

lifecycle.restart = async () => {
  await close();
  // Replaces this process with a fresh one. Windows has no execve, so there Docker or pm2 restarts it.
  if (process.platform !== 'win32' && process.execve) process.execve(process.execPath, [process.execPath, ...process.execArgv, ...process.argv.slice(1)], process.env);
  process.exit(1);
};

await client.login(env.token);
