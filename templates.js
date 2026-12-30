import { ChannelType, PermissionFlagsBits } from 'discord.js';
import { getConfig, Infractions, Locks, PendingLinks, PendingWords, updateConfig } from './db.js';
import { escalate, findAlts, label, punish } from './mod.js';
import {
  assertCanModerate, Colors, confirm, embed, executor, fetchMember, isAdmin, isBanned, isManager, isStaff, logAction, paginate, remove,
  reply, send, sendTemp
} from './ui.js';
import { chunk, code, DAY, duration, fail, Fail, locked, MAX_TIMEOUT, newId, noop, normalizeLink, normalizeWord, parseDuration, pick, plural, shortId, truncate, unix, who } from './util.js';

/* ---------- punishments: every punishing command is this with different settings ---------- */

const PAST = { WARN: 'Warned', NOTE: 'Created a note for', VERBAL: 'Logged verbal for', KICK: 'Kicked', MUTE: 'Muted', UNMUTE: 'Unmuted', BAN: 'Banned', UNBAN: 'Unbanned' };

function punishFlags(type) {
  const flags = { 'reason=': 'Set or replace the reason', nodm: 'Do not DM the target', 'dmtext=': 'Extra line in the DM', 'proof=': 'Evidence saved on the case', nolog: 'Skip the mod log (admins only)', alts: 'Include linked alts' };
  if (['WARN', 'NOTE', 'VERBAL', 'MUTE'].includes(type)) flags['expires='] = 'How long the case counts, eg. 7d or never';
  if (type === 'WARN') flags.noescalate = 'Do not run the warning ladder';
  if (type === 'MUTE') flags['duration='] = 'Mute length';
  if (type === 'BAN') flags['purge='] = 'Delete messages from the last 0s to 7d';
  if (type === 'KICK' || type === 'BAN') flags.yes = 'Skip the confirmation';
  return flags;
}

// Throws when this target cannot receive this punishment.
async function check(type, guild, by, user) {
  const member = await fetchMember(guild, user.id);
  if (type === 'BAN') {
    if (member) assertCanModerate(by, member, 'ban', 'bannable');
    else if (user.id === by.id) fail('You cannot ban yourself.');
    if (await isBanned(guild, user.id)) fail('This target is already banned.');
  } else if (type === 'UNBAN') {
    if (!(await isBanned(guild, user.id))) fail('The target is not banned.');
  } else {
    if (!member) fail('That user is not in the server.');
    if (type === 'UNMUTE') { if (!member.isCommunicationDisabled()) fail('This target is not muted.'); }
    else assertCanModerate(by, member, type.toLowerCase(), { KICK: 'kickable', MUTE: 'moderatable' }[type]);
    if (type === 'MUTE' && member.isCommunicationDisabled()) fail('This target is already muted.');
  }
  return member;
}

