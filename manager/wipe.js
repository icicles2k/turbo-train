export default (k) => ({
  level: 'admin', dry: true, about: "Deletes a user's infractions.", usage: '[user]',
  async run(c) {
    const { fail, plural } = k;
    const user = await c.user('wipe the record of');
    if (user.id === c.msg.author.id && !k.isManager(user.id)) fail('You cannot wipe your own record.');
    const filter = { guildId: c.guild.id, userId: user.id };
    const [infractions, strikes, alts] = await Promise.all([k.Infractions.countDocuments(filter), k.StaffStrikes.countDocuments(filter), k.findAlts(c.guild.id, user.id)]);
    if (!infractions && !strikes && !alts.length) fail('This user has no record to wipe.');
    const summary = `${plural(infractions, 'infraction')}, ${plural(strikes, 'staff strike')} and ${plural(alts.length, 'alt link')}`;
    c.results.push({ target: user.id, infractions, strikes, alts: alts.length });
    if (c.dry) return k.send(c.msg, `Would delete ${summary}.`);
    if (!(await k.confirm(c.msg, `This permanently deletes **${summary}** for <@${user.id}>. Are you sure?`))) fail('Cancelled.');
    await Promise.all([k.Infractions.deleteMany(filter), k.StaffStrikes.deleteMany(filter), k.clearAlts(c.guild.id, user.id)]);
    await c.say(`Wiped the record of <@${user.id}>.`);
  }
});
