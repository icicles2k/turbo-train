import { lookup } from 'node:dns';
import { request as httpRequest } from 'node:http';
import { request as httpsRequest } from 'node:https';
import { BlockList, isIP } from 'node:net';

// linkinfo opens addresses that users type, so anything inside the host's own network is refused.
const internal = new BlockList();
for (const [net, bits] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12],
  ['192.0.0.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['224.0.0.0', 3]]) internal.addSubnet(net, bits, 'ipv4');
for (const [net, bits] of [['::', 96], ['64:ff9b::', 96], ['64:ff9b:1::', 48], ['100::', 64], ['2001::', 32], ['2002::', 16],
  ['fc00::', 7], ['fe80::', 10], ['fec0::', 10], ['ff00::', 8]]) internal.addSubnet(net, bits, 'ipv6');

export const isPublicIp = (ip) => !!isIP(ip) && !internal.check(ip, isIP(ip) === 4 ? 'ipv4' : 'ipv6');

// Checks the address actually being connected to, so DNS cannot be swapped after a check.
const publicLookup = (host, options, done) => {
  lookup(host, { ...options, all: true }, (error, addresses) => {
    if (!error && !addresses.every((a) => isPublicIp(a.address))) error = new Error('private address');
    if (error) return done(error, '', 4);
    if (options.all) return done(null, addresses);
    done(null, addresses[0].address, addresses[0].family);
  });
};

export function head(url) {
  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (!/^https?:$/.test(url.protocol) || url.port || (isIP(host) && !isPublicIp(host))) return Promise.reject(new Error('blocked address'));
  const send = url.protocol === 'https:' ? httpsRequest : httpRequest;
  return new Promise((resolve, reject) => {
    send(url, { method: 'HEAD', lookup: publicLookup, signal: AbortSignal.timeout(5000), agent: false }, (res) => {
      res.resume();
      resolve({ status: res.statusCode ?? 0, headers: res.headers });
    }).on('error', reject).end();
  });
}
