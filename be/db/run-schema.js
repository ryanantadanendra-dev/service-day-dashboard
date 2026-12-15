const fs = require('fs');
const path = require('path');
const { pool } = require('../src/db');

(async () => {
  await pool.query(fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8'));
  console.log('Schema applied.');
  await pool.end();
})().catch(error => { console.error('Schema failed:', error.message); process.exit(1); });
