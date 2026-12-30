export default (k) => ({
  level: 'staff', dry: true, aliases: ['muteduration', 'mutetime'], about: "Changes the duration of a target's mute.",
  usage: '[id] [duration] <reason>', examples: ['1537241823267791008 6h', '1537241823267791008 +30m'],
  flags: { 'reason=': 'Set the reason', nodm: 'Do not DM the target' },
  async run(c) {
    const { fail, duration, MAX_TIMEOUT } = k;
    const record = await k.findCase(c);
    if (record.type !== 'MUTE') fail('That infraction is not a mute.');
    const member = await k.resolveMember(c.guild, record.userId);
    k.assertCanModerate(await k.executor(c.msg), member, 'change the mute of', 'moderatable');
    const raw = c.next() ?? fail('You must provide a new duration.');
    const sign = raw.startsWith('+') ? 1 : raw.startsWith('-') ? -1 : 0;
    const amount = k.parseDuration(sign ? raw.slice(1) : raw) ?? fail('You must provide a valid duration.');
    const reason = c.f.reason ?? c.rest();
    if (!member.isCommunicationDisabled()) fail('This target is not muted.');
    const next = sign ? Math.max(0, member.communicationDisabledUntilTimestamp - Date.now()) + sign * amount : amount;
    if (next < 1000) fail('You must set a duration greater than a second.');
    if (next > MAX_TIMEOUT) fail('You cannot set a duration longer than 28 days.');
    c.results.push({ case: record._id, target: member.id, duration: duration(next) });
    if (c.dry) return k.send(c.msg, `Would set the mute of <@${member.id}> to ${duration(next)}.`);
    const ran = await k.locked(`duration:${member.id}`, async () => {
      await member.timeout(next, k.truncate(`Mute duration changed by ${c.msg.author.username}${reason && `: ${reason}`}`, 512));
      await k.Infractions.updateOne({ _id: record._id }, { $set: { duration: Date.now() - record.createdAt + next, endsAt: new Date(Date.now() + next), endNotified: false } });
      await c.say(`Updated duration for <@${member.id}>. (${duration(next)})`);
      if (!c.f.nodm) void k.sendDm(member.user, k.dmEmbed(c.guild, 'DURATION', reason || 'No reason provided.', record._id, [['Expires', duration(next)]]));
    });
    if (!ran) fail('Whoops! Double duration change prevented.');
  }
});