export function punishment({ type, about, aliases = [], fixed, hours, days, usage }) {
  return {
    level: 'staff', dry: true, aliases, flags: punishFlags(type),
    about: about ?? `${label(type)}s a target${fixed ? `: ${fixed}` : '.'}`,
    usage: usage ?? `[user...] ${type === 'MUTE' && !hours ? '[duration] ' : ''}${fixed ? '<extra detail>' : '[reason]'}`,
    async run(c) {
      const { msg, guild, f } = c, verb = type.toLowerCase();
      const by = await executor(msg);
      if (f.nolog && !isAdmin(by)) fail('Only admins can use `--nolog`.');
      const users = await c.targets(verb);

      let durationMs;
      if (type === 'MUTE') {
        const input = f.duration ?? (hours ? `${hours}h` : (c.next() ?? fail('You must provide a duration.')));
        durationMs = parseDuration(input) ?? fail('You must provide a valid duration (eg. `10s`, `30m`, `6h`, `2d`).');
        if (durationMs > MAX_TIMEOUT) fail('You cannot set a duration longer than 28 days.');
      }
      const lasts = !f.expires ? days : f.expires === 'never' ? 0 : (parseDuration(f.expires) ?? fail('`--expires` takes a duration or `never`.')) / DAY;
      let deleteSeconds = 86_400;
      if (f.purge) {
        const ms = f.purge === '0' || f.purge === '0s' ? 0 : (parseDuration(f.purge) ?? fail('`--purge` takes a duration.'));
        if (ms > 7 * DAY) fail('Discord only deletes up to 7 days of messages.');
        deleteSeconds = ms / 1000;
      }
      const extra = fixed ? c.rest(300) : '';
      // ">dm" used to send a message, so text after the target is treated as a mistake, not a warning.
      if (c.name === 'dm' && extra) fail('`dm` warns for DM advertising. To message someone, use `senddm`.');
      const reason = truncate(f.reason ?? (fixed ? (extra ? `${fixed} (${extra})` : fixed) : c.reason()), 500);

      if (f.alts) {
        const ids = new Set(users.map((u) => u.id));
        for (const user of [...users]) {
          for (const id of await findAlts(guild.id, user.id)) {
            if (ids.has(id)) continue;
            ids.add(id);
            const alt = await msg.client.users.fetch(id).catch(noop);
            if (alt) users.push(alt);
          }
        }
      }

      const many = users.length > 1, lines = [], ready = [];
      const skip = (user, error) => {
        if (!(error instanceof Fail)) console.error(error);
        if (!many) throw error;
        const message = error instanceof Fail ? error.message : 'Discord refused the action.';
        lines.push(`Skipped <@${user.id}>: ${message}`);
        c.results.push({ target: user.id, ok: false, error: message });
      };
      for (const user of users) {
        try { ready.push([user, await check(type, guild, by, user)]); } catch (error) { skip(user, error); }
      }

      const time = durationMs ? ` (${duration(durationMs)})` : '';
      if (c.dry) {
        for (const [user] of ready) c.results.push({ action: type, target: user.id, reason, duration: durationMs && duration(durationMs), dm: !f.nodm });
        const would = ready.map(([user]) => `Would ${verb} <@${user.id}>${time}: ${reason}`);
        return send(msg, truncate([...would, ...lines].join('\n') || 'Nothing would happen.', 2000));
      }
      if (!ready.length) return c.say(lines.join('\n'));
      const risky = (type === 'BAN' && fixed) || (ready.length > 1 && (type === 'BAN' || type === 'KICK'));
      if (risky && !f.yes && !(await confirm(msg, `${label(type)} ${ready.map(([u]) => `<@${u.id}>`).join(', ')} for **${reason}**?`))) fail('Cancelled.');

      for (const [user, member] of ready) {
        try {
          const apply = async () => {
            const [{ record, dm }, alts] = await Promise.all([
              punish(type, {
                guild, user, member, moderator: msg.author, reason, durationMs, days: lasts, deleteSeconds, nodm: f.nodm, nolog: f.nolog,
                content: f.proof, dmRows: f.dmtext ? [['Additional Information', f.dmtext]] : []
              }),
              many || f.alts ? [] : findAlts(guild.id, user.id)
            ]);
            let note = '';
            if (alts.length) note = `\n-# This target has the following alts registered: ${alts.slice(0, 3).map((id) => `<@${id}>`).join(', ')}${alts.length > 3 ? ` and +${alts.length - 3}` : ''}`;
            lines.push(`${PAST[type]} <@${user.id}>.${time} (${code(record._id)})${note}`);
            if (f.out) c.results.push({ action: type, target: user.id, case: record._id, reason, duration: durationMs && duration(durationMs), expires: record.expiresAt, dm: await dm, logged: !f.nolog && type !== 'NOTE' });
            if (type === 'WARN' && !f.noescalate) await escalate(member, msg.client.user);
          };
          if (!(await locked(`${type}:${user.id}`, apply))) fail(`Whoops! Double ${verb} prevented.`);
        } catch (error) {
          skip(user, error);
        }
      }
      await c.say(lines.join('\n'));
    }
  };
}

export const warnFor = (fixed, { days = 30, aliases } = {}) => punishment({ type: 'WARN', fixed, days, aliases });
export const muteFor = (hours) => punishment({ type: 'MUTE', hours });
export const banFor = (fixed) => punishment({ type: 'BAN', fixed });

/* ---------- roles ---------- */

