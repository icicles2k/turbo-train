export default (k) => ({
  level: 'staff', dry: true, about: 'Bans a member from events.', usage: '[user] [reason]', flags: { 'reason=': 'Set the reason', nodm: 'Do not DM' },
  async run(c) {
    const member = await c.member('event ban');
    k.assertCanModerate(await k.executor(c.msg), member, 'event ban');
    await k.setEventBan(c, member, true, c.f.reason ?? c.reason());
    c.results.push({ target: member.id });
    await (c.dry ? k.send(c.msg, `Would event ban <@${member.id}>.`) : c.say(`Event banned <@${member.id}>.`));
  }
});
