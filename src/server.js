require('dotenv').config();
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const path = require('path');

const connectDB = require('./config/database');
const apiRoutes = require('./routes/api.routes');

const app = express();

app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
app.use(cors({ origin: '*' }));
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

if (process.env.NODE_ENV !== 'test') app.use(morgan('dev'));

app.use('/uploads', express.static(path.join(__dirname, '../public/uploads')));

app.get('/', (_req, res) => {
  res.json({
    service: 'liquidity-app-backend',
    description: 'Customer app API — mirrors the original PHP Api.php endpoints.',
    docs: '/api/health'
  });
});

// This endpoint also verifies that the production MongoDB connection works.
app.get('/api/health', async (_req, res) => {
  try {
    const connection = await connectDB();

    return res.json({
      service: 'liquidity-app-backend',
      status: 'online',
      database: connection.readyState === 1 ? 'connected' : 'disconnected',
      database_name: connection.name,
      timestamp: new Date().toISOString(),
      environment: process.env.NODE_ENV || 'development'
    });
  } catch (error) {
    console.error('[APP] Health-check database error:', error);

    return res.status(503).json({
      service: 'liquidity-app-backend',
      status: 'offline',
      database: 'connection_failed',
      message: error.message
    });
  }
});

// Connect lazily for API requests. This is safe for Vercel cold starts and
// reuses the connection on warm invocations.
app.use('/api', async (_req, res, next) => {
  try {
    await connectDB();
    next();
  } catch (error) {
    console.error('[APP] Database connection failed:', error);
    res.status(503).json({
      status: '0',
      message: 'Database connection failed',
      error: process.env.NODE_ENV === 'development' ? error.message : undefined
    });
  }
});

app.use('/api', apiRoutes);

app.use((_req, res) => {
  res.status(404).json({ status: '0', message: 'Route not found' });
});

app.use((err, _req, res, _next) => {
  console.error('Error:', err);
  res.status(err.status || 500).json({
    status: '0',
    message: err.message || 'Internal Server Error',
    ...(process.env.NODE_ENV === 'development' && { stack: err.stack })
  });
});

// Start a normal HTTP server only during local execution. Vercel imports and
// invokes the exported Express application directly.
if (require.main === module) {
  const PORT = process.env.PORT || 8003;

  connectDB()
    .then(() => {
      app.listen(PORT, '0.0.0.0', () => {
        console.log(`[APP] Server running on port ${PORT}`);
        console.log(`[APP] Environment: ${process.env.NODE_ENV || 'development'}`);
      });
    })
    .catch((error) => {
      console.error('[APP] Database connection failed:', error);
      process.exitCode = 1;
    });
}

module.exports = app;
