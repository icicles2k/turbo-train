import { readdirSync } from 'node:fs';
import { REST, Routes, SlashCommandBuilder } from 'discord.js';
import { env } from './config.js';
import * as db from './db.js';
import * as mod from './mod.js';
import * as net from './net.js';
import * as templates from './templates.js';
import * as ui from './ui.js';
import * as util from './util.js';

const { duration, fail, Fail, noop, truncate } = util;
export const commands = [];
const lookup = new Map();
export const find = (name) => lookup.get(name.toLowerCase());
const kit = { env, ...util, ...db, ...ui, ...mod, ...net, ...templates, commands, find };

// Each file in commands/<group>/<name>.js exports (kit) => spec. The path is the registration.
export async function loadCommands() {
  const root = new URL('./commands/', import.meta.url);
  const paths = readdirSync(root).flatMap((dir) => readdirSync(new URL(`${dir}/`, root)).map((file) => [dir, file]));
  const loaded = await Promise.all(paths.map(async ([dir, file]) => ({
    ...(await import(new URL(`${dir}/${file}`, root))).default(kit), name: file.slice(0, -3), group: dir[0].toUpperCase() + dir.slice(1)
  })));
  for (const command of loaded) {
    for (const key of [command.name, ...(command.aliases ?? [])]) {
      if (lookup.has(key)) throw new Error(`Duplicate command or alias: ${key}`);
      lookup.set(key, command);
    }
    commands.push(command);
  }
}

// Slash-command registration. Existing command handlers are retained behind a single
// optional `arguments` field so their established parsing and validation stay intact.
export async function registerSlashCommands(client) {
  const grouped = new Map();
  for (const command of commands) {
    if (command.name === 'automods' && command.group === 'Manager') continue;
    const group = command.group.toLowerCase();
    if (!grouped.has(group)) grouped.set(group, []);
    grouped.get(group).push(command);
  }
  const definitions = [];
  for (const [group, entries] of grouped) {
    // Discord permits up to 25 subcommands per group. Split large categories cleanly.
    const chunks = Array.from({ length: Math.ceil(entries.length / 25) }, (_, i) => entries.slice(i * 25, (i + 1) * 25));
    chunks.forEach((chunk, index) => {
      const rootName = index ? `${group}-${index + 1}` : group;
      const builder = new SlashCommandBuilder().setName(rootName).setDescription(`${group[0].toUpperCase()}${group.slice(1)} commands`.slice(0, 100));
      for (const command of chunk) {
          builder.addSubcommand((sub) => sub.setName(command.name).setDescription((command.about || `${command.name} command`).slice(0, 100)).addStringOption((option) => option.setName('arguments').setDescription('Command arguments (use command help for syntax)').setRequired(false).setMaxLength(4000)));
      }
      definitions.push(builder);
    });
  }
  const automods = new SlashCommandBuilder().setName('automods').setDescription('Manage individual automoderation rules');
  automods.addSubcommand((sub) => sub.setName('list').setDescription('List all automod rules'));
  automods.addSubcommand((sub) => sub.setName('create').setDescription('Create a detection rule').addStringOption((o) => o.setName('type').setDescription('Detection type').setRequired(true).addChoices(...['duplicate','emoji','walltext','spam','mentions','caps','invisible','scam','links','severe','filtered'].map((v) => ({ name: v, value: v })))).addStringOption((o) => o.setName('action').setDescription('Punishment').setRequired(true).addChoices(...['WARN','MUTE','KICK','BAN'].map((v) => ({ name: v, value: v })))).addStringOption((o) => o.setName('duration').setDescription('e.g. 1d, 2h, or permanent').setRequired(true)).addStringOption((o) => o.setName('reason').setDescription('Punishment reason').setRequired(true).setMaxLength(500)));
  automods.addSubcommand((sub) => sub.setName('set_action').setDescription('Change a rule punishment').addStringOption((o) => o.setName('rule_id').setDescription('19-digit rule ID').setRequired(true)).addStringOption((o) => o.setName('action').setDescription('Punishment').setRequired(true).addChoices(...['WARN','MUTE','KICK','BAN'].map((v) => ({ name: v, value: v })))));
  automods.addSubcommand((sub) => sub.setName('set_duration').setDescription('Change a rule duration').addStringOption((o) => o.setName('rule_id').setDescription('19-digit rule ID').setRequired(true)).addStringOption((o) => o.setName('duration').setDescription('e.g. 1d, 2h, or permanent').setRequired(true)));
  automods.addSubcommand((sub) => sub.setName('set_reason').setDescription('Change a rule reason').addStringOption((o) => o.setName('rule_id').setDescription('19-digit rule ID').setRequired(true)).addStringOption((o) => o.setName('reason').setDescription('New reason').setRequired(true).setMaxLength(500)));
  automods.addSubcommand((sub) => sub.setName('set_additional_info').setDescription('Change the extra information sent to the user').addStringOption((o) => o.setName('rule_id').setDescription('19-digit rule ID').setRequired(true)).addStringOption((o) => o.setName('additional_info').setDescription('Additional information').setRequired(true).setMaxLength(1000)));
  automods.addSubcommand((sub) => sub.setName('delete').setDescription('Delete a detection rule').addStringOption((o) => o.setName('rule_id').setDescription('19-digit rule ID').setRequired(true)));
  definitions.push(automods);
  const rest = new REST({ version: '10' }).setToken(env.token);
  await rest.put(Routes.applicationCommands(client.application.id), { body: definitions.map((entry) => entry.toJSON()) });
  console.log(`Registered ${commands.length} slash commands in ${definitions.length} command groups.`);
}

