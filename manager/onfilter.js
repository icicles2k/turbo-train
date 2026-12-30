export default (k) => ({
  level: 'manager', aliases: ['filterlist', 'words'], about: 'Shows every word on the filter.',
  async run(c) {
    const { severe, filtered } = await k.getConfig(c.guild.id);
    const pages = [...k.spoilerPages('Severe', severe), ...k.spoilerPages('Filtered', filtered)];
    if (!pages.length) k.fail('The filter list is empty.');
    await k.paginate(c.msg, pages);
  }
});
