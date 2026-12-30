export default (k) => ({
  level: 'admin', dry: true, about: 'Unlinks a target from their alts.', usage: '[user]',
  async run(c) {
    const user = await c.user('clear the alts of');
    const count = c.dry ? (await k.findAlts(c.guild.id, user.id)).length : await k.clearAlts(c.guild.id, user.id);
    if (!count) k.fail(`<@${user.id}> has no alt accounts linked.`);
    c.results.push({ target: user.id, removed: count });
    if (c.dry) return k.send(c.msg, `Would remove ${k.plural(count, 'alt')}.`);
    await c.say(`Removed ${k.code(count)} alt${count === 1 ? '' : 's'}.`);
    void k.logAction(c.guild, 'Alts Cleared', [['User', k.who(user.id), true], ['Moderator', k.who(c.msg.author.id), true], ['Alts', k.code(count)]]);
  }
});
