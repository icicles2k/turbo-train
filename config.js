try { process.loadEnvFile(); } catch {}

const problems = [];
const get = (name, fallback = '') => process.env[name]?.trim() || fallback;

function required(name) {
  if (!get(name)) problems.push(`${name} is missing`);
  return get(name);
}

function ids(name, mustExist = false) {
  const list = get(name).split(',').map((id) => id.trim()).filter(Boolean);
  if (mustExist && !list.length) problems.push(`${name} is missing`);
  for (const id of list) if (!/^\d{17,20}$/.test(id)) problems.push(`${name}: "${id}" is not a Discord ID`);
  return list;
}

// Refuses local databases so a leftover localhost URL cannot quietly replace Atlas or Redis Cloud.
function cloudUrl(name, schemes) {
  const url = required(name);
  if (url && !schemes.test(url)) problems.push(`${name} has the wrong scheme`);
  if (/(\/\/|@)(localhost|127\.0\.0\.1|mongo|redis)[:/]/.test(url) && !get('ALLOW_LOCAL_DB')) {
    problems.push(`${name} points to a local server. Use your cloud connection string (or set ALLOW_LOCAL_DB=1)`);
  }
  return url;
}

export const env = {
  token: required('TOKEN'),
  owners: ids('MANAGER_ID', true),
  staffRoles: ids('STAFF_ROLES_IDS'),
  adminRoles: ids('ADMIN_ROLES_IDS'),
  trialModRoles: ids('TRIAL_MOD_ROLE_ID'),
  eventBanRole: ids('EVENT_BAN_ROLE_ID')[0],
  modLogChannel: ids('MOD_LOG_CHANNEL_ID', true)[0],
  messageLogChannel: ids('MESSAGE_LOG_CHANNEL_ID')[0],
  mongoUrl: cloudUrl('MONGO_URL', /^mongodb(\+srv)?:\/\//),
  redisUrl: cloudUrl('REDIS_URL', /^rediss?:\/\//),
  retentionDays: Number(get('INFRACTION_RETENTION_DAYS', '90')) || 0,
  apiKey: get('API_KEY'),
  apiHost: get('API_HOST', '127.0.0.1'),
  apiPort: Number(get('API_PORT', '3000'))
};

if (problems.length) {
  console.error(`Fix these in .env:\n - ${problems.join('\n - ')}`);
  process.exit(1);
}
