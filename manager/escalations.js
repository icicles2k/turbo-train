export default (k) => {
  const describe = (s) => `**${s.warns}** active warnings: ${s.action === 'MUTE' ? `mute for ${k.duration(s.duration ?? 0)}` : s.action.toLowerCase()}`;
  return {
    level: 'staff', aliases: ['escalation', 'ladder'], about: 'Shows or edits what happens at a number of active warnings.', usage: '<add|remove>',
    examples: ['', 'add 3 mute 1h', 'add 5 kick', 'remove 3'],
    async run(c) {
      const { fail } = k;
      const action = c.next()?.toLowerCase() ?? 'list';
      const { escalations } = await k.getConfig(c.guild.id);
      if (action === 'list') {
        const text = [...escalations].sort((a, b) => a.warns - b.warns).map(describe).join('\n');
        return c.msg.channel.send({ embeds: [k.embed({ color: k.Colors.warning, title: 'Warning Ladder', description: text || 'The ladder is empty, so nothing happens automatically.' })] });
      }
      if (!k.isAdmin(await k.executor(c.msg))) return k.remove(c.msg);
      if (!['add', 'remove', 'rm'].includes(action)) fail('Use `add`, `remove`, or nothing to show the ladder.');
      const warns = Number(c.next());
      if (!Number.isInteger(warns) || warns < 1 || warns > 20) fail('Give a number of warnings from 1 to 20.');
      const others = escalations.filter((s) => s.warns !== warns);
      let text;
      if (action === 'add') {
        const type = c.next()?.toUpperCase();
        if (!['MUTE', 'KICK', 'BAN'].includes(type)) fail('The punishment must be `mute`, `kick` or `ban`.');
        let ms = null;
        if (type === 'MUTE') {
          ms = k.parseDuration(c.next()) ?? fail('A mute needs a duration.');
          if (ms > k.MAX_TIMEOUT) fail('A mute can last at most 28 days.');
        }
        const step = { warns, action: type, duration: ms };
        await k.updateConfig(c.guild.id, { $set: { escalations: [...others, step] } });
        text = `Saved: ${describe(step)}.`;
      } else {
        if (others.length === escalations.length) fail(`There is no step for ${warns} warnings.`);
        await k.updateConfig(c.guild.id, { $set: { escalations: others } });
        text = `Removed the step for **${warns}** warnings.`;
      }
      await c.say(text);
      void k.logAction(c.guild, 'Warning Ladder Changed', [['Change', text], ['Changed by', k.who(c.msg.author.id)]]);
    }
  };
};
