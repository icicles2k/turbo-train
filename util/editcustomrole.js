export default (k) => ({
  level: 'all', raw: true, aliases: ['customrole'], about: 'Renames or recolours your custom role.', cooldown: 10,
  usage: '[name <text> | color <#hex>]', examples: ['name Galactico', 'color #ffd700', 'assign @user @role'],
  async run(c) {
    const { fail, env, CustomRoles } = k, { msg, guild } = c;
    const action = c.next()?.toLowerCase();
    const protectedRoles = new Set([...env.staffRoles, ...env.adminRoles, ...env.trialModRoles, env.eventBanRole]);
    if (action === 'assign') {
      if (!k.isAdmin(await k.executor(msg))) return k.remove(msg);
      const member = await c.member('assign a custom role to');
      const role = guild.roles.cache.get(c.id() ?? '') ?? fail('Mention the role to assign.');
      if (role.managed || role.id === guild.id || protectedRoles.has(role.id) || !role.editable) fail('That role cannot be a custom role.');
      await CustomRoles.updateOne({ _id: `${guild.id}:${member.id}` }, { $set: { roleId: role.id } }, { upsert: true });
      return c.say(`<@${member.id}> can now edit the **${role.name}** role.`);
    }
    const record = (await CustomRoles.findOne({ _id: `${guild.id}:${msg.author.id}` })) ?? fail('You do not have a custom role. Ask an admin to assign one.');
    const role = guild.roles.cache.get(record.roleId) ?? fail('Your custom role no longer exists.');
    if (protectedRoles.has(role.id) || !role.editable) fail('I cannot edit that role.');
    const value = c.rest(100), why = `Custom role edit by ${msg.author.username}`;
    if (action === 'name' && value) await role.setName(value, why);
    else if ((action === 'color' || action === 'colour') && /^#?[0-9a-f]{6}$/i.test(value)) await role.edit({ colors: { primaryColor: parseInt(value.replace('#', ''), 16) }, reason: why });
    else fail('Use `editcustomrole name <text>` or `editcustomrole color <#hex>`.');
    await k.reply(msg, 'Updated your custom role.');
  }
});
