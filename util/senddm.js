export default ({ embed, sendDm, fail }) => ({
  level: 'staff', raw: true, about: 'Sends a target a private message.', usage: '[user] [message]',
  async run(c) {
    const user = await c.user('message');
    if (user.bot) fail('You cannot send a message to a bot.');
    const text = c.rest(1800) || fail('You must provide a message to send.');
    if (!(await sendDm(user, embed({ author: c.msg.client, title: `You received a message from the ${c.guild.name} moderators.`, description: text })))) fail('I cannot message this target.');
    await c.say(`<@${user.id}>, check your DMs.`);
  }
});
