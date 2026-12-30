export default (k) => ({
  level: 'staff', dry: true, aliases: ['nick'], about: "Changes a user's nickname.", usage: '[user] <nickname>', flags: { 'reason=': 'Audit log reason' },
  async run(c) {
    const member = await c.member('change the nickname of');
    k.assertCanModerate(await k.executor(c.msg), member, 'change the nickname of', 'manageable', true);
    const nickname = c.rest(32);
    c.results.push({ target: member.id, nickname: nickname || null });
    if (c.dry) return k.send(c.msg, nickname ? `Would set the nickname to \`${nickname}\`.` : 'Would reset the nickname.');
    await member.setNickname(nickname || null, k.truncate(c.f.reason ?? `Changed by ${c.msg.author.username}`, 500));
    await c.say(nickname ? `Nickname set to \`${nickname}\`.` : `Nickname for **${member.user.username}** reset.`);
  }
});
