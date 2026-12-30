export default ({ send, redis, lifecycle }) => ({
  level: 'staff', aliases: ['restart'], about: 'Restarts the bot.',
  async run(c) {
    console.log(`Reboot requested by ${c.msg.author.username} (${c.msg.author.id}).`);
    await send(c.msg, 'Rebooting...');
    // The new process reads this once it is online and posts "Rebooted in ...".
    await redis.set('reboot', JSON.stringify({ channelId: c.msg.channelId, startedAt: Date.now() }), 'EX', 300);
    await lifecycle.restart();
  }
});
