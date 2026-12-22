
const {
  getFileReplicaHealth,
} = require("../services/replicaHealthService");

const getReplicaHealth = async (req, res) => {
  try {
    const ownerId = req.user.userId;

    const files = await getFileReplicaHealth(ownerId);

    const summary = {
      total_files: files.length,
      healthy_files: files.filter(
        (file) => file.health_status === "healthy"
      ).length,
      degraded_files: files.filter(
        (file) => file.health_status === "degraded"
      ).length,
      unavailable_files: files.filter(
        (file) => file.health_status === "unavailable"
      ).length,
    };

    return res.status(200).json({
      success: true,
      summary,
      files,
    });

  } catch (error) {
    console.error("Replica health error:", error.message);

    return res.status(500).json({
      success: false,
      message: "Unable to retrieve replica health.",
    });
  }
};

module.exports = {
  getReplicaHealth,
};
