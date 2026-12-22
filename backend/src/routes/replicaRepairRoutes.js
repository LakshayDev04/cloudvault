
const express = require("express");
const router = express.Router();

const authenticateToken = require("../middleware/authMiddleware");

const {
  repairReplicas,
} = require("../controllers/replicaRepairController");

// Trigger replica repair for the authenticated user's files
router.post("/repair", authenticateToken, repairReplicas);

module.exports = router;
