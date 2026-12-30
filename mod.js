import { env } from './config.js';
import { AltGroups, EventStrikes, getConfig, Infractions, Reminders } from './db.js';
import { Colors, embed, fetchMember, logAction, modLog, sendDm } from './ui.js';
import { code, DAY, duration, fail, newId, noop, truncate, unix, who } from './util.js';

export const label = (type) => type[0] + type.slice(1).toLowerCase();
const COLOR = { UNBAN: 'success', UNMUTE: 'success', NOTE: 'success', VERBAL: 'warning', WARN: 'warning', MUTE: 'warning', KICK: 'orange', FILESTRIKE: 'orange', BAN: 'danger' };

export const infractionEmbed = (i, style = 'R') => embed({
  color: Colors[COLOR[i.type]],
  rows: [
    ['Action', label(i.type) + (i.source === 'AUTOMOD' ? ' [Automod]' : '')],
    ['Moderator', who(i.moderatorId), true], ['Target', who(i.userId), true],
    ['Reason', i.reason], ['Message', i.content],
    ['Duration', i.duration != null && duration(i.duration)],
    ['Expires', i.expiresAt && `<t:${unix(i.expiresAt)}:${style}>`],
    ['ID', code(i._id), true], ['Date', `<t:${unix(i.createdAt)}:${style}>`, true]
  ]
});

const DM = {
  WARN: ["You've been warned in {server}.", 'warning', 'You received a warning, further infractions may result in an escalated punishment.'],
  MUTE: ["You've been muted in {server}.", 'warning'],
  UNMUTE: ["You've been unmuted in {server}.", 'success', 'Your mute has elapsed, you may now resume chatting. Please follow the rules!'],
  KICK: ["You've been kicked from {server}.", 'orange', 'You may rejoin the server, but further infractions may result in escalated punishments.'],
  BAN: ["You've been banned from {server}.", 'danger'],
  DURATION: ['Your duration was updated in {server}.', 'success'],
  REASON: ['Your reason was updated in {server}.', 'success']
};
export function dmEmbed(guild, key, reason, id, extra = []) {
  const [title, color, description] = DM[key];
  return embed({ title: title.replace('{server}', () => guild.name), color: Colors[color], description, author: guild.client, rows: [['Reason', reason], ...extra, ['ID', code(id)]] });
}

const EXPIRY = { WARN: 30, VERBAL: 1, MUTE: 30 };
const APPLY = {
  MUTE: (o, why) => o.member.timeout(o.durationMs, why),
  UNMUTE: (o, why) => o.member.timeout(null, why),
  KICK: (o, why) => o.member.kick(why),
  BAN: (o, why) => o.guild.members.ban(o.user.id, { reason: why, deleteMessageSeconds: o.deleteSeconds ?? 0 }),
  UNBAN: (o, why) => o.guild.members.unban(o.user.id, why)
};

// Saves the case, applies it on Discord, then DMs and logs without making the moderator wait.
export async function punish(type, o) {
  const days = o.days ?? EXPIRY[type], now = Date.now();
  const expiresAt = o.expiresInMs !== undefined ? (o.expiresInMs ? new Date(now + o.expiresInMs) : null) : (days ? new Date(now + days * DAY) : null);
  const record = {
    _id: newId(), guildId: o.guild.id, type, source: o.source ?? 'MANUAL', userId: o.user.id, moderatorId: o.moderator.id,
    reason: o.reason, content: o.content, duration: o.durationMs, endsAt: o.durationMs ? new Date(now + o.durationMs) : null,
    endNotified: false, createdAt: new Date(now), expiresAt,
    purgeAt: expiresAt && env.retentionDays ? new Date(+expiresAt + env.retentionDays * DAY) : null
  };
  await Infractions.insertOne(record);

  const notify = () => {
    if (o.nodm || ['NOTE', 'VERBAL', 'UNBAN', 'FILESTRIKE'].includes(type) || (type === 'BAN' && !o.member)) return false;
    const rows = [...(o.dmRows ?? [])], lasts = o.durationMs ?? o.expiresInMs ?? (type === 'WARN' && days ? days * DAY : 0);
    if (lasts) rows.push(['Expires', duration(lasts)]);
    return sendDm(o.user, dmEmbed(o.guild, type, o.reason, record._id, rows));
  };

  const dmFirst = type === 'KICK' || type === 'BAN'; // they cannot be messaged afterwards
  let dm = dmFirst ? await notify() : null;
  try {
    await APPLY[type]?.(o, truncate(`${o.reason} (by ${o.moderator.username})`, 512));
  } catch (error) {
    await Infractions.deleteOne({ _id: record._id });
    throw error;
  }
  if (type === 'UNMUTE') await Infractions.updateMany({ guildId: o.guild.id, userId: o.user.id, type: 'MUTE' }, { $set: { endNotified: true } });
  dm ??= notify();
  if (type !== 'NOTE' && !o.nolog) void modLog(o.guild, infractionEmbed(record));
  return { record, dm };
}

