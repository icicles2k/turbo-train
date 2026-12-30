import { getConfig, Infractions } from '../db.js';
import { ensureAutomodRules } from '../automod-rules.js';
import { countWarns, punish } from '../mod.js';
import { fetchMember, isStaff, remove } from '../ui.js';
import { DAY, HOUR, MINUTE, noop, normalizeLink, normalizeWord, plural, SCAM_DOMAINS } from '../util.js';

const LIMITS = { duplicates: 3, burst: 5, burstMs: 5000, mentions: 5, capsLetters: 12, capsRatio: 0.7, invisible: 5, emojis: 7, lines: 6, chars: 2000 };

const RULES = {
  scam: ['Sending a scam message.', 'you are not allowed to send scam messages.'],
  spam: ['Sending messages too fast.', 'slow down, you are sending messages too fast.'],
  duplicate: ['Sending duplicate messages.', 'you are not allowed to send duplicate messages.'],
  mentions: ['Mention spam.', 'you are not allowed to mention that many people at once.'],
  invisible: ['Sending zalgo or invisible characters.', 'you are not allowed to send zalgo or invisible characters.'],
  caps: ['Excessive capital letters.', 'please do not shout with excessive capital letters.'],
  emoji: ['Excessive emojis.', 'you are not allowed to send excessive emojis.'],
  walltext: ['Sending "walls" of spam or chaining messages.', 'you are not allowed to send walls of text.'],
  links: ['Sending unapproved links.', 'you are not allowed to send that link.'],
  severe: ['Use of racist and or homophobic terms.', 'you are not allowed to send prohibited words.'],
  filtered: ['Use of prohibited words.', 'you are not allowed to send prohibited words.']
};