export function roleChange(adding, aliases = []) {
  const verb = adding ? 'add' : 'remove';
  return {
    level: 'staff', dry: true, aliases, flags: { 'reason=': 'Audit log reason' },
    about: `${adding ? 'Adds a role to' : 'Removes a role from'} users.`, usage: '[user...] [role]',
    async run(c) {
      const { msg, guild } = c, by = await executor(msg);
      const users = await c.targets(`${verb} a role on`);
      if (c.done) fail(`You must provide a role to ${verb}.`);
      const id = c.id();
      const query = c.rest().toLowerCase();
      const role = (id ? guild.roles.cache.get(id) : guild.roles.cache.find((r) => r.name.toLowerCase() === query)) ?? fail('I cannot find that role.');
      if (role.id === guild.id || role.managed) fail(`You cannot ${verb} this role.`);
      if (by.id !== guild.ownerId && role.position >= by.roles.highest.position) fail(`You cannot ${verb} this role due to hierarchy issues.`);
      if (!role.editable) fail(`I cannot ${verb} this role due to hierarchy issues.`);
      const lines = [];
      for (const user of users) {
        try {
          const member = (await fetchMember(guild, user.id)) ?? fail('That user is not in the server.');
          assertCanModerate(by, member, `${verb} a role on`, 'manageable', true);
          if (member.roles.cache.has(role.id) === adding) fail(`This user ${adding ? 'already has' : 'does not have'} the **${role.name}** role.`);
          if (!c.dry) {
            await member.roles[verb](role, truncate(c.f.reason ?? `Role ${verb} by ${msg.author.username}`, 500));
            void logAction(guild, adding ? 'Role Added' : 'Role Removed', [['User', who(member.id), true], ['Moderator', who(msg.author.id), true], ['Role', `<@&${role.id}> (${role.id})`], ['Reason', c.f.reason]]);
          }
          lines.push(`${c.dry ? `Would ${verb}` : adding ? 'Added' : 'Removed'} the **${role.name}** role ${adding ? 'to' : 'from'} <@${member.id}>.`);
          c.results.push({ target: member.id, role: role.id });
        } catch (error) {
          if (users.length === 1 || !(error instanceof Fail)) throw error;
          lines.push(`Skipped <@${user.id}>: ${error.message}`);
        }
      }
      await (c.dry ? send(msg, lines.join('\n')) : c.say(lines.join('\n')));
    }
  };
}

/* ---------- history ---------- */

export async function showHistory(c, { types = [], automod, hideMods, latest, by, since, active }) {
  const { msg, guild } = c, staff = isStaff(await executor(msg));
  const target = c.done ? msg.author : await c.user('view');
  if (!staff && target.id !== msg.author.id) fail('You can only view your own infractions.');
  const cursor = Infractions.find({
    guildId: guild.id, userId: target.id,
    ...(automod && { source: 'AUTOMOD' }),
    ...(types.length && { type: { $in: types } }),
    ...(by && { moderatorId: by }),
    ...(since && { createdAt: { $gte: new Date(Date.now() - since) } }),
    ...(active && { $or: [{ expiresAt: null }, { expiresAt: { $gt: new Date() } }] })
  }).sort({ createdAt: latest ? -1 : 1 });
  const list = await (latest ? cursor.limit(latest) : cursor).toArray();
  c.results.push({ target: target.id, count: list.length });

  const kind = [automod && 'automod', types.map((t) => t.toLowerCase()).join('/')].filter(Boolean).join(' ');
  const filters = kind && `${kind} `;
  if (!list.length) return reply(msg, `${target.id === msg.author.id ? 'You have' : `${target.username} has`} no ${filters}strikes.`);

  const names = new Map();
  if (staff && !hideMods) {
    await Promise.all([...new Set(list.map((i) => i.moderatorId))].map(async (id) => names.set(id, (await msg.client.users.fetch(id).catch(noop))?.username ?? 'Unknown')));
  }
  await paginate(msg, chunk(list, 10).map((page) => embed({
    author: { name: target.username, iconURL: target.displayAvatarURL() },
    description: `Showing ${latest ? `the latest ${latest}` : 'all'} ${filters}infractions for <@${target.id}>.`,
    // Long reasons are trimmed so ten entries fit inside Discord's 6,000 character limit.
    rows: page.map((i) => [`ID: ${code(i._id)} | Moderator: ${names.get(i.moderatorId) ?? 'Hidden'}`,
      `**${label(i.type)}** - ${truncate(i.reason, 450)} - <t:${unix(i.createdAt)}:R>${i.expiresAt && +i.expiresAt <= Date.now() ? ' *(expired)*' : ''}`])
  })));
}
export const historyView = (about, options) => ({ level: 'staff', about, usage: '[user]', run: (c) => showHistory(c, options) });

