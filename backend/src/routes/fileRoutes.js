
const express = require("express");
const multer = require("multer");

const router = express.Router();

const authenticateToken = require("../middleware/authMiddleware");
const {
  uploadFile,
  listFiles,
  downloadFile,
  deleteFile,
} = require("../controllers/fileController");

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 50 * 1024 * 1024,
    files: 1,
  },
});

const handleUpload = (req, res, next) => {
  upload.single("file")(req, res, (error) => {
    if (error instanceof multer.MulterError) {
      const statusCode =
        error.code === "LIMIT_FILE_SIZE" ? 413 : 400;

      return res.status(statusCode).json({
        success: false,
        message:
          error.code === "LIMIT_FILE_SIZE"
            ? "File exceeds the 50 MiB upload limit."
            : error.message,
      });
    }

    if (error) {
      return res.status(400).json({
        success: false,
        message: "Unable to process uploaded file.",
      });
    }

    next();
  });
};

router.post("/upload", authenticateToken, handleUpload, uploadFile);
router.get("/", authenticateToken, listFiles);
router.get("/:fileId/download", authenticateToken, downloadFile);
router.delete("/:fileId", authenticateToken, deleteFile);

module.exports = router;
