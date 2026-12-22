require("dotenv").config();

const pool = require("./db");

const testConnection = async () => {
  try {
    const result = await pool.query(
      "SELECT NOW() AS current_time, current_database() AS database_name"
    );

    console.log("PostgreSQL connection successful!");
    console.log("Database details:", result.rows[0]);
  } catch (error) {
    console.error("PostgreSQL connection failed:", error.message);
  } finally {
    await pool.end();
  }
};

testConnection();