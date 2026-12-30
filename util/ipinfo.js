export default ({ isPublicIp, fail, embed }) => ({
  level: 'staff', about: 'Shows the rough location and network of a public IP address.', usage: '[ip]', cooldown: 5,
  async run(c) {
    const ip = c.next() ?? '';
    if (!isPublicIp(ip)) fail('You must provide a public IP address.');
    c.clear = true;
    const data = await (await fetch(`https://ipwho.is/${encodeURIComponent(ip)}`, { signal: AbortSignal.timeout(5000) })).json();
    if (!data.success) fail('No information was found for that address.');
    c.results.push(data);
    await c.msg.channel.send({ embeds: [embed({ title: ip, rows: [
      ['Country', data.country, true], ['Region', data.region, true], ['City', data.city, true],
      ['ISP', data.connection?.isp, true], ['ASN', data.connection?.asn ? `AS${data.connection.asn}` : null, true], ['Timezone', data.timezone?.id, true]
    ] })] });
  }
});