export const notExpired = () => ({ $or: [{ expiresAt: null }, { expiresAt: { $gt: new Date() } }] });
export const countWarns = (guildId, userId, sinceMs) =>
  Infractions.countDocuments({ guildId, userId, type: 'WARN', ...(sinceMs ? { createdAt: { $gte: new Date(Date.now() - sinceMs) } } : notExpired()) });

export async function escalate(member, moderator) {
  const [warns, config] = await Promise.all([countWarns(member.guild.id, member.id), getConfig(member.guild.id)]);
  const step = config.escalations.find((s) => s.warns === warns);
  if (!step) return;
  if (!{ MUTE: member.moderatable, KICK: member.kickable, BAN: member.bannable }[step.action]) return console.warn(`Escalation cannot ${step.action} ${member.id}.`);
  await punish(step.action, {
    guild: member.guild, user: member.user, member, moderator,
    reason: `Accumulating ${warns} warnings within 30 days.`, durationMs: step.action === 'MUTE' ? step.duration : undefined
  });
}

export async function findAlts(guildId, userId) {
  return (await AltGroups.findOne({ guildId, ids: userId }))?.ids.filter((id) => id !== userId) ?? [];
}
export async function linkAlts(guildId, a, b) {
  const groups = await AltGroups.find({ guildId, ids: { $in: [a, b] } }).toArray();
  if (groups.some((g) => g.ids.includes(a) && g.ids.includes(b))) return false;
  const ids = [...new Set([a, b, ...groups.flatMap((g) => g.ids)])];
  await AltGroups.deleteMany({ _id: { $in: groups.map((g) => g._id) } });
  await AltGroups.insertOne({ guildId, ids });
  return true;
}
export async function clearAlts(guildId, userId) {
  const count = (await findAlts(guildId, userId)).length;
  if (count > 1) await AltGroups.updateOne({ guildId, ids: userId }, { $pull: { ids: userId } });
  else await AltGroups.deleteOne({ guildId, ids: userId });
  return count;
}

export async function findCase(c) {
  const id = c.next() ?? fail('You must provide an infraction ID.');
  return (await Infractions.findOne({ _id: id, guildId: c.guild.id })) ?? fail('There was no infraction found with this ID.');
}

export const eventRole = () => env.eventBanRole ?? fail('Set EVENT_BAN_ROLE_ID in .env first.');
export async function setEventBan(c, member, banned, reason) {
  const role = eventRole();
  if (member.roles.cache.has(role) === banned) fail(banned ? 'This user is already event banned.' : 'This user is not event banned.');
  if (c.dry) return;
  await member.roles[banned ? 'add' : 'remove'](role, truncate(`${reason} (by ${c.msg.author.username})`, 512));
  if (!banned) await EventStrikes.deleteMany({ guildId: c.guild.id, userId: member.id });
  void logAction(c.guild, banned ? 'Event Banned' : 'Event Unbanned', [['User', who(member.id), true], ['Moderator', who(c.msg.author.id), true], ['Reason', reason]]);
  if (!c.f.nodm) void sendDm(member.user, embed({
    color: banned ? Colors.danger : Colors.success,
    title: banned ? `You've been banned from events in ${c.guild.name}.` : `You can join events in ${c.guild.name} again.`,
    rows: [['Reason', reason]]
  }));
}
export const resolveMember = async (guild, id) => (await fetchMember(guild, id)) ?? fail('That user is not in the server.');

export function schedule(client, reminder) {
  const wait = reminder.at - Date.now();
  if (wait > DAY) return void setTimeout(() => schedule(client, reminder), DAY); // timers max out near 24 days
  setTimeout(async () => {
    try {
      if (!(await Reminders.findOneAndDelete({ _id: reminder._id }))) return;
      const options = { content: `<@${reminder.userId}>, reminder: ${reminder.text}`, allowedMentions: { users: [reminder.userId] } };
      const channel = await client.channels.fetch(reminder.channelId).catch(noop);
      if (!(channel?.isSendable() && (await channel.send(options).catch(noop)))) await (await client.users.fetch(reminder.userId)).send(options).catch(noop);
    } catch (error) {
      console.error('Reminder failed:', error);
    }
  }, Math.max(wait, 0));
}
