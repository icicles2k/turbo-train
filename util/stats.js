import { version as djs } from 'discord.js';
import pkg from '../../../package.json' with { type: 'json' };

export default ({ duration, send, Infractions }) => ({
  level: 'staff', about: "Shows the bot's statistics.",
  async run(c) {
    const { client } = c.msg;
    const stats = {
      uptime: duration(client.uptime),
      ping: `${Math.round(client.ws.ping)}ms`,
      memory: `${Math.round(process.memoryUsage().rss / 1024 / 1024)} MB`,
      totalGuilds: client.guilds.cache.size,
      totalPunishments: await Infractions.countDocuments({ guildId: c.guild.id, type: { $in: ['WARN', 'MUTE', 'KICK', 'FILESTRIKE', 'BAN'] } }),
      botVersion: `v${pkg.version}`,
      nodeVersion: process.version,
      discordJsVersion: `v${djs}`
    };
    c.results.push(stats);
    await send(c.msg, `\`\`\`json\n${JSON.stringify(stats, null, 2)}\n\`\`\``);
  }
});
