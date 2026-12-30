export default (k) => ({
  level: 'staff', dry: true, aliases: ['sm'], about: 'Sets the slowmode of a channel.', usage: '<seconds>', examples: ['30', '+10', '0'],
  flags: { 'channel=': 'Another channel', 'reason=': 'Audit log reason' },
  async run(c) {
    const { fail, send } = k, { msg, f } = c;
    const channel = f.channel ? c.guild.channels.cache.get(f.channel.replace(/\D/g, '')) : msg.channel;
    if (!channel || !('setRateLimitPerUser' in channel)) fail('Slowmode cannot be changed in this channel.');
    const by = await k.executor(msg);
    if (!channel.permissionsFor(by)?.has('ViewChannel')) fail('You cannot view that channel.');
    const current = channel.rateLimitPerUser ?? 0, input = c.next();
    if (!input) return send(msg, `The current slowmode is **${current}** ${current === 1 ? 'second' : 'seconds'}.`);
    if (!/^[+-]?\d+$/.test(input)) fail('Please provide a valid number of seconds.');
    const seconds = /^[+-]/.test(input) ? current + Number(input) : Number(input);
    if (seconds < 0 || seconds > 21_600) fail('The slowmode must be between 0 and 21600 seconds.');
    c.results.push({ channel: channel.id, from: current, to: seconds });
    if (c.dry) return send(msg, `Would set slowmode in <#${channel.id}> to ${seconds}s.`);
    if (seconds > 45 && k.isTrialMod(by) && !(await k.confirm(msg, "You are restricted to `45 seconds` as a trial moderator. If you've received permission from a higher up, press Confirm within `30 seconds`."))) fail('Cancelled or timed out.');
    await channel.setRateLimitPerUser(seconds, k.truncate(f.reason ?? `Slowmode changed by ${msg.author.username}`, 500));
    if (!f.quiet) await send(msg, seconds ? `Slowmode set to \`${seconds}\` ${seconds === 1 ? 'second' : 'seconds'}.` : 'Slowmode has been turned off, good luck!');
  }
});
