export default (k) => ({
  level: 'staff', dry: true, about: 'Changes the reason of an infraction.', usage: '[id] [reason]', flags: { nodm: 'Do not DM the target' },
  async run(c) {
    const record = await k.findCase(c);
    const reason = c.reason();
    c.results.push({ case: record._id, from: record.reason, to: reason });
    if (c.dry) return k.send(c.msg, `Would change the reason of ${k.code(record._id)}.`);
    await k.Infractions.updateOne({ _id: record._id }, { $set: { reason } });
    if (!c.f.quiet) await k.send(c.msg, `Reason changed. (${k.code(record._id)})`);
    const user = c.f.nodm ? null : await c.msg.client.users.fetch(record.userId).catch(k.noop);
    if (user) await k.sendDm(user, k.dmEmbed(c.guild, 'REASON', reason, record._id));
  }
});
