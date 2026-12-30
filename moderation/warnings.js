const FILTERS = { WARN: ['w', 'warns', 'onlywarns'], NOTE: ['n', 'notes'], VERBAL: ['v', 'verbals'] };

export default ({ showHistory, parseDuration, fail }) => ({
  level: 'all', aliases: ['warns', 'modlogs', 'infractions', 'punishments', 'cases', 'h', 'hist', 'history'], about: "Shows a user's infractions.", usage: '[user]',
  flags: {
    automod: 'Automod only', a: '', warns: 'Warns only', w: '', onlywarns: '', notes: 'Notes only', n: '', verbals: 'Verbals only', v: '', hidemods: 'Hide moderators', hm: '',
    'type=': 'Types, eg. mute,ban', 'limit=': 'Latest N', 'by=': 'Issued by this moderator', 'since=': 'Newer than, eg. 7d', active: 'Not expired'
  },
  run(c) {
    const { f } = c;
    const types = Object.keys(FILTERS).filter((type) => FILTERS[type].some((flag) => f[flag]));
    if (f.type) types.push(...f.type.toUpperCase().split(','));
    const latest = f.limit ? Number(f.limit) : undefined;
    if (f.limit && !(Number.isInteger(latest) && latest > 0 && latest <= 100)) fail('`--limit` takes 1 to 100.');
    return showHistory(c, {
      types, latest, automod: f.automod || f.a, hideMods: f.hidemods || f.hm, active: f.active,
      by: f.by?.replace(/\D/g, ''), since: f.since && (parseDuration(f.since) ?? fail('`--since` takes a duration.'))
    });
  }
});