/* ---------- word filter and link allow list ---------- */

export const WORDS = {
  noun: 'word', list: 'filter', pending: PendingWords,
  parse(c) {
    const word = normalizeWord(c.rest());
    if (!word) fail('You must provide a word or phrase.');
    return /^[a-z0-9 ]{2,40}$/.test(word) ? word : fail('You must provide a word/phrase from 2 to 40 letters, numbers and spaces.');
  },
  has: async (id, value) => { const c = await getConfig(id); return c.severe.includes(value) || c.filtered.includes(value); },
  add: (id, value, severe) => updateConfig(id, { $addToSet: { [severe ? 'severe' : 'filtered']: value } }),
  remove: (id, value) => updateConfig(id, { $pull: { severe: value, filtered: value } })
};
export const LINKS = {
  noun: 'link', list: 'link list', pending: PendingLinks,
  parse(c) {
    const link = normalizeLink(c.next()?.replace(/^<|>$/g, '') ?? '');
    return link && link.length <= 100 ? link : fail('You must provide a domain or link, such as `youtube.com`.');
  },
  has: async (id, value) => !!(await getConfig(id)).links?.includes(value),
  add: (id, value) => updateConfig(id, { $addToSet: { links: value } }),
  remove: (id, value) => updateConfig(id, { $pull: { links: value } })
};

// Managers add directly; everyone else's entry waits for approval.
export const suggest = (kind) => ({
  level: 'staff', about: `Adds a ${kind.noun} to the ${kind.list}.`, usage: `[${kind.noun}]`, flags: kind === WORDS ? { severe: 'Severe list' } : {},
  async run(c) {
    const { noun, list } = kind, { msg } = c, guildId = c.guild.id;
    const value = kind.parse(c);
    await remove(msg);
    if (await kind.has(guildId, value)) fail(`That ${noun} is already on the ${list}.`);
    if (isManager(msg.author.id)) {
      await kind.add(guildId, value, !!c.f.severe);
      return sendTemp(msg, `Added ${noun} to the ${list}.`, 5000);
    }
    if (await kind.pending.findOne({ guildId, [noun]: value })) fail(`That ${noun} is already on the whitelist.`);
    const _id = shortId();
    await kind.pending.insertOne({ _id, guildId, [noun]: value, severe: !!c.f.severe, suggestedBy: msg.author.id, createdAt: new Date() });
    await sendTemp(msg, `Added ${noun} to the whitelist. (${_id})`, 5000);
  }
});

export const drop = (kind, aliases) => ({
  level: 'manager', aliases, about: `Removes a ${kind.noun} from the ${kind.list}.`, usage: `[${kind.noun}]`,
  async run(c) {
    const value = kind.parse(c);
    await remove(c.msg);
    if (!(await kind.has(c.guild.id, value))) fail(`That ${kind.noun} is not on the ${kind.list}.`);
    await kind.remove(c.guild.id, value);
    await sendTemp(c.msg, `Removed ${kind.noun} from the ${kind.list}.`, 5000);
  }
});

export function review(kind, approve, all = false) {
  const { noun } = kind, verb = approve ? 'Approve' : 'Deny';
  return {
    level: 'admin', about: `${verb}s ${all ? `every suggested ${noun}` : `a suggested ${noun}`}.`, usage: all ? '' : '[id]',
    async run(c) {
      const guildId = c.guild.id;
      const id = all ? null : (c.next() ?? fail(`You must provide the ID of the ${noun}.`));
      const entries = await kind.pending.find({ guildId, ...(id && { _id: id.toUpperCase() }) }).toArray();
      if (!entries.length) fail(all ? `There are no ${noun}s on the whitelist.` : `No ${noun} was found with that ID.`);
      if (all && !(await confirm(c.msg, `${verb} all ${plural(entries.length, `suggested ${noun}`)}?`))) fail('Cancelled.');
      if (approve) for (const e of entries) if (!(await kind.has(guildId, e[noun]))) await kind.add(guildId, e[noun], e.severe);
      await kind.pending.deleteMany({ _id: { $in: entries.map((e) => e._id) } });
      await c.say(`${approve ? 'Approved' : 'Denied'} ${plural(entries.length, noun)}.`);
    }
  };
}

