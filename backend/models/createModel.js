import mongoose from 'mongoose';
import { isMongoConnected } from '../config/db.js';
import { createLocalCollection } from '../utils/localStore.js';

export function createModel(modelName, collectionKey, schemaDefinition, schemaOptions = {}) {
  const schema = new mongoose.Schema(schemaDefinition, {
    timestamps: true,
    ...schemaOptions,
  });

  const MongooseModel =
    mongoose.models[modelName] || mongoose.model(modelName, schema);
  const localCol = createLocalCollection(collectionKey);

  const serializeDoc = (doc) => {
    if (!doc) return null;
    if (typeof doc.toObject === 'function') {
      const obj = doc.toObject();
      obj._id = String(obj._id);
      return obj;
    }
    return { ...doc, _id: String(doc._id) };
  };

  return {
    schema,
    MongooseModel,

    async create(data) {
      if (isMongoConnected()) {
        const created = await MongooseModel.create(data);
        return serializeDoc(created);
      }
      return localCol.create(data);
    },

    async findOne(filter = {}) {
      if (isMongoConnected()) {
        const doc = await MongooseModel.findOne(filter).lean();
        return doc ? { ...doc, _id: String(doc._id) } : null;
      }
      return localCol.findOne(filter);
    },

    async findById(id) {
      if (isMongoConnected()) {
        if (!mongoose.Types.ObjectId.isValid(id)) return null;
        const doc = await MongooseModel.findById(id).lean();
        return doc ? { ...doc, _id: String(doc._id) } : null;
      }
      return localCol.findById(id);
    },

    async find(filter = {}, options = {}) {
      if (isMongoConnected()) {
        let query = MongooseModel.find(filter);
        if (options.sort) query = query.sort(options.sort);
        if (options.skip) query = query.skip(options.skip);
        if (options.limit) query = query.limit(options.limit);
        const docs = await query.lean();
        return docs.map((d) => ({ ...d, _id: String(d._id) }));
      }
      return localCol.find(filter, options);
    },

    async findByIdAndUpdate(id, update = {}, options = { new: true }) {
      if (isMongoConnected()) {
        if (!mongoose.Types.ObjectId.isValid(id)) return null;
        const doc = await MongooseModel.findByIdAndUpdate(id, update, options).lean();
        return doc ? { ...doc, _id: String(doc._id) } : null;
      }
      return localCol.findByIdAndUpdate(id, update, options);
    },

    async findOneAndUpdate(filter, update = {}, options = { new: true }) {
      if (isMongoConnected()) {
        const doc = await MongooseModel.findOneAndUpdate(filter, update, options).lean();
        return doc ? { ...doc, _id: String(doc._id) } : null;
      }
      return localCol.findOneAndUpdate(filter, update, options);
    },

    async deleteOne(filter) {
      if (isMongoConnected()) {
        return MongooseModel.deleteOne(filter);
      }
      return localCol.deleteOne(filter);
    },

    async countDocuments(filter = {}) {
      if (isMongoConnected()) {
        return MongooseModel.countDocuments(filter);
      }
      return localCol.countDocuments(filter);
    },
  };
}
