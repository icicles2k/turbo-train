export default (k) => ({
  level: 'staff', dry: true, aliases: ['rminfraction', 'removeinfraction', 'removepunish'], about: 'Removes infraction records.',
  usage: '[id] | [user] --all', flags: { all: 'Every infraction of a user', 'type=': 'With --all, only this type', silent: 'Do not DM', yes: 'Skip the --all confirmation' },
  async run(c) {
    const { fail, code, send, plural } = k, { msg, guild } = c;
    const senior = k.isAdmin(await k.executor(msg));
    const tell = (user, title, rest) => !c.f.silent && user && k.sendDm(user, k.embed({ color: k.Colors.success, author: msg.client, title: `${title} in ${guild.name}.`, ...rest }));
    if (c.f.all) {
      if (!senior) fail('You cannot remove all infractions.');
      const user = await c.user('remove infractions from');
      const filter = { guildId: guild.id, userId: user.id, ...(c.f.type && { type: c.f.type.toUpperCase() }) };
      const total = await k.Infractions.countDocuments(filter);
      if (!total) fail('This user has no strikes.');
      c.results.push({ target: user.id, removed: total });
      if (c.dry) return send(msg, `Would remove ${plural(total, 'infraction')}.`);
      if (!c.f.yes && !(await k.confirm(msg, `This will permanently delete ${code(total)} infraction(s). Are you sure?`))) fail('Cancelled.');
      const { deletedCount } = await k.Infractions.deleteMany(filter);
      await c.say(`Removed ${code(deletedCount)} infraction${deletedCount === 1 ? '' : 's'}.`);
      return tell(user, 'Your infractions were removed', { description: `${plural(deletedCount, 'infraction')} removed from your data. If you have any queries about other punishments, please DM an Admin.` });
    }
    const record = await k.findCase(c);
    c.results.push({ case: record._id });
    if (c.dry) return send(msg, `Would remove ${code(record._id)}.`);
    if (!senior && !(await k.confirm(msg, 'This will permanently delete this infraction. If a higher up has given you permission, press Confirm within **`30 seconds`**.'))) fail('Cancelled or timed out.');
    await k.Infractions.deleteOne({ _id: record._id });
    if (!c.f.quiet) await send(msg, 'Infraction removed.');
    await tell(c.f.silent ? null : await msg.client.users.fetch(record.userId).catch(k.noop), 'One of your infractions was removed', { rows: [['ID', code(record._id)]] });
  }
});
