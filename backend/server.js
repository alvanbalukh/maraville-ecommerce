require('dotenv').config();
const express = require('express');
const cors = require('cors');
const { optionalAuth } = require('./middleware/auth');

const publicRoutes = require('./routes/public');
const authRoutes = require('./routes/auth');
const orderRoutes = require('./routes/orders');
const adminRoutes = require('./routes/admin');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json({ limit: '5mb' }));
app.use(optionalAuth);

app.get('/', (_req, res) => {
  res.json({
    service: 'Maravel Modis API',
    status: 'running',
    docs: 'Gunakan folder frontend/ untuk membuka antarmuka web.'
  });
});

app.get('/api/health', async (_req, res) => {
  try {
    await require('./config/db').query('SELECT 1');
    res.json({ ok: true, database: 'connected' });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

app.use('/api', publicRoutes);
app.use('/api', authRoutes);
app.use('/api/orders', orderRoutes);
app.use('/api/admin', adminRoutes);

app.use((err, _req, res, _next) => {
  console.error(err);
  res.status(500).json({ error: err.message || 'Terjadi kesalahan pada server.' });
});

if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`Backend API Maraville Modiest berjalan di http://localhost:${PORT}`);
  });
}

module.exports = app;
