const pool = require("../config/db");

const getDatabaseStatus = async (req, res) => {
  try {
    const result = await pool.query(
      "SELECT current_database() AS database_name"
    );

    res.status(200).json({
      success: true,
      message: "CloudVault database is connected!",
      database: result.rows[0].database_name,
    });
  } catch (error) {
    console.error("Database status check failed:", error.message);

    res.status(500).json({
      success: false,
      message: "Database connection failed.",
    });
  }
};

module.exports = { getDatabaseStatus };