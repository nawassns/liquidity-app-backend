const mongoose = require('mongoose');

let connectionPromise = null;

/**
 * Reuse the MongoDB connection across warm Vercel invocations.
 * Never terminate the serverless process from this module.
 */
const connectDB = async () => {
  if (mongoose.connection.readyState === 1) {
    return mongoose.connection;
  }

  if (connectionPromise) {
    return connectionPromise;
  }

  const mongoUrl = process.env.MONGO_URL;
  if (!mongoUrl) {
    throw new Error('MONGO_URL environment variable is not defined');
  }

  connectionPromise = mongoose
    .connect(mongoUrl, {
      dbName: process.env.DB_NAME || 'liquidity_db',
      maxPoolSize: 10,
      serverSelectionTimeoutMS: 10000,
      socketTimeoutMS: 45000
    })
    .then((mongooseInstance) => {
      console.log(
        `[APP] MongoDB Connected: ${mongooseInstance.connection.host} / ${
          process.env.DB_NAME || 'liquidity_db'
        }`
      );
      return mongooseInstance.connection;
    })
    .catch((error) => {
      connectionPromise = null;
      throw error;
    });

  return connectionPromise;
};

module.exports = connectDB;
