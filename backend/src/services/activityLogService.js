
const pool = require("../config/db");

/**
 * Record an activity in CloudVault.
 *
 * @param {Object} activity
 * @param {string|null} activity.userId
 * @param {string} activity.type
 * @param {string} activity.description
 * @param {Object} activity.metadata
 */
const logActivity = async ({
    userId = null,
    type,
    description,
    metadata = {},
}) => {
    try {
        if (!type || !description) {
            throw new Error(
                "Activity type and description are required."
            );
        }

        await pool.query(
            `INSERT INTO activity_logs
                (user_id, activity_type, description, metadata)
             VALUES ($1, $2, $3, $4)`,
            [
                userId,
                type,
                description,
                JSON.stringify(metadata),
            ]
        );

        return true;

    } catch (error) {
        // Activity logging must not interrupt the main operation.
        console.error(
            "Activity logging error:",
            error.message
        );

        return false;
    }
};

module.exports = {
    logActivity,
};