const SCAM_PHRASES = [
  /free\s+(?:discord\s+)?nitro/i,
  /(?:nitro|steam)[^\n]{0,40}(?:gift|giveaway|airdrop)/i,
  /(?:gift|giveaway|airdrop)[^\n]{0,40}(?:nitro|steam)/i,
  /claim\s+(?:your|the|a)\s+(?:gift|reward|prize|nitro|airdrop)/i,
  /you(?:'|\u2019)?ve\s+been\s+(?:gifted|selected|chosen)/i,
  /(?:wallet|seed\s+phrase)[^\n]{0,30}(?:verify|connect|validate)/i
];
const HAS_LINK = /https?:\/\/|\b[a-z0-9-]+\.(?:com|net|org|gg|gift|xyz|ru|click|link|app|co|io)\b/i;
const LINKS = /\bhttps?:\/\/[^\s<>|]+|\b(?:[a-z0-9-]+\.)+(?:com|net|org|gg|gift|xyz|ru|click|link|app|co|io|me|tv|ly)\b(?:\/[^\s<>|]*)?/gi;
const INVISIBLE = /[\u200B\u200C\u200E\u200F\u202A-\u202E\u2060-\u2064\u2066-\u2069\uFEFF\u00AD\u180E]/gu;
const EMOJI = /<a?:\w+:\d+>|\p{Extended_Pictographic}/gu;

const allowedLink = (link, allowed) =>
  allowed.some((entry) => {
    if (entry.includes('/')) return link === entry || link.startsWith(`${entry}/`);
    const host = link.split('/')[0];
    return host === entry || host.endsWith(`.${entry}`);
  });

// One compiled pattern per word list; it is rebuilt only when the config object changes.
const patterns = new WeakMap();
function hasWord(text, words) {
  if (!words.length) return false;
  let pattern = patterns.get(words);
  if (!pattern) patterns.set(words, (pattern = new RegExp(`(?<![a-z])(?:${words.join('|')})(?:s|es|z|ing|ed|er|ers)?(?![a-z])`)));
  return pattern.test(text);
}

const recent = new Map();
export function prune() {
  for (const [key, list] of recent) if (Date.now() - list[list.length - 1].at > MINUTE) recent.delete(key);
}

function track(msg) {
  const key = `${msg.guildId}:${msg.author.id}`;
  const now = Date.now();
  const list = (recent.get(key) ?? []).filter((m) => now - m.at <= MINUTE);
  const text = msg.content;
  const duplicate = !!text.trim() && list.filter((m) => m.text === text).length >= LIMITS.duplicates;
  list.push({ text, at: now });
  recent.set(key, list);
  const spam = list.filter((m) => now - m.at <= LIMITS.burstMs).length >= LIMITS.burst;
  if (spam) recent.delete(key);
  return { spam, duplicate };
}

export function detect(msg, config) {
  const { content } = msg;
  const plain = content.normalize('NFKC');

  const scam = SCAM_DOMAINS.some((r) => r.test(plain)) || ((HAS_LINK.test(plain) || msg.mentions.everyone) && SCAM_PHRASES.some((r) => r.test(plain)));
  if (scam) return 'scam';

  const { spam, duplicate } = track(msg);
  if (spam) return 'spam';
  if (duplicate) return 'duplicate';
  if (msg.mentions.users.size + msg.mentions.roles.size > LIMITS.mentions) return 'mentions';
  if ((/\p{M}{4,}/u.test(content) || (content.match(INVISIBLE) ?? []).length >= LIMITS.invisible)) return 'invisible';

  const letters = content.replace(/https?:\/\/\S+|<[@#:][^>]+>|:\w+:/g, '').replace(/[^\p{L}]/gu, '');
  if (letters.length >= LIMITS.capsLetters && letters.replace(/[^\p{Lu}]/gu, '').length / letters.length >= LIMITS.capsRatio) return 'caps';
  if ((content.match(EMOJI) ?? []).length > LIMITS.emojis) return 'emoji';
  if ((content.split('\n').length > LIMITS.lines || content.length > LIMITS.chars)) return 'walltext';

  // The link filter is opt-in, so an empty allow list cannot start deleting every link.
  if ((config.links?.length ?? 0) > 0 && (plain.match(LINKS) ?? []).some((raw) => {
    const link = normalizeLink(raw);
    return link !== null && !allowedLink(link, config.links ?? []);
  })) return 'links';

  {
    const text = normalizeWord(content);
    if (hasWord(text, config.severe)) return 'severe';
    if (hasWord(text, config.filtered)) return 'filtered';
  }
  return null;
}


const ESCALATE = { recentMs: 5 * MINUTE, recentWarns: 2, recentMute: 4 * HOUR, activeWarns: 3, activeMute: 6 * HOUR, severeMute: 6 * HOUR, monthlyMutes: 5, month: 30 * DAY };

const busy = new Set();

async function automod(msg) {
  if (msg.system) return;
  const member = msg.member ?? (await fetchMember(msg.guild, msg.author.id));
  if (!member || isStaff(member)) return;
  const config = await getConfig(msg.guildId);
  const rules = await ensureAutomodRules(msg.guildId);
  config.automodRules = rules;
  const kind = detect(msg, config);
  if (kind && rules.some((rule) => rule.kind === kind)) await enforce(msg, member, kind, config);
}


async function enforce(msg, member, kind, config) {
  void remove(msg);
  if (busy.has(member.id)) return;
  busy.add(member.id);
  try {
    const [defaultReason, notice] = RULES[kind];
    const rule = (config.automodRules ?? []).find((entry) => entry.kind === kind);
    const reason = rule?.reason || defaultReason;
    const warning = kind === 'scam' ? '' : ' Continuing will result in a mute.';
    void msg.channel
      .send({ content: `<:uhoh:1579172266376302653> <@${member.id}>, ${notice}${warning}`, allowedMentions: { users: [member.id] } })
      .then((sent) => setTimeout(() => void remove(sent), 5000), noop);

    const base = { guild: msg.guild, user: member.user, member, moderator: msg.client.user, source: 'AUTOMOD' };
    const because = (text) => ({ ...base, content: msg.content, reason: `[Automod] ${text}`, ...(rule?.additionalInfo ? { dmRows: [['Additional Information', rule.additionalInfo]] } : {}) });

    if (rule) {
      const options = because(reason);
      if (rule.action === 'WARN') return await punish('WARN', { ...options, expiresInMs: rule.durationMs || 0 });
      if (rule.action === 'MUTE') {
        if (!member.moderatable) return console.warn(`Failed to auto-mute ${member.id} due to hierarchy issues.`);
        return await punish('MUTE', { ...options, durationMs: rule.durationMs });
      }
      if (rule.action === 'KICK') return await punish('KICK', options);
      if (rule.action === 'BAN') return await punish('BAN', options);
    }

    if (kind === 'severe' || kind === 'scam') return await mute(because(defaultReason), ESCALATE.severeMute);

    await punish('WARN', { ...because(defaultReason), days: 1 });

    if ((await countWarns(member.guild.id, member.id, ESCALATE.recentMs)) >= ESCALATE.recentWarns) {
      await mute(because(`Exceeding ${plural(ESCALATE.recentWarns, 'warn')} within 5 minutes.`), ESCALATE.recentMute);
    } else if ((await countWarns(member.guild.id, member.id)) >= ESCALATE.activeWarns) {
      await mute(because(`Exceeding ${ESCALATE.activeWarns} warnings.`), ESCALATE.activeMute);
    } else if ((await monthlyMutes(member)) >= ESCALATE.monthlyMutes) {
      await ban(base);
    }
  } finally {
    busy.delete(member.id);
  }
}

const monthlyMutes = (member) =>
  Infractions.countDocuments({
    guildId: member.guild.id, userId: member.id, type: 'MUTE', source: 'AUTOMOD',
    createdAt: { $gte: new Date(Date.now() - ESCALATE.month) }
  });

async function mute(o, durationMs) {
  if (!o.member.moderatable) return console.warn(`Failed to auto-mute ${o.member.id} due to hierarchy issues.`);
  const left = ESCALATE.monthlyMutes - (await monthlyMutes(o.member)) - 1;
  const info = left > 0
    ? `You have ${plural(left, 'more automute')} left this month before you get banned.`
    : 'This was your last automute this month. Your next violation will get you banned.';
  await punish('MUTE', { ...o, durationMs, dmRows: [['Additional Information', info]] });
  if (left <= 0) await ban(o);
}

async function ban(o) {
  if (!o.member.bannable) return console.warn(`Failed to auto-ban ${o.member.id} due to hierarchy.`);
  await punish('BAN', { ...o, content: undefined, reason: `[Automod] Exceeding ${ESCALATE.monthlyMutes} automod mutes within a month.` });
}

export default (client) => {
  client.on('messageCreate', (message) => {
    if (!message.inGuild() || message.author.bot || message.webhookId) return;
    void automod(message).catch((error) => console.error('Automod failed:', error));
  });
};
