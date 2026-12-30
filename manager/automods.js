import { ensureAutomodRules, RULE_DEFINITIONS } from '../../automod-rules.js';

const ACTIONS = ['WARN', 'MUTE', 'KICK', 'BAN'];
const durationLabel = (ms) => {
  if (!ms) return 'permanent';
  for (const [unit, size] of [['d', 86400000], ['h', 3600000], ['m', 60000], ['s', 1000]]) if (ms % size === 0) return `${ms / size}${unit}`;
  return `${ms}ms`;
};
const action = (value) => String(value ?? '').toUpperCase();
const ruleName = (kind) => kind === 'severe' ? 'Severe prohibited words' : kind === 'filtered' ? 'Filtered words' : kind[0].toUpperCase() + kind.slice(1);

export default (k) => ({
  level: 'admin', aliases: ['automod'], about: 'Manages individual automod detection rules.',
  usage: 'list | create [type] [action] [duration] [reason] | set_action [rule_id] [action] | set_duration [rule_id] [duration] | set_reason [rule_id] [reason] | set_additional_info [rule_id] [additional_info] | delete [rule_id]',
  examples: ['list', 'set_action 1380327243645063409 Ban', 'set_duration 1380327243645063409 1d', 'set_reason 1380327243645063409 Sending prohibited words', 'delete 1380327243645063409'],
  async run(c) {
    const rules = await ensureAutomodRules(c.guild.id);
    const sub = (c.next() ?? 'list').toLowerCase();
    if (sub === 'list') {
      const entries = rules.map((rule) => `**${ruleName(rule.kind)}** · \`${rule.id}\`\n${rule.action} · ${durationLabel(rule.durationMs)}\n${rule.reason}${rule.additionalInfo ? `\n_${rule.additionalInfo}_` : ''}`);
      return c.msg.channel.send({ embeds: [k.embed({ color: k.Colors.info, title: 'Automod Rules', description: entries.join('\n\n').slice(0, 4000), footer: { text: 'Each detection has its own automatically generated rule ID.' } })] });
    }

    if (sub === 'create') {
      const kind = (c.next() ?? '').toLowerCase();
      const type = action(c.next());
      const rawDuration = c.next();
      const reason = c.rest();
      if (!Object.hasOwn(RULE_DEFINITIONS, kind)) k.fail(`Unknown detection type. Choose: ${Object.keys(RULE_DEFINITIONS).join(', ')}.`);
      if (rules.some((rule) => rule.kind === kind)) k.fail('That detection already has a rule. Edit its existing rule instead.');
      if (!ACTIONS.includes(type)) k.fail(`Action must be ${ACTIONS.join(', ')}.`);
      if (!rawDuration) k.fail('Provide a duration, or use permanent.');
      const durationMs = rawDuration.toLowerCase() === 'permanent' ? 0 : k.parseDuration(rawDuration);
      if (durationMs === null) k.fail('Invalid duration. Use 1d, 2h, 30m, or permanent.');
      if (type === 'MUTE' && (!durationMs || durationMs > 28 * 86400000)) k.fail('Mute rules need a duration between 1 second and 28 days.');
      if (!reason) k.fail('Provide a reason.');
      const rule = { id: k.newId(), kind, action: type, durationMs, reason, additionalInfo: '' };
      await k.updateConfig(c.guild.id, { $push: { automodRules: rule } });
      await c.say(`Created **${ruleName(kind)}** with rule ID \`${rule.id}\`.`);
      void k.logAction(c.guild, 'Automod Rule Created', [['Rule ID', rule.id, true], ['Detection', kind, true], ['Action', type, true], ['Duration', durationLabel(durationMs), true], ['Reason', reason], ['Changed by', k.who(c.msg.author.id), true]]);
      return;
    }

    const id = c.next();
    if (!id) k.fail('Provide an automod rule ID.');
    const rule = rules.find((entry) => entry.id === id) ?? k.fail('There was no automod rule with that ID.');
    if (sub === 'delete') {
      await k.updateConfig(c.guild.id, { $pull: { automodRules: { id } } });
      await c.say(`Deleted the **${ruleName(rule.kind)}** rule.`);
      void k.logAction(c.guild, 'Automod Rule Deleted', [['Rule ID', id, true], ['Detection', rule.kind, true], ['Changed by', k.who(c.msg.author.id), true]]);
      return;
    }

    let update;
    if (sub === 'set_action') {
      const value = action(c.next());
      if (!ACTIONS.includes(value)) k.fail(`Action must be ${ACTIONS.join(', ')}.`);
      update = { action: value };
    } else if (sub === 'set_duration') {
      const raw = c.next();
      if (!raw) k.fail('Provide a duration, or use permanent.');
      const value = raw.toLowerCase() === 'permanent' ? 0 : k.parseDuration(raw);
      if (value === null) k.fail('Invalid duration. Use 1d, 2h, 30m, or permanent.');
      if (rule.action === 'MUTE' && (!value || value > 28 * 86400000)) k.fail('Mute rules need a duration between 1 second and 28 days.');
      update = { durationMs: value };
    } else if (sub === 'set_reason' || sub === 'set_additional_info') {
      const value = c.rest();
      if (!value) k.fail('Provide the new text.');
      update = sub === 'set_reason' ? { reason: value } : { additionalInfo: value };
    } else k.fail('Use list, create, set_action, set_duration, set_reason, set_additional_info, or delete.');

    const nextRules = rules.map((entry) => entry.id === id ? { ...entry, ...update } : entry);
    await k.updateConfig(c.guild.id, { $set: { automodRules: nextRules } });
    await c.say(`Updated **${ruleName(rule.kind)}** (${id}).`);
    void k.logAction(c.guild, 'Automod Rule Updated', [['Rule ID', id, true], ['Detection', rule.kind, true], ['Change', `${Object.keys(update)[0]}: ${Object.values(update)[0]}`], ['Changed by', k.who(c.msg.author.id), true]]);
  }
});
