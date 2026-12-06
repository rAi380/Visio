import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DATA_DIR = path.resolve(__dirname, '../.data');
const DB_FILE = path.join(DATA_DIR, 'visiomeet-store.json');

let storeData = {
  users: [],
  meetings: [],
  participants: [],
  transcripts: [],
  detectedTopics: [],
  visualResources: [],
  meetingSummaries: [],
};

let initialized = false;
let writeTimer = null;

function ensureLoaded() {
  if (initialized) return;
  initialized = true;
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (fs.existsSync(DB_FILE)) {
      const raw = fs.readFileSync(DB_FILE, 'utf8');
      const parsed = JSON.parse(raw);
      storeData = {
        users: Array.isArray(parsed.users) ? parsed.users : [],
        meetings: Array.isArray(parsed.meetings) ? parsed.meetings : [],
        participants: Array.isArray(parsed.participants) ? parsed.participants : [],
        transcripts: Array.isArray(parsed.transcripts) ? parsed.transcripts : [],
        detectedTopics: Array.isArray(parsed.detectedTopics) ? parsed.detectedTopics : [],
        visualResources: Array.isArray(parsed.visualResources) ? parsed.visualResources : [],
        meetingSummaries: Array.isArray(parsed.meetingSummaries) ? parsed.meetingSummaries : [],
      };
    } else {
      persistSync();
    }
  } catch (err) {
    console.error('[LocalStore] Failed to load store file:', err.message);
  }
}

function persistSync() {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const tmpFile = `${DB_FILE}.tmp`;
    fs.writeFileSync(tmpFile, JSON.stringify(storeData, null, 2), 'utf8');
    fs.renameSync(tmpFile, DB_FILE);
  } catch (err) {
    console.error('[LocalStore] Persist error:', err.message);
  }
}

function schedulePersist() {
  if (writeTimer) clearTimeout(writeTimer);
  writeTimer = setTimeout(() => {
    persistSync();
  }, 50);
}

function matchesFilter(doc, filter = {}) {
  if (!filter || Object.keys(filter).length === 0) return true;
  for (const [key, expected] of Object.entries(filter)) {
    if (key === '$or' && Array.isArray(expected)) {
      const anyMatch = expected.some((subFilter) => matchesFilter(doc, subFilter));
      if (!anyMatch) return false;
      continue;
    }
    const actual = doc[key];
    if (expected && typeof expected === 'object' && !Array.isArray(expected)) {
      if ('$in' in expected && Array.isArray(expected.$in)) {
        if (!expected.$in.map(String).includes(String(actual))) return false;
        continue;
      }
      if ('$ne' in expected) {
        if (String(actual) === String(expected.$ne)) return false;
        continue;
      }
      if ('$regex' in expected) {
        const flags = expected.$options || 'i';
        const rx = new RegExp(expected.$regex, flags);
        if (!rx.test(String(actual || ''))) return false;
        continue;
      }
    }
    if (String(actual) !== String(expected)) {
      return false;
    }
  }
  return true;
}

function sortDocs(docs, sortSpec) {
  if (!sortSpec) return docs;
  const entries = Object.entries(sortSpec);
  if (entries.length === 0) return docs;
  return [...docs].sort((a, b) => {
    for (const [field, dir] of entries) {
      const av = a[field] ?? '';
      const bv = b[field] ?? '';
      if (av < bv) return dir < 0 ? 1 : -1;
      if (av > bv) return dir < 0 ? -1 : 1;
    }
    return 0;
  });
}

export function createLocalCollection(collectionKey) {
  ensureLoaded();

  const getList = () => {
    if (!storeData[collectionKey]) storeData[collectionKey] = [];
    return storeData[collectionKey];
  };

  return {
    async create(payload) {
      const list = getList();
      const now = new Date().toISOString();
      const doc = {
        _id: payload._id || crypto.randomUUID(),
        ...structuredClone(payload),
        createdAt: payload.createdAt || now,
        updatedAt: now,
      };
      list.push(doc);
      schedulePersist();
      return structuredClone(doc);
    },

    async findOne(filter = {}) {
      const list = getList();
      const found = list.find((d) => matchesFilter(d, filter));
      return found ? structuredClone(found) : null;
    },

    async findById(id) {
      if (!id) return null;
      const list = getList();
      const found = list.find((d) => String(d._id) === String(id));
      return found ? structuredClone(found) : null;
    },

    async find(filter = {}, options = {}) {
      const list = getList();
      let results = list.filter((d) => matchesFilter(d, filter));
      if (options.sort) results = sortDocs(results, options.sort);
      if (typeof options.skip === 'number' && options.skip > 0) {
        results = results.slice(options.skip);
      }
      if (typeof options.limit === 'number' && options.limit > 0) {
        results = results.slice(0, options.limit);
      }
      return structuredClone(results);
    },

    async findByIdAndUpdate(id, update = {}, options = {}) {
      const list = getList();
      const idx = list.findIndex((d) => String(d._id) === String(id));
      if (idx === -1) return null;
      const current = list[idx];
      const setObj = update.$set ? update.$set : update;
      const updated = {
        ...current,
        ...structuredClone(setObj),
        _id: current._id,
        updatedAt: new Date().toISOString(),
      };
      list[idx] = updated;
      schedulePersist();
      return structuredClone(options.new !== false ? updated : current);
    },

    async findOneAndUpdate(filter, update = {}, options = {}) {
      const list = getList();
      let idx = list.findIndex((d) => matchesFilter(d, filter));
      const now = new Date().toISOString();
      if (idx === -1) {
        if (options.upsert) {
          const setObj = update.$set ? update.$set : update;
          const doc = {
            _id: crypto.randomUUID(),
            ...structuredClone(filter),
            ...structuredClone(setObj),
            createdAt: now,
            updatedAt: now,
          };
          list.push(doc);
          schedulePersist();
          return structuredClone(doc);
        }
        return null;
      }
      const current = list[idx];
      const setObj = update.$set ? update.$set : update;
      const updated = {
        ...current,
        ...structuredClone(setObj),
        _id: current._id,
        updatedAt: now,
      };
      list[idx] = updated;
      schedulePersist();
      return structuredClone(options.new !== false ? updated : current);
    },

    async deleteOne(filter) {
      const list = getList();
      const idx = list.findIndex((d) => matchesFilter(d, filter));
      if (idx === -1) return { deletedCount: 0 };
      list.splice(idx, 1);
      schedulePersist();
      return { deletedCount: 1 };
    },

    async countDocuments(filter = {}) {
      const list = getList();
      return list.filter((d) => matchesFilter(d, filter)).length;
    },
  };
}
