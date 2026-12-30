export default (k) => ({
  level: 'staff', dry: true, aliases: ['mod', 'modnick'], about: "Moderates targets' nicknames.", usage: '[user...] <reason>',
  flags: { 'name=': 'Use this nickname', 'reason=': 'Set the reason', nodm: 'Do not DM' },
  async run(c) {
    const by = await k.executor(c.msg);
    const users = await c.targets('moderate the nickname of');
    const reason = c.f.reason ?? c.rest();
    const lines = [];
    for (const user of users) {
      const member = await k.resolveMember(c.guild, user.id);
      k.assertCanModerate(by, member, 'moderate the nickname of', 'manageable');
      const nickname = c.f.name?.slice(0, 32) ?? `Moderated Nickname ${k.newId().slice(-7)}`;
      c.results.push({ target: user.id, nickname });
      lines.push(`${c.dry ? 'Would moderate' : 'Moderated'} <@${user.id}> to \`${nickname}\`.`);
      if (c.dry) continue;
      await member.setNickname(nickname, k.truncate(`Nickname moderated by ${c.msg.author.username}${reason && `: ${reason}`}`, 512));
      if (!c.f.nodm) void k.sendDm(member.user, k.embed({
        color: k.Colors.black, author: { name: 'Nickname Moderated', iconURL: member.displayAvatarURL() },
        description: `Your nickname has been moderated in ${c.guild.name}. If you would like to change it, you can do so through **Edit Per-server Profile**.`,
        rows: [['Possible Reasons', '- Your name was not typeable on a standard English QWERTY keyboard.\n- Your name contained words that are not suitable for the server.\n- Your name was not mentionable.']]
      }));
    }
    await (c.dry ? k.send(c.msg, lines.join('\n')) : c.say(lines.join('\n')));
  }
});
