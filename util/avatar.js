export default ({ embed }) => ({
  level: 'all', aliases: ['av'], about: 'Returns the avatar of a user.', usage: '<user>',
  async run(c) {
    const user = c.done ? c.msg.author : await c.user('look up');
    await c.msg.channel.send({ embeds: [embed({ author: { name: user.username, iconURL: user.displayAvatarURL() }, image: user.displayAvatarURL({ size: 4096 }) })] });
  }
});
