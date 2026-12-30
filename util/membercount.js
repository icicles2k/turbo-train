export default ({ reply }) => ({
  level: 'all', aliases: ['members'], about: 'Shows how many members are in the server.',
  run: (c) => reply(c.msg, `There are currently ${c.guild.memberCount} members in **${c.guild.name}**!`)
});
