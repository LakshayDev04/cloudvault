
const {
  repairUserReplicas,
} = require("../services/replicaRepairService");

const repairReplicas = async (req, res) => {
  try {
    const ownerId = req.user.userId;

    const report = await repairUserReplicas(ownerId);

    return res.status(200).json({
      success: true,
      message: "Replica repair process completed.",
      report,
    });

  } catch (error) {
    console.error("Replica repair error:", error.message);

    return res.status(500).json({
      success: false,
      message: "Unable to repair replicas.",
    });
  }
};

module.exports = {
  repairReplicas,
};
