const LIMIT = 3;

export default (k) => ({
  level: 'staff', dry: true, about: `Gives an event strike; ${LIMIT} strikes is an event ban.`, usage: '[user] [reason]', flags: { 'reason=': 'Set the reason', nodm: 'Do not DM' },
  async run(c) {
    const role = k.eventRole();
    const member = await c.member('strike');
    k.assertCanModerate(await k.executor(c.msg), member, 'strike');
    const reason = c.f.reason ?? c.reason();
    if (member.roles.cache.has(role)) k.fail('This user is already event banned.');
    if (c.dry) return k.send(c.msg, `Would give <@${member.id}> an event strike.`);
    const ran = await k.locked(`event:${member.id}`, async () => {
      const filter = { guildId: c.guild.id, userId: member.id };
      await k.EventStrikes.insertOne({ _id: k.newId(), ...filter, issuerId: c.msg.author.id, reason, cleared: false, createdAt: new Date() });
      const strikes = await k.EventStrikes.countDocuments(filter);
      c.results.push({ target: member.id, strikes });
      if (strikes >= LIMIT) {
        await k.setEventBan(c, member, true, `Reached ${LIMIT} event strikes.`);
        await k.EventStrikes.deleteMany(filter);
        return c.say(`<@${member.id}> reached ${LIMIT} event strikes and is now event banned.`);
      }
      if (!c.f.nodm) void k.sendDm(member.user, k.embed({ color: k.Colors.warning, title: `You've received an event strike in ${c.guild.name}.`, rows: [['Reason', reason], ['Strikes', `${strikes}/${LIMIT}`]] }));
      await c.say(`Logged event strike ${strikes}/${LIMIT} for <@${member.id}>.`);
    });
    if (!ran) k.fail('Whoops! Double strike prevented.');
  }
});