export async function dispatchInteraction(interaction) {
  if (!interaction.isChatInputCommand() || !interaction.inGuild()) return;
  const commandName = interaction.options.getSubcommand();
  const root = interaction.commandName;
  const group = root.replace(/-\d+$/, '');
  const command = root === 'automods' ? commands.find((entry) => entry.group === 'Manager' && entry.name === 'automods') : commands.find((entry) => entry.group.toLowerCase() === group && entry.name === commandName);
  if (!command) return interaction.reply({ content: 'That command is no longer registered. Please wait for the command list to refresh.', ephemeral: true });

  const author = interaction.user;
  const channel = {
    id: interaction.channelId,
    send: async (payload) => {
      if (!interaction.replied && !interaction.deferred) return interaction.reply(payload).then(() => interaction.fetchReply());
      if (interaction.deferred && !interaction.replied) return interaction.editReply(payload);
      return interaction.followUp(payload);
    }
  };
  const msg = {
    id: interaction.id, author, member: interaction.member, guild: interaction.guild,
    guildId: interaction.guildId, channel, channelId: interaction.channelId,
    client: interaction.client, content: '',
    delete: async () => null,
    reply: (payload) => channel.send(payload)
  };
  let args = interaction.options.getString('arguments') ?? '';
  if (root === 'automods') {
    const get = (name) => interaction.options.getString(name);
    args = commandName === 'list' ? 'list' : commandName === 'create' ? `create ${get('type')} ${get('action')} ${get('duration')} ${get('reason')}` : commandName === 'set_action' ? `set_action ${get('rule_id')} ${get('action')}` : commandName === 'set_duration' ? `set_duration ${get('rule_id')} ${get('duration')}` : commandName === 'set_reason' ? `set_reason ${get('rule_id')} ${get('reason')}` : commandName === 'set_additional_info' ? `set_additional_info ${get('rule_id')} ${get('additional_info')}` : `delete ${get('rule_id')}`;
  }
  try {
    await interaction.deferReply();
    const left = command.cooldown ? await cooldown(`cd:${command.name}:${author.id}`, command.cooldown) : 0;
    if (left) fail(`Command on cooldown. Try again in **${duration(left)}**.`);
    if (command.level !== 'all' && !ALLOWED[command.level](await ui.executor(msg))) return void interaction.editReply({ content: 'You are not authorized to use this command.' });
    const context = new Context(msg, command, args, { last: undefined });
    await command.run(context);
    if (!interaction.replied && !interaction.deferred) await interaction.reply({ content: 'Done.' });
    else if (interaction.deferred && !interaction.replied) await interaction.editReply({ content: 'Done.' });
  } catch (error) {
    if (!(error instanceof Fail)) console.error(`Slash command ${command.name} failed:`, error);
    const message = error instanceof Fail ? error.message : 'Something went wrong while running this command.';
    if (interaction.deferred || interaction.replied) await interaction.editReply({ content: message, embeds: [], components: [] }).catch(noop);
    else await interaction.reply({ content: message, ephemeral: true }).catch(noop);
  }
}

