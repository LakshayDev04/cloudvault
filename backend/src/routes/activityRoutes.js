
const express = require("express");
const router = express.Router();

const authenticateToken = require("../middleware/authMiddleware");

const {
    getRecentActivity,
} = require("../controllers/activityController");

router.get("/", authenticateToken, getRecentActivity);

module.exports = router;
