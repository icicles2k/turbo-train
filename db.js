import { Redis } from 'ioredis';
import { MongoClient } from 'mongodb';
import { env } from './config.js';

export const mongo = new MongoClient(env.mongoUrl, { maxPoolSize: 10, minPoolSize: 2, compressors: ['zlib'], ignoreUndefined: true });
const base = mongo.db();
const col = (name) => base.collection(name);
export const Infractions = col('infractions'), Configs = col('guildconfigs'), Locks = col('locks'), Afks = col('afks'),
  AltGroups = col('altgroups'), PendingWords = col('pendingwords'), PendingLinks = col('pendinglinks'),
  StaffStrikes = col('staffstrikes'), EventStrikes = col('eventstrikes'), Reminders = col('reminders'), CustomRoles = col('customroles');

export const redis = new Redis(env.redisUrl, { lazyConnect: true, enableAutoPipelining: true, maxRetriesPerRequest: 1, commandTimeout: 2000 });
redis.on('error', (error) => console.error('Redis:', error.message));

export async function connect() {
  await Promise.all([mongo.connect(), redis.connect()]);
  const by = { guildId: 1, userId: 1 };
  await Promise.all([
    Infractions.createIndex({ ...by, createdAt: 1 }),
    Infractions.createIndex({ type: 1, endNotified: 1, endsAt: 1 }),
    Infractions.createIndex({ purgeAt: 1 }, { expireAfterSeconds: 0 }),
    Afks.createIndex(by, { unique: true }),
    AltGroups.createIndex({ guildId: 1, ids: 1 }),
    PendingWords.createIndex({ guildId: 1, word: 1 }, { unique: true }),
    PendingLinks.createIndex({ guildId: 1, link: 1 }, { unique: true }),
    StaffStrikes.createIndex(by),
    EventStrikes.createIndex(by)
  ]);
}
export const disconnect = () => Promise.allSettled([mongo.close(), redis.quit()]);

// Config is cached in memory, then Redis, then Atlas. A stale memory copy is served while it refreshes.
const memory = new Map(), loading = new Map(), version = new Map();
const DEFAULTS = { severe: ['negro', 'sand nigger', 'chink', 'gook'], filtered: ['nigger'], escalations: [] };
const keep = (id, value) => (memory.set(id, { value, until: Date.now() + 60_000 }), value);
const toRedis = (value) => redis.set(`cfg:${value._id}`, JSON.stringify(value), 'EX', 300).catch(() => redis.del(`cfg:${value._id}`).catch(() => 0));

function load(id) {
  let job = loading.get(id);
  if (job) return job;
  const seen = version.get(id);
  job = (async () => {
    const hit = await redis.get(`cfg:${id}`).catch(() => null);
    const value = hit ? JSON.parse(hit) : await Configs.findOneAndUpdate({ _id: id }, { $setOnInsert: DEFAULTS }, { upsert: true, returnDocument: 'after' });
    if (version.get(id) !== seen) return memory.get(id).value; // a write landed while loading
    if (!hit) void toRedis(value);
    return keep(id, value);
  })().finally(() => loading.delete(id));
  loading.set(id, job);
  return job;
}

export function getConfig(id) {
  const entry = memory.get(id);
  if (!entry) return load(id);
  if (entry.until < Date.now()) void load(id).catch((e) => console.error('Config refresh:', e.message));
  return entry.value;
}

export async function updateConfig(id, update) {
  await getConfig(id);
  const value = await Configs.findOneAndUpdate({ _id: id }, update, { returnDocument: 'after' });
  version.set(id, (version.get(id) ?? 0) + 1);
  keep(id, value);
  await toRedis(value);
  return value;
}

const afk = new Map();
export function afkMap(guildId) {
  let job = afk.get(guildId);
  if (!job) {
    job = Afks.find({ guildId }).toArray().then((rows) => new Map(rows.map((r) => [r.userId, { reason: r.reason, since: +r.since }])));
    job.catch(() => afk.delete(guildId));
    afk.set(guildId, job);
  }
  return job;
}
export async function setAfk(guildId, userId, reason) {
  const map = await afkMap(guildId), since = new Date();
  await Afks.updateOne({ guildId, userId }, { $set: { reason, since } }, { upsert: true });
  map.set(userId, { reason, since: +since });
}
export async function clearAfk(guildId, userId) {
  const map = await afkMap(guildId);
  if (userId) map.delete(userId);
  else map.clear();
  return (await Afks.deleteMany(userId ? { guildId, userId } : { guildId })).deletedCount;
}
