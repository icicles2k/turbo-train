export default (k) => ({
  level: 'staff', about: 'Shows the details of an infraction.', usage: '[id]', aliases: ['infractioninfo', 'punishinfo', 'caseinfo'],
  flags: { json: 'Raw record' },
  async run(c) {
    const record = await k.findCase(c);
    if (c.f.json) return k.send(c.msg, `\`\`\`json\n${k.truncate(JSON.stringify(record, null, 1).replace(/```/g, ''), 1900)}\n\`\`\``);
    c.results.push(record);
    await c.msg.channel.send({ embeds: [k.infractionEmbed(record, 'F')] });
  }
});
