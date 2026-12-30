import { inspect } from 'node:util';

const AsyncFunction = (async () => {}).constructor;

export default (k) => ({
  level: 'manager', raw: true, about: 'Evaluates JavaScript.', usage: '[--async] [code]',
  async run(c) {
    const { env, fail, truncate } = k;
    let input = c.rest(4000);
    const isAsync = /^(--|—|-)async\s/.test(input);
    if (isAsync) input = input.replace(/^\S+\s+/, '');
    const source = input.replace(/^```(?:js|javascript)?\n?/i, '').replace(/```$/, '').trim() || fail('You must provide some code to run.');
    const start = performance.now();
    let output, title = '**Result**';
    try {
      const result = await new AsyncFunction('message', 'client', 'db', 'k', isAsync ? source : `return (${source});`)(c.msg, c.msg.client, k, k);
      output = typeof result === 'string' ? result : inspect(result, { depth: 1, maxArrayLength: 20 });
    } catch (error) {
      title = '**Error**';
      output = String(error);
    }
    for (const secret of [env.token, env.mongoUrl, env.redisUrl, env.apiKey]) if (secret) output = output.replaceAll(secret, '[redacted]');
    const shown = truncate(output.replace(/```/g, '`\u200b``'), 1800) || 'undefined';
    await k.send(c.msg, `${title} (${(performance.now() - start).toFixed(1)}ms)\n\`\`\`js\n${shown}\n\`\`\``).catch(k.noop);
  }
});
