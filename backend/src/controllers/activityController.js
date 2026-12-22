
const pool = require("../config/db");

const getRecentActivity = async (req, res) => {
    try {
        const userId = req.user.userId;

        const result = await pool.query(
            `SELECT
                activity_id,
                activity_type,
                description,
                metadata,
                created_at
             FROM activity_logs
             WHERE user_id = $1
                OR user_id IS NULL
             ORDER BY created_at DESC
             LIMIT 10`,
            [userId]
        );

        return res.status(200).json({
            success: true,
            count: result.rows.length,
            activities: result.rows,
        });

    } catch (error) {
        console.error(
            "Activity retrieval error:",
            error.message
        );

        return res.status(500).json({
            success: false,
            message: "Unable to retrieve activity logs.",
        });
    }
};

module.exports = {
    getRecentActivity,
};
