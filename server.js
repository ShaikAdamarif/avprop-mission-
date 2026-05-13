const express = require('express');
const path = require('path');
const { Pool } = require('pg');

const app = express();
const PORT = process.env.PORT || 3000;

// PostgreSQL connection (Neon)
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_URL
    ? { rejectUnauthorized: false }
    : false
});

async function initDatabase() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS app_data (
      id INTEGER PRIMARY KEY,
      json JSONB NOT NULL DEFAULT '{}'::jsonb
    );
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS audit_log (
      id SERIAL PRIMARY KEY,
      event_type TEXT NOT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      payload JSONB
    );
  `);

  await pool.query(`
    INSERT INTO app_data (id, json)
    VALUES (1, '{}'::jsonb)
    ON CONFLICT (id) DO NOTHING;
  `);
}

app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));
app.use(express.static(__dirname));

app.get('/api/data', async (req, res) => {
  try {
    const result = await pool.query(
      'SELECT json FROM app_data WHERE id = 1'
    );
    res.json(result.rows[0]?.json || {});
  } catch (error) {
    console.error('GET /api/data error:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

app.post('/api/data', async (req, res) => {
  try {
    const data = req.body || {};

    await pool.query(
      'UPDATE app_data SET json = $1 WHERE id = 1',
      [JSON.stringify(data)]
    );

    await pool.query(
      'INSERT INTO audit_log (event_type, payload) VALUES ($1, $2::jsonb)',
      [
        'save',
        JSON.stringify({
          keys: Object.keys(data),
          timestamp: new Date().toISOString()
        })
      ]
    );

    res.json({ success: true });
  } catch (error) {
    console.error('POST /api/data error:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

app.get('/api/audit-log', async (req, res) => {
  try {
    const result = await pool.query(
      'SELECT * FROM audit_log ORDER BY id DESC LIMIT 500'
    );
    res.json(result.rows);
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.get('/api/health', async (req, res) => {
  try {
    await pool.query('SELECT 1');
    res.json({
      success: true,
      database: 'Neon PostgreSQL',
      status: 'Connected'
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// SPA fallback
app.use((req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});

initDatabase()
  .then(() => {
    app.listen(PORT, () => {
      console.log(`AV PROP MISSION running on port ${PORT}`);
    });
  })
  .catch((err) => {
    console.error('Database initialization failed:', err);
    process.exit(1);
  });
