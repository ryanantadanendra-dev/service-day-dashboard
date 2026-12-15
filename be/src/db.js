const { Pool, types } = require("pg");
const config = require("./config");

// Return dates and times as plain strings so nothing is shifted by the server time zone.
types.setTypeParser(1082, (value) => value); // DATE    -> 'YYYY-MM-DD'
types.setTypeParser(1083, (value) => value.slice(0, 5)); // TIME    -> 'HH:MM'
types.setTypeParser(1700, (value) => parseFloat(value)); // NUMERIC -> number
types.setTypeParser(20, (value) => parseInt(value, 10)); // BIGINT (COUNT) -> number

const pool = new Pool({
  connectionString: config.databaseUrl,
  ssl: config.databaseSsl ? { rejectUnauthorized: false } : false,
  max: 5, // the Supabase free plan allows only a small number of connections
});

const toCamelCase = (key) =>
  key.replace(/_([a-z])/g, (_, letter) => letter.toUpperCase());
const camelizeRow = (row) =>
  Object.fromEntries(
    Object.entries(row).map(([key, value]) => [toCamelCase(key), value]),
  );

/** Runs a parameterised query and returns the rows with camelCase keys. */
async function query(text, params = []) {
  return (await pool.query(text, params)).rows.map(camelizeRow);
}

/** Runs a query and returns the first row (or undefined). */
async function queryOne(text, params = []) {
  return (await query(text, params))[0];
}

/** Runs `work` inside one transaction. `work` receives `{ query }` bound to the transaction's connection. */
async function withTransaction(work) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await work({
      query: async (text, params = []) =>
        (await client.query(text, params)).rows.map(camelizeRow),
    });
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

module.exports = { pool, query, queryOne, withTransaction };
