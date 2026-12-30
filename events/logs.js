import { env } from '../config.js';
import { Colors, embed, logTo } from '../ui.js';
import { truncate, who } from '../util.js';


const loggable = (m) =>
  !!env.messageLogChannel && m.inGuild() && !m.author?.bot && !m.webhookId && !m.system;

const log = (message, color, rows) => logTo(message.client, env.messageLogChannel, embed({ color, rows }));

const origin = (m) => [
  ['Author', m.author ? who(m.author.id) : 'Unknown (message was not cached)', true],
  ['Channel', `<#${m.channelId}> (${m.channelId})`, true]
];

export default (client) => {
  client.on('messageUpdate', (before, after) => {
    if (!loggable(after) || before.content === after.content || after.content === null) return;
    void log(after, Colors.main, [
      ['Action', 'Message Updated'], ...origin(after),
      ['Old Message', truncate(before.content || 'N/A', 1000)], ['New Message', truncate(after.content || 'N/A', 1000)],
      ['Jump', `[Jump to message](${after.url})`]
    ]);
  });

  client.on('messageDelete', (message) => {
    if (!loggable(message)) return;
    void log(message, Colors.danger, [
      ['Action', 'Message Deleted'], ...origin(message),
      ['Message', truncate(message.content || 'N/A', 1000)],
      ['Attachments', [...message.attachments.values()].map((file) => file.name).join(', ')]
    ]);
  });
};
