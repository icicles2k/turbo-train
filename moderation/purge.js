export default (k) => ({
  level: 'staff', dry: true, aliases: ['clear', 'prune'], about: 'Deletes messages in a channel.', usage: '[amount] <channel> <user>',
  flags: { 'user=': 'Only this user', 'channel=': 'In this channel', bots: 'Only bots', humans: 'Only people', 'contains=': 'Only messages with this text', links: 'Only links', files: 'Only attachments', pinned: 'Include pinned' },
  async run(c) {
    const { fail, plural, code, who, DAY } = k, { msg, guild, f } = c;
    const amount = Number(c.next() ?? fail('You must provide a number of messages to delete.'));
    if (!Number.isInteger(amount) || amount < 1 || amount > 100) fail('You can delete between 1 and 100 messages.');
    let channelId = f.channel?.replace(/\D/g, '') ?? c.id(/^<#(\d{17,20})>$/) ?? (guild.channels.cache.has(c.peek() ?? '') ? c.peek() : undefined);
    if (channelId && !f.channel) c.next();
    const channel = channelId ? guild.channels.cache.get(channelId) : msg.channel;
    const userId = f.user?.replace(/\D/g, '') || (c.done ? null : (c.userId() ?? fail('Invalid user ID.')));
    if (!channel || !('bulkDelete' in channel)) fail('I cannot delete messages in that channel.');
    if (!channel.permissionsFor(await k.executor(msg))?.has('ViewChannel')) fail('You cannot view that channel.');
    const me = guild.members.me ?? (await guild.members.fetchMe());
    if (!channel.permissionsFor(me)?.has(['ViewChannel', 'ReadMessageHistory', 'ManageMessages'])) fail('I do not have permission to delete messages.');

    const cutoff = Date.now() - 14 * DAY + 60_000; // Discord cannot bulk delete older messages
    const needle = f.contains?.toLowerCase();
    const found = (await channel.messages.fetch({ limit: 100 })).filter((m) =>
      m.id !== msg.id && m.createdTimestamp > cutoff && (f.pinned || !m.pinned) && (!userId || m.author.id === userId) &&
      (!f.bots || m.author.bot) && (!f.humans || !m.author.bot) && (!needle || m.content.toLowerCase().includes(needle)) &&
      (!f.links || /https?:\/\//i.test(m.content)) && (!f.files || m.attachments.size)
    ).first(amount);
    if (!found.length) fail('There are no messages for me to delete.');
    c.results.push({ channel: channel.id, matched: found.length });
    if (c.dry) return k.send(msg, `Would delete ${plural(found.length, 'message')} in <#${channel.id}>.`);
    const { size } = await channel.bulkDelete(found, true);
    c.clear = true;
    if (!f.quiet) {
      const note = await k.send(msg, `Deleted ${plural(size, 'message')} in <#${channel.id}>.`);
      setTimeout(() => void k.remove(note), 3000);
    }
    void k.logAction(guild, 'Messages Purged', [['Moderator', who(msg.author.id), true], ['Channel', `<#${channel.id}> (${channel.id})`, true], ['Messages', code(size)]]);
  }
});
