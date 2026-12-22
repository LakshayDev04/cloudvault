const express = require("express");
const router = express.Router();

const {
  getDatabaseStatus,
} = require("../controllers/databaseController");

router.get("/status", getDatabaseStatus);

module.exports = router;