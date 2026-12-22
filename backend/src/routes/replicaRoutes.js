
const express = require("express");
const router = express.Router();

const authenticateToken = require("../middleware/authMiddleware");

const {
  getReplicaHealth,
} = require("../controllers/replicaHealthController");

// Get replica health for authenticated user's files
router.get("/health", authenticateToken, getReplicaHealth);

module.exports = router;
