export default (k) => ({
  level: 'all', aliases: ['ui'], about: 'Returns detailed information on a user.', usage: '<user>',
  async run(c) {
    const { unix, truncate } = k;
    const member = c.done ? await k.executor(c.msg) : await c.member('look up');
    const { user } = member;
    const roles = member.roles.cache.filter((r) => r.id !== c.guild.id).sort((a, b) => b.position - a.position).map(String).join(', ');
    // Alt links are moderation data, so only staff see them.
    const alts = k.isStaff(await k.executor(c.msg)) ? await k.findAlts(c.guild.id, member.id) : [];
    const gap = ['\u200B', '\u200B', true];
    await c.msg.channel.send({
      embeds: [k.embed({
        color: member.roles.highest.colors.primaryColor, author: { name: user.username, iconURL: user.displayAvatarURL() },
        thumbnail: user.displayAvatarURL(), description: `<@${member.id}>`,
        rows: [
          ['Username', user.username, true], ['ID', member.id, true], gap,
          ['Creation Date', `<t:${unix(user.createdTimestamp)}:F>`, true],
          ['Server Join Date', member.joinedTimestamp ? `<t:${unix(member.joinedTimestamp)}:F>` : 'Unknown', true], gap,
          ['Roles', truncate(roles, 1024) || 'No roles found.'],
          ['Alts', alts.map((id) => `<@${id}>`).join(', ')]
        ]
      })],
      allowedMentions: { parse: [] }
    });
  }
});
