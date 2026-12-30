import { newId } from './util.js';
import { getConfig, updateConfig } from './db.js';

export const RULE_DEFINITIONS = {
  duplicate: 'Sending duplicate messages.',
  emoji: 'Excessive emojis.',
  walltext: 'Sending walls of text or chaining messages.',
  spam: 'Sending messages too quickly.',
  mentions: 'Mention spam.',
  caps: 'Excessive capital letters.',
  invisible: 'Sending zalgo or invisible characters.',
  scam: 'Sending a scam message.',
  links: 'Sending unapproved links.',
  severe: 'Use of racist or homophobic terms.',
  filtered: 'Use of prohibited words.'
};

export async function ensureAutomodRules(guildId) {
  const config = await getConfig(guildId);
  if (config.automodRulesVersion === 2 && Array.isArray(config.automodRules)) return config.automodRules;

  // One-time migration from the earlier module-based rules. The old `words`
  // rule maps to filtered words; severe words receive their own generated ID.
  const existing = Array.isArray(config.automodRules) ? config.automodRules : [];
  const migrated = [];
  const seen = new Set();
  for (const old of existing) {
    const kind = old.kind ?? (old.module === 'words' ? 'filtered' : old.module);
    if (!Object.hasOwn(RULE_DEFINITIONS, kind) || seen.has(kind)) continue;
    migrated.push({ id: /^\d{19}$/.test(old.id ?? '') ? old.id : newId(), kind, action: old.action ?? 'WARN', durationMs: Number(old.durationMs ?? 86400000), reason: old.reason || RULE_DEFINITIONS[kind], additionalInfo: old.additionalInfo ?? '' });
    seen.add(kind);
  }
  for (const [kind, reason] of Object.entries(RULE_DEFINITIONS)) {
    if (seen.has(kind)) continue;
    migrated.push({ id: newId(), kind, action: 'WARN', durationMs: 86400000, reason, additionalInfo: '' });
  }
  await updateConfig(guildId, { $set: { automodRules: migrated, automodRulesVersion: 2 } });
  return migrated;
}
