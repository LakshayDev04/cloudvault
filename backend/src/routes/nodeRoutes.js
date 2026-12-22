
const express = require("express");
const router = express.Router();

const authenticateToken = require("../middleware/authMiddleware");

const {
    getStorageNodeStatus,
    getStorageNodeStats,
} = require("../controllers/nodeController");

router.get("/", authenticateToken, getStorageNodeStatus);
router.get("/stats", authenticateToken, getStorageNodeStats);

module.exports = router;
