
const pool = require("../config/db");

const {
  repairUserReplicas,
} = require("./replicaRepairService");

const REPAIR_INTERVAL = 60 * 1000;

let schedulerStarted = false;
let repairTimer = null;
let repairCycleRunning = false;

const runReplicaRepairCycle = async () => {
  if (repairCycleRunning) {
    console.log("Replica repair cycle already running. Skipping.");
    return;
  }

  repairCycleRunning = true;

  console.log("Starting automatic replica repair cycle.");

  try {
    // Find users who own completed files.
    const result = await pool.query(
      `SELECT DISTINCT owner_id
       FROM files
       WHERE upload_status = 'completed'`
    );

    for (const row of result.rows) {
      try {
        const report = await repairUserReplicas(row.owner_id);

        console.log("Automatic replica repair report:", {
          ownerId: row.owner_id,
          ...report,
        });

      } catch (error) {
        console.error(
          `Replica repair failed for user ${row.owner_id}:`,
          error.message
        );
      }
    }

    console.log("Automatic replica repair cycle completed.");

  } catch (error) {
    console.error(
      "Replica repair scheduler error:",
      error.message
    );

  } finally {
    repairCycleRunning = false;
  }
};

const startReplicaRepairScheduler = () => {
  if (schedulerStarted) {
    console.log("Replica repair scheduler is already running.");
    return;
  }

  schedulerStarted = true;

  console.log(
    "Automatic replica repair scheduler started. Interval: 60 seconds."
  );

  // Run once when the scheduler starts.
  runReplicaRepairCycle();

  // Continue checking every 60 seconds.
  repairTimer = setInterval(
    runReplicaRepairCycle,
    REPAIR_INTERVAL
  );
};

const stopReplicaRepairScheduler = () => {
  if (repairTimer) {
    clearInterval(repairTimer);
    repairTimer = null;
  }

  schedulerStarted = false;

  console.log("Replica repair scheduler stopped.");
};

module.exports = {
  runReplicaRepairCycle,
  startReplicaRepairScheduler,
  stopReplicaRepairScheduler,
};
