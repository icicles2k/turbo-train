export default ({ fail }) => ({
  level: 'staff', raw: true, about: 'Makes the bot say something (pings are disabled).', usage: '[text]', cooldown: 5,
  run: (c) => c.say(c.rest(2000) || fail('What should I say?'))
});
