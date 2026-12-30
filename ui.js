import { ActionRowBuilder, ButtonBuilder, ButtonStyle, ComponentType, EmbedBuilder } from 'discord.js';
import { env } from './config.js';
import { fail, noop, truncate } from './util.js';

export const Colors = { orange: 0xc58954, black: 0x3b3b41, info: 0xa4bf8d, success: 0x10b77f, main: 0x5393c8, warning: 0xfcd44f, danger: 0xeb4034 };

export function embed({ color = Colors.main, title, description, rows = [], author, image, thumbnail, footer }) {
  const e = new EmbedBuilder().setColor(color);
  if (title) e.setTitle(title);
  if (description) e.setDescription(description);
  if (image) e.setImage(image);
  if (thumbnail) e.setThumbnail(thumbnail);
  if (footer) e.setFooter({ text: footer });
  if (author) e.setAuthor(author.user ? { name: author.user.username, iconURL: author.user.displayAvatarURL() } : author);
  for (const [name, value, inline = false] of rows) if (value) e.addFields({ name, value: truncate(value, 1024), inline });
  return e;
}

export async function logTo(client, channelId, message) {
  try {
    const channel = client.channels.cache.get(channelId) ?? (await client.channels.fetch(channelId));
    if (channel?.isSendable()) await channel.send({ embeds: [message], allowedMentions: { parse: [] } });
  } catch (error) {
    console.warn(`Could not post to log channel ${channelId}:`, error.message);
  }
}
export const modLog = (guild, message) => logTo(guild.client, env.modLogChannel, message);
export const logAction = (guild, action, rows) => modLog(guild, embed({ rows: [['Action', action], ...rows] }));

const has = (m, roles) => roles.some((id) => m.roles.cache.has(id));
export const isManager = (id) => env.owners.includes(id);
export const isAdmin = (m) => isManager(m.id) || has(m, env.adminRoles);
export const isStaff = (m) => isAdmin(m) || has(m, env.staffRoles) || has(m, env.trialModRoles);
export const isTrialMod = (m) => !isAdmin(m) && has(m, env.trialModRoles);
export const fetchMember = (guild, id) => guild.members.fetch(id).catch(noop);
export const executor = async (msg) => msg.member ?? (await msg.guild.members.fetch(msg.author.id));
export const isBanned = (guild, id) => guild.bans.fetch({ user: id, force: true }).catch(noop);

export function assertCanModerate(by, target, verb, capability, allowBots = false) {
  if (target.user.bot && !allowBots) fail(`You cannot ${verb} a bot.`);
  if (target.id === by.id) fail(`You cannot ${verb} yourself.`);
  if (target.id === target.guild.ownerId) fail(`You cannot ${verb} the owner of this server.`);
  if (by.id !== by.guild.ownerId && target.roles.highest.position >= by.roles.highest.position) fail(`You cannot ${verb} this target because they're a staff member.`);
  if (capability && !target[capability]) fail(`I cannot ${verb} this target.`);
}

const silent = { parse: [] };
export const remove = (msg) => msg.delete().catch(noop);
export const send = (msg, content) => msg.channel.send({ content, allowedMentions: silent });
export const reply = (msg, content) => msg.reply({ content, allowedMentions: { parse: [], repliedUser: false } });
export const sendDm = (user, message) => user.send({ embeds: [message] }).then(() => true, () => false);
export async function sendTemp(msg, content, ms = 3000) {
  const sent = await send(msg, content).catch(noop);
  setTimeout(() => { void remove(msg); if (sent) void remove(sent); }, ms);
}

export const button = (id, label, style = ButtonStyle.Primary, disabled = false) => new ButtonBuilder().setCustomId(id).setLabel(label).setStyle(style).setDisabled(disabled);
export const row = (...buttons) => new ActionRowBuilder().addComponents(...buttons);
export const notYours = (i) => void i.reply({ content: 'This is not yours.', flags: 'Ephemeral' }).catch(noop);

export async function confirm(msg, question) {
  const prompt = await msg.channel.send({ content: question, components: [row(button('yes', 'Confirm', ButtonStyle.Danger), button('no', 'Cancel', ButtonStyle.Secondary))], allowedMentions: silent });
  try {
    const click = await prompt.awaitMessageComponent({ componentType: ComponentType.Button, time: 30_000, filter: (i) => i.user.id === msg.author.id || !!notYours(i) });
    await click.deferUpdate();
    return click.customId === 'yes';
  } catch {
    return false;
  } finally {
    void remove(prompt);
  }
}

export async function paginate(msg, pages) {
  let page = 0;
  const many = pages.length > 1;
  const view = () => ({
    embeds: [many ? pages[page].setFooter({ text: `Page ${page + 1} of ${pages.length}` }) : pages[page]],
    components: many ? [row(button('prev', '<', ButtonStyle.Primary, !page), button('next', '>', ButtonStyle.Primary, page === pages.length - 1))] : [],
    allowedMentions: silent
  });
  const sent = await msg.channel.send(view());
  if (!many) return;
  const collector = sent.createMessageComponentCollector({ componentType: ComponentType.Button, time: 60_000 });
  collector.on('collect', async (i) => {
    if (i.user.id !== msg.author.id) return notYours(i);
    page = Math.min(Math.max(page + (i.customId === 'next' ? 1 : -1), 0), pages.length - 1);
    await i.update(view()).catch(noop);
  });
  collector.on('end', () => void sent.edit({ components: [] }).catch(noop));
}

export async function opponent(c) {
  const id = c.id(/^(?:<@!?)?(\d{17,20})>?$/);
  if (!id) return c.msg.client.user;
  const member = (await fetchMember(c.guild, id)) ?? fail('That member is not in the server.');
  if (member.id === c.msg.author.id) fail('You cannot play against yourself.');
  if (member.user.bot && member.id !== c.msg.client.user.id) fail('You cannot play against another bot.');
  return member.user;
}
