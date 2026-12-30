const GROUPS = ['Events', 'Util', 'Fun', 'Manager', 'Moderation', 'Alts', 'Shortcuts', 'Minigames', 'Reminders', 'Lockdowns', 'Afk'];

export default (k) => ({
  level: 'all', about: 'Shows all available commands.', usage: '<command>',
  async run(c) {
    const { embed, Colors, commands } = k;
    const staff = k.isStaff(await k.executor(c.msg));
    const visible = commands.filter((x) => staff || (x.level === 'all' && x.name !== 'warnings'));
    if (c.done) {
      const rows = GROUPS.map((group) => {
        const names = visible.filter((x) => x.group === group).map((x) => `\`${x.name}\``).sort();
        return [`${group} (${names.length})`, names.join(', ')];
      });
      return c.msg.channel.send({ embeds: [embed({ color: Colors.info, author: c.msg.client, title: `Commands (${visible.length})`, rows,
        footer: `Use /${visible.find((x) => x.name === "help")?.group.toLowerCase() ?? "util"} help to view command details.` })] });
    }
    const target = k.find(c.next());
    if (!target || !visible.includes(target)) k.fail('This command does not exist.');
    const lines = (list) => list.map((text) => `${target.group.toLowerCase()} ${target.name} ${text}`.trim()).join('\n');
    const flags = Object.entries(target.flags ?? {}).filter(([, text]) => text).map(([flag, text]) => `\`--${flag}\` ${text}`);
    const global = target.raw ? '' : [...(target.dry ? ['dry'] : []), 'out', 'keep', 'quiet'].map((f) => `--${f}`).join(' ');
    await c.msg.channel.send({ embeds: [embed({ author: c.msg.client, title: `${target.group.toLowerCase()} ${target.name}`, description: target.about, rows: [
      ['Usage', lines([target.usage ?? ''])], ['Flags', flags.join('\n')], ['Global flags', global],
      ['Examples', target.examples && lines(target.examples)], ['Aliases', target.aliases?.join(', ')],
      ['Cooldown', target.cooldown ? `${target.cooldown} seconds` : null]
    ] })] });
  }
});
