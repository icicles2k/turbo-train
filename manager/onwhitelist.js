export default (k) => ({
  level: 'staff', aliases: ['allowedlinks'], about: 'Shows every allowed link.',
  async run(c) {
    const pages = k.spoilerPages('Allowed links', (await k.getConfig(c.guild.id)).links ?? []);
    if (!pages.length) k.fail('There are no allowed links yet.');
    await k.paginate(c.msg, pages);
  }
});
