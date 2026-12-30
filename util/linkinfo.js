export default (k) => ({
  level: 'staff', about: 'Follows a link without opening it and shows where it goes.', usage: '[url]', cooldown: 5,
  async run(c) {
    const { fail, truncate } = k;
    const raw = c.next()?.replace(/^<|>$/g, '') ?? fail('You must provide a link.');
    let url, last;
    try { url = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`); } catch { fail('That is not a valid link.'); }
    const hops = [url.href];
    try {
      for (;;) {
        last = await k.head(url);
        const next = last.headers.location;
        if (last.status < 300 || last.status >= 400 || typeof next !== 'string' || hops.length > 5) break;
        url = new URL(next, url);
        hops.push(url.href);
      }
    } catch {
      fail('I could not open that link safely.');
    }
    c.clear = true;
    const flagged = hops.some((hop) => k.SCAM_DOMAINS.some((pattern) => pattern.test(hop)));
    c.results.push({ hops, status: last.status, flagged });
    await c.msg.channel.send({ embeds: [k.embed({
      color: flagged ? k.Colors.danger : k.Colors.info, title: flagged ? 'Link info: looks like a scam' : 'Link info',
      rows: [
        ['Redirects', truncate(hops.map((hop) => `\`${hop.replaceAll('`', '%60')}\``).join('\n'), 1024)],
        ['Status', String(last.status), true], ['Type', String(last.headers['content-type'] ?? 'Unknown'), true], ['Server', String(last.headers.server ?? 'Unknown'), true]
      ]
    })] });
  }
});
