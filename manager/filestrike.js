const LIMIT = 3;

export default (k) => ({
  level: 'admin', dry: true, aliases: ['strike'], about: 'Files a strike against a staff member.', usage: '[member] [reason]', flags: { nodm: 'Do not DM' },
  async run(c) {
    const { fail, env } = k;
    const member = await c.member('strike');
    k.assertCanModerate(await k.executor(c.msg), member, 'strike');
    if (k.isManager(member.id)) fail('You cannot strike a bot manager.');
    if (!k.isStaff(member)) fail('This target is not a staff member.');
    const reason = c.reason();
    const filter = { guildId: c.guild.id, userId: member.id, cleared: false };
    if (c.dry) return k.send(c.msg, `Would give <@${member.id}> a staff strike.`);
    const ran = await k.locked(`strike:${member.id}`, async () => {
      await k.StaffStrikes.insertOne({ _id: k.newId(), ...filter, issuerId: c.msg.author.id, reason, createdAt: new Date() });
      const strikes = await k.StaffStrikes.countDocuments(filter);
      const reached = strikes >= LIMIT, failed = [];
      if (reached) {
        const staffRoles = new Set([...env.staffRoles, ...env.trialModRoles, ...env.adminRoles]);
        for (const role of member.roles.cache.filter((r) => staffRoles.has(r.id)).values()) {
          const ok = role.editable && (await member.roles.remove(role, `Reached ${LIMIT} staff strikes`).then(() => true, () => false));
          if (!ok) failed.push(role.name);
        }
        if (!failed.length) await k.StaffStrikes.updateMany(filter, { $set: { cleared: true } });
      }
      if (!c.f.nodm) void k.sendDm(member.user, k.embed({
        color: reached ? k.Colors.danger : k.Colors.warning, title: `You've received a strike from an Admin in ${c.guild.name}.`,
        description: reached ? 'This was your final strike. You will now be demoted.' : `You have ${k.plural(LIMIT - strikes, 'more strike')} left before you get demoted.`,
        rows: [['Reason', reason]]
      }));
      c.results.push({ target: member.id, strikes });
      await c.say(`Logged strike for <@${member.id}>.${failed.length ? ` I could not remove: ${failed.join(', ')}.` : ''}`);
    });
    if (!ran) fail('Whoops! Double strike prevented.');
  }
});
