export default (k) => ({
  level: 'staff', dry: true, aliases: ['alts'], about: 'Links an alt to a target, or lists their alts.', usage: '[user] <alt>',
  async run(c) {
    const { fail, who, send } = k, { msg, guild } = c;
    const user = await c.user('look up the alts of');
    if (!c.done) {
      const other = await c.user('link');
      if (other.id === user.id) fail('You cannot link an account to itself.');
      c.results.push({ target: user.id, alt: other.id });
      if (c.dry) return send(msg, `Would link <@${other.id}> to <@${user.id}>.`);
      if (!(await k.linkAlts(guild.id, user.id, other.id))) fail('Those accounts are already linked.');
      await c.say(`Linked <@${other.id}> to <@${user.id}> as an alt.`);
      return k.logAction(guild, 'Account Linked', [['User', who(user.id)], ['Alt', who(other.id)], ['Moderator', who(msg.author.id)]]);
    }
    const alts = await k.findAlts(guild.id, user.id);
    if (!alts.length) fail(`<@${user.id}> has no alt accounts linked.`);
    c.results.push({ target: user.id, alts });
    const lines = await Promise.all(alts.map(async (id) =>
      `<@${id}> (\`${id}\`): ${(await k.fetchMember(guild, id)) ? 'in server' : (await k.isBanned(guild, id)) ? 'banned' : 'not in server'}`));
    await send(msg, k.truncate(`Alts of <@${user.id}>:\n-# ${lines.join(', ')}`, 2000));
  }
});
