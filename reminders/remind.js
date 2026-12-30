export default (k) => ({
  level: 'all', raw: true, aliases: ['remindme', 'reminder'], about: 'Reminds you later.', usage: '[duration] [text]', examples: ['2h check the lineup'], cooldown: 5,
  async run(c) {
    const { fail, Reminders } = k, userId = c.msg.author.id;
    const ms = k.parseDuration(c.next()) ?? fail('You must provide a valid duration (eg. `30m`, `2h`, `3d`).');
    if (ms > 365 * k.DAY) fail('A reminder can be at most a year away.');
    const text = c.rest(1000) || fail('What should I remind you about?');
    if ((await Reminders.countDocuments({ userId })) >= 10) fail('You already have 10 reminders waiting.');
    const reminder = { _id: k.shortId(), userId, channelId: c.msg.channelId, text, at: new Date(Date.now() + ms) };
    await Reminders.insertOne(reminder);
    k.schedule(c.msg.client, reminder);
    await k.reply(c.msg, `I will remind you in ${k.duration(ms)}.`);
  }
});
