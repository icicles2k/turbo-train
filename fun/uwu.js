export default ({ fail, pick }) => ({
  level: 'staff', raw: true, about: 'Uwu-ifies some text.', usage: '[text]', cooldown: 5,
  async run(c) {
    const text = c.rest(1500) || fail('Give me some text.');
    const uwu = text.replace(/[rl]/g, 'w').replace(/[RL]/g, 'W').replace(/n([aeiou])/g, 'ny$1').replace(/N([aeiou])/g, 'Ny$1');
    await c.say(`${uwu} ${pick(['uwu', 'owo', '>w<', '^w^'])}`);
  }
});