export const pendingList = (kind, aliases) => ({
  level: 'admin', aliases, about: `Shows the ${kind.noun}s waiting for approval.`,
  async run(c) {
    const { noun } = kind;
    const list = await kind.pending.find({ guildId: c.guild.id }).sort({ createdAt: 1 }).toArray();
    if (!list.length) fail(`There are no ${noun}s on the whitelist.`);
    const lines = list.map((e) => `\`${e._id}\` ||${e[noun]}||${kind === WORDS ? ` (${e.severe ? 'severe' : 'filtered'})` : ''} by <@${e.suggestedBy}>`);
    await paginate(c.msg, chunk(lines, 8).map((page) => embed({ color: Colors.info, title: `Waiting for approval (${list.length})`, description: page.join('\n') })));
  }
});

// Spoiler-wrapped entries packed into embed descriptions of at most 3,000 characters.
export function spoilerPages(title, values) {
  const blocks = [];
  for (const piece of [...values].sort().map((v) => `||${v}||`)) {
    if (blocks.length && blocks.at(-1).length + piece.length + 2 <= 3000) blocks[blocks.length - 1] += `, ${piece}`;
    else blocks.push(piece);
  }
  return blocks.map((description) => embed({ color: Colors.warning, title: `${title} (${values.length})`, description }));
}

/* ---------- fun ---------- */

// {a} is the person running the command, {t} is the target.
export const line = (...lines) => ({
  level: 'staff', about: 'Fun command.', usage: '<user>', cooldown: 30,
  async run(c) {
    const target = c.done ? c.msg.author : await c.user();
    await send(c.msg, pick(lines).replaceAll('{a}', `<@${c.msg.author.id}>`).replaceAll('{t}', `<@${target.id}>`));
  }
});
export const stamp = (past) => ({
  level: 'staff', about: `Gets a member ${past}.`, usage: '[user]', cooldown: 900,
  async run(c) {
    const by = await executor(c.msg), member = await c.member();
    if (member.id === by.id) fail(`You cannot ${c.name} yourself.`);
    if (member.roles.highest.position > by.roles.highest.position) fail(`You cannot ${c.name} the superior overlords.`);
    await c.say(`**${member.user.username}** has been **${past}** | ${code(newId())}`);
  }
});
export const animal = (url, read) => ({
  level: 'staff', about: 'Sends a random animal picture.', cooldown: 10,
  async run(c) {
    const image = await fetch(url, { signal: AbortSignal.timeout(4000) }).then((r) => r.json()).then(read).catch(noop);
    await reply(c.msg, image ?? fail(`No ${c.name}s available right now.`));
  }
});

/* ---------- lockdowns ---------- */

const lockable = (c) => c?.type === ChannelType.GuildText || c?.type === ChannelType.GuildAnnouncement;
// Returns 'done', 'skipped' or 'failed'. With dry set, only reports what would happen.
async function setLock(channel, unlocking, by, audit, dry) {
  const everyone = channel.guild.roles.everyone, record = await Locks.findOne({ _id: channel.id });
  if (unlocking) {
    if (!record) return 'skipped';
    if (dry) return 'done';
    try {
      await channel.permissionOverwrites.edit(everyone, { SendMessages: record.previous === 'allow' ? true : null }, { reason: audit });
    } catch { return 'failed'; }
    await Locks.deleteOne({ _id: channel.id });
    return 'done';
  }
  if (record || !channel.permissionsFor(everyone).has(PermissionFlagsBits.SendMessages)) return 'skipped';
  if (!channel.manageable) return 'failed';
  if (dry) return 'done';
  const previous = channel.permissionOverwrites.cache.get(everyone.id)?.allow.has(PermissionFlagsBits.SendMessages) ? 'allow' : 'neutral';
  // Saved before the edit, so an interrupted lockdown can still be undone.
  await Locks.insertOne({ _id: channel.id, guildId: channel.guildId, previous, lockedBy: by });
  try {
    await channel.permissionOverwrites.edit(everyone, { SendMessages: false }, { reason: audit });
    return 'done';
  } catch {
    await Locks.deleteOne({ _id: channel.id });
    return 'failed';
  }
}

