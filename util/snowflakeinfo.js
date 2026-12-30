export default ({ embed, unix, fail }) => ({
  level: 'all', aliases: ['snowflake'], about: 'Decodes a Discord ID.', usage: '[id]',
  async run(c) {
    const id = c.id(/^(?:<(?:@[!&]?|#))?(\d{15,20})>?$/) ?? fail('You must provide a Discord ID.');
    const value = BigInt(id), created = Number(value >> 22n) + 1_420_070_400_000;
    await c.msg.channel.send({ embeds: [embed({ title: 'Snowflake', rows: [
      ['ID', id], ['Created', `<t:${unix(created)}:F> (<t:${unix(created)}:R>)`],
      ['Worker', String((value >> 17n) & 31n), true], ['Process', String((value >> 12n) & 31n), true], ['Increment', String(value & 4095n), true]
    ] })] });
  }
});
