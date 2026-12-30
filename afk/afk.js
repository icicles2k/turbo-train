export default ({ setAfk, reply }) => ({
  level: 'all', raw: true, cooldown: 5, about: 'Sets you as AFK.', usage: '<reason>',
  async run(c) {
    const reason = c.rest(100).replace(/\s+/g, ' ') || 'AFK';
    await setAfk(c.guild.id, c.msg.author.id, reason);
    await reply(c.msg, `Marked you as AFK, reason: **${reason}**`);
  }
});
