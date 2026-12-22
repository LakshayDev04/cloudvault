
const pool = require("../config/db");
const {
  getStorageNodes,
  checkNodeHealth,
} = require("./storageNodeService");

const CHECK_INTERVAL = 15000; // 15 seconds

let monitoringStarted = false;
let monitoringTimer = null;

// Check every registered storage node
const monitorStorageNodes = async () => {
  try {
    const nodes = await getStorageNodes();

    for (const node of nodes) {
      const isHealthy = await checkNodeHealth(node);

      const newStatus = isHealthy ? "online" : "offline";

      if (node.status !== newStatus) {
        await pool.query(
          `UPDATE storage_nodes
           SET status = $1
           WHERE node_id = $2`,
          [newStatus, node.node_id]
        );

        console.log(
          `Storage node ${node.node_name}: ${node.status} -> ${newStatus}`
        );
      }
    }
  } catch (error) {
    console.error(
      "Storage node monitoring error:",
      error.message
    );
  }
};

// Start periodic monitoring
const startNodeMonitoring = () => {
  if (monitoringStarted) {
    console.log("Node monitoring is already running.");
    return;
  }

  monitoringStarted = true;

  console.log("Storage node monitoring started.");

  // Run immediately
  monitorStorageNodes();

  // Repeat every 15 seconds
  monitoringTimer = setInterval(
    monitorStorageNodes,
    CHECK_INTERVAL
  );
};

// Stop monitoring when needed
const stopNodeMonitoring = () => {
  if (monitoringTimer) {
    clearInterval(monitoringTimer);
    monitoringTimer = null;
  }

  monitoringStarted = false;

  console.log("Storage node monitoring stopped.");
};

module.exports = {
  monitorStorageNodes,
  startNodeMonitoring,
  stopNodeMonitoring,
};
