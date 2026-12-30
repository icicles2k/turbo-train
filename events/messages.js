import { afkMap, clearAfk } from '../db.js';
import { remove, reply } from '../ui.js';
import { noop } from '../util.js';

async function afk(message) {
  const statuses = await afkMap(message.guildId);
  if (!statuses.size) return;
  const own = statuses.get(message.author.id);
  if (own && Date.now() - own.since > 3000) {
    await clearAfk(message.guildId, message.author.id);
    const welcome = await reply(message, 'Welcome back! I removed your AFK.').catch(noop);
    if (welcome) setTimeout(() => void remove(welcome), 8000);
  }
  for (const user of message.mentions.users.values()) {
    const status = statuses.get(user.id);
    if (status && user.id !== message.author.id && !user.bot) await reply(message, `<@${user.id}> is currently AFK, reason: **${status.reason}**`).catch(noop);
  }
}

export default (client) => {
  client.on('messageCreate', (message) => {
    if (!message.inGuild() || message.author.bot || message.webhookId) return;
    void afk(message).catch((error) => console.error('AFK failed:', error));
  });
};
