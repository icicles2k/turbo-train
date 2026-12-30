export default ({ Infractions, redis }) => ({
  level: 'staff', about: 'Returns the latency of Discord, MongoDB and Redis.',
  async run(c) {
    const time = async (job) => {
      const start = performance.now();
      return job().then(() => `${Math.round(performance.now() - start)}ms`, () => 'unreachable');
    };
    const start = performance.now();
    const sent = await c.msg.channel.send('Pinging...');
    const trip = Math.round(performance.now() - start);
    const [mongo, cache] = await Promise.all([time(() => Infractions.findOne({}, { projection: { _id: 1 } })), time(() => redis.ping())]);
    await sent.edit(`Pong! (trip took **${trip}ms**) (gateway latency: **${Math.round(c.msg.client.ws.ping)}ms**) (MongoDB: **${mongo}**) (Redis: **${cache}**)`);
  }
});
