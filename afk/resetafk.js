export default (k) => ({
  level: 'staff', flags: { all: 'Everyone (admins)' }, about: "Removes a user's AFK status.", usage: '[user] | --all',
  async run(c) {
    if (c.f.all) {
      if (!k.isAdmin(await k.executor(c.msg))) return k.remove(c.msg);
      const count = await k.clearAfk(c.guild.id);
      return c.say(`Cleared ${k.code(count)} AFK status${count === 1 ? '' : 'es'}.`);
    }
    const user = await c.user('reset the AFK of');
    if (!(await k.afkMap(c.guild.id)).has(user.id)) k.fail('This user is not AFK.');
    await k.clearAfk(c.guild.id, user.id);
    await c.say(`Removed the AFK status for <@${user.id}>.`);
  }
});
