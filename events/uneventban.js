export default (k) => ({
  level: 'staff', dry: true, about: 'Lifts an event ban.', usage: '[user] <reason>', flags: { 'reason=': 'Set the reason', nodm: 'Do not DM' },
  async run(c) {
    const member = await c.member('event unban');
    await k.setEventBan(c, member, false, c.f.reason ?? (c.rest() || 'No reason provided.'));
    c.results.push({ target: member.id });
    await (c.dry ? k.send(c.msg, `Would lift the event ban for <@${member.id}>.`) : c.say(`Lifted the event ban for <@${member.id}>.`));
  }
});
