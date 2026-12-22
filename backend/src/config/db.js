const { Pool } = require("pg");

// Create a pool of reusable PostgreSQL connections
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
});

// Handle unexpected errors from idle connections
pool.on("error", (error) => {
  console.error("Unexpected PostgreSQL pool error:", error);
});

module.exports = pool;