export function lockdown(unlocking) {
  const name = unlocking ? 'unlock' : 'lock', Verb = unlocking ? 'Unlocked' : 'Locked';
  return {
    level: 'staff', dry: true, about: `${unlocking ? 'Unlocks' : 'Locks'} a channel or the server.`,
    flags: { server: 'Every text channel', nonotice: 'Post no notice in the channels', 'reason=': 'Set the reason' },
    usage: '<channel> <reason>', examples: ['', '#general raid', '--server raid'],
    async run(c) {
      const { msg, guild } = c, server = !!c.f.server;
      const picked = server ? undefined : c.id(/^(?:<#)?(\d{17,20})>?$/);
      if (picked) c.next();
      const reason = c.f.reason ?? c.rest();
      const audit = `${Verb} by ${msg.author.username}${reason && `: ${reason}`}`.slice(0, 500);
      const notice = embed({
        author: msg.client, title: `${server ? 'Server' : 'Channel'} ${Verb}`,
        description: unlocking ? `${server ? 'The server' : 'This channel'} was unlocked by a staff member.`
          : `${server ? 'The server' : 'This channel'} was locked by a staff member, **you are not muted!** More information will be sent shortly.`,
        rows: [['Reason', reason || 'No reason']]
      });
      const tell = (channel) => !c.f.nonotice && channel.send({ embeds: [notice] }).catch(noop);
      const log = (action, extra) => logAction(guild, action, [['Moderator', who(msg.author.id), true], extra, ['Reason', reason || 'No reason']]);

      if (!server) {
        const channel = picked ? guild.channels.cache.get(picked) : msg.channel;
        if (!lockable(channel)) fail(`That channel cannot be ${name}ed.`);
        let result;
        if (!(await locked(`lock:${channel.id}`, async () => (result = await setLock(channel, unlocking, msg.author.id, audit, c.dry))))) fail('Already working on that channel.');
        if (result === 'skipped') fail(unlocking ? 'That channel is not locked.' : 'That channel is already locked.');
        if (result === 'failed') fail(`Failed to ${name} this channel.`);
        c.results.push({ channel: channel.id });
        if (c.dry) return send(msg, `Would ${name} <#${channel.id}>.`);
        await tell(channel);
        await c.say(`${Verb} <#${channel.id}>.`);
        return log(`Channel ${Verb}`, ['Channel', `<#${channel.id}> (${channel.id})`, true]);
      }

      if (unlocking && !(await Locks.findOne({ guildId: guild.id }))) fail('No channels are locked.');
      if (!c.dry && !(await confirm(msg, `${unlocking ? 'This will unlock EVERY channel locked by this bot.' : 'The ENTIRE server will go on lockdown.'} Are you sure?`))) fail('Cancelled.');
      const counts = { done: 0, skipped: 0, failed: 0 };
      const ran = await locked(`lockdown:${guild.id}`, async () => {
        const channels = [...(await guild.channels.fetch()).values()].filter(lockable);
        // Five at a time: far faster than one by one without piling into rate limits.
        for (const group of chunk(channels, 5)) {
          await Promise.all(group.map(async (channel) => {
            const result = await setLock(channel, unlocking, msg.author.id, audit, c.dry);
            counts[result]++;
            if (result === 'done' && !c.dry) await tell(channel);
          }));
        }
        if (unlocking && !c.dry) await Locks.deleteMany({ guildId: guild.id, _id: { $nin: channels.map((x) => x.id) } });
      });
      if (!ran) fail('Whoops! Double lockdown prevented.');
      c.results.push(counts);
      if (c.dry) return send(msg, `Would ${name} ${plural(counts.done, 'channel')}.`);
      await reply(msg, counts.failed ? `${Verb} all channels except ${code(counts.failed)}. (Missing Permissions)` : `${Verb} all channels!`);
      await log(`Server ${Verb}`, ['Channels', code(counts.done), true]);
    }
  };
}
