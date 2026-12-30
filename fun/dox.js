export default ({ pick, send }) => ({
  level: 'staff', about: 'Posts an obviously fake "dox".', usage: '[user]', cooldown: 60,
  async run(c) {
    const user = await c.user();
    await send(c.msg, [
      `**Totally fake dox of <@${user.id}>** (none of this is real)`,
      `IP: 999.${Math.floor(Math.random() * 900) + 100}.0.1`,
      `Address: ${pick(['12 Offside Lane, VAR City', '90th Minute, Injury Time Road', 'Row Z, Bench End'])}`,
      `Weakness: ${pick(['penalty shootouts', 'the offside rule', 'Monday mornings'])}`
    ].join('\n'));
  }
});