export const GLOBAL_FLAGS = { out: 'Show the result like eval', keep: 'Keep your message', quiet: 'No confirmation message' };
const ID = /^(?:<@!?)?(\d{17,20})>?$/;

class Context {
  results = [];
  clear = false;
  constructor(msg, command, text, chain) {
    Object.assign(this, { msg, guild: msg.guild, command, name: command.name, chain, f: {} });
    this.text = (command.raw ? text : this.parseFlags(text)).trim();
  }
  parseFlags(text) {
    const declared = new Map(Object.keys({ ...GLOBAL_FLAGS, ...(this.command.dry && { dry: 1 }), ...this.command.flags }).map((k) => [k.replace('=', ''), k.endsWith('=')]));
    return text.replace(/(?<=^|\s)(--|—|-)([a-z]+)(?:=("[^"]*"|“[^”]*”|\S+))?(?=\s|$)/gi, (match, dash, raw, value) => {
      const flag = raw.toLowerCase();
      if (!declared.has(flag)) return dash === '-' ? match : fail(`\`${this.name}\` has no flag \`--${flag}\`. See \`help ${this.name}\`.`);
      value = value?.replace(/^["“]|["”]$/g, '');
      if (declared.get(flag) && !value) fail(`\`--${flag}\` needs a value: \`--${flag}=...\``);
      if (!declared.get(flag) && value) fail(`\`--${flag}\` does not take a value.`);
      this.f[flag] = value ?? true;
      return '';
    });
  }
  get dry() { return !!this.f.dry; }
  get done() { return !this.text; }
  peek() { return this.text.match(/^\S+/)?.[0]; }
  next() {
    const token = this.peek();
    if (token) this.text = this.text.slice(token.length).trim();
    return token;
  }
  rest(max = 500) {
    const text = this.text;
    this.text = '';
    if (text.length > max) fail('That text is too long.');
    return text;
  }
  reason() { return this.rest() || fail('You must provide a reason.'); }
  id(pattern = /^(?:<(?:@[!&]?|#))?(\d{17,20})>?$/) { return this.peek()?.match(pattern)?.[1]; }
  // "^" means the target of the previous command in the same chain.
  userId() { return this.peek() === '^' ? this.chain.last : this.id(ID); }
  async user(verb = this.name) {
    if (this.done) fail(`You must provide a target to ${verb}.`);
    const id = this.userId();
    this.next();
    const user = id ? await this.msg.client.users.fetch(id).catch(noop) : null;
    if (!user) fail('You must provide a valid target.');
    this.chain.last = id;
    return user;
  }
  async member(verb = this.name) {
    const user = await this.user(verb);
    return (await ui.fetchMember(this.guild, user.id)) ?? fail('You must provide a valid ID as the member may not be in the server.');
  }
  // One or more leading mentions/IDs.
  async targets(verb = this.name) {
    const users = [await this.user(verb)];
    while (this.userId()) users.push(await this.user(verb));
    if (users.length > 10) fail('At most 10 targets at a time.');
    return [...new Map(users.map((u) => [u.id, u])).values()];
  }
  // Confirmation of a finished action.
  async say(content) {
    this.clear = true;
    if (!this.f.quiet) await ui.send(this.msg, truncate(content, 2000));
  }
}

const cooling = new Map();
// Returns milliseconds left, or 0 and starts the cooldown. Only long cooldowns need to survive a restart (Redis).
async function cooldown(key, seconds) {
  if (seconds >= 60) {
    const free = await db.redis.set(key, 1, 'EX', seconds, 'NX').catch(() => 'OK');
    return free ? 0 : Math.max(await db.redis.pttl(key), 0);
  }
  const left = (cooling.get(key) ?? 0) - Date.now();
  if (left > 0) return left;
  cooling.set(key, Date.now() + seconds * 1000);
  setTimeout(() => cooling.delete(key), seconds * 1000).unref();
  return 0;
}

const ALLOWED = { all: () => true, staff: ui.isStaff, admin: ui.isAdmin, manager: (m) => ui.isManager(m.id) };
