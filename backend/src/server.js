

require("dotenv").config();

const express = require("express");
const cors = require("cors");

const healthRoutes = require("./routes/healthRoutes");
const databaseRoutes = require("./routes/databaseRoutes");
const authRoutes = require("./routes/authRoutes");
const fileRoutes = require("./routes/fileRoutes");
const { startNodeMonitoring } = require("./services/nodeMonitorService");
const replicaRoutes = require("./routes/replicaRoutes");
const replicaRepairRoutes = require("./routes/replicaRepairRoutes");
const activityRoutes = require("./routes/activityRoutes");
const nodeRoutes = require("./routes/nodeRoutes");
const {
  startReplicaRepairScheduler,
} = require("./services/replicaRepairScheduler");

const app = express();

const PORT = process.env.PORT || 5000;
const STORAGE_MODE = (
  process.env.STORAGE_MODE || "local"
).toLowerCase();

if (!["local", "neon"].includes(STORAGE_MODE)) {
  throw new Error(
    "Invalid STORAGE_MODE. Use 'local' or 'neon'."
  );
}

app.use(cors());
app.use(express.json());

// Register API routes
app.use("/api/health", healthRoutes);
app.use("/api/database", databaseRoutes);
app.use("/api/auth", authRoutes);
app.use("/api/files", fileRoutes);

app.use("/api/replicas", replicaRoutes);
app.use("/api/replicas", replicaRepairRoutes);
app.use("/api/nodes", nodeRoutes);
app.use("/api/activity", activityRoutes);

// Start server
app.listen(PORT, () => {
  console.log(`CloudVault server running on port ${PORT}`);
  console.log(`Storage mode: ${STORAGE_MODE}`);

  if (STORAGE_MODE === "local") {
    startNodeMonitoring();
    startReplicaRepairScheduler();

    console.log("Local storage monitoring enabled.");
  } else {
    console.log("Neon cloud storage mode enabled.");
    console.log("Local node monitoring and repair disabled.");
  }
});
