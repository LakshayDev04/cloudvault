
const crypto = require("crypto");
const pool = require("../config/db");
const { logActivity } = require("../services/activityLogService");

const {
  uploadChunk,
  downloadChunk,
  deleteChunk,
} = require("../services/neonStorageService");

const CHUNK_SIZE = 1024 * 1024; // 1 MiB
const STORAGE_QUOTA_BYTES = 1024 * 1024 * 1024; // 1 GiB

// Activity logging must not invalidate a completed file operation.
const recordActivity = async (activity) => {
  try {
    await logActivity(activity);
  } catch (error) {
    console.error("Activity logging failed:", error.message);
  }
};

const calculateChecksum = (buffer) =>
  crypto.createHash("sha256").update(buffer).digest("hex");

// --------------------------------------------------
// 1. UPLOAD FILE
// --------------------------------------------------

const uploadFile = async (req, res) => {
  let fileId = null;
  const uploadedObjects = [];

  try {
    if (!req.file) {
      return res.status(400).json({
        success: false,
        message: "Please select a file to upload.",
      });
    }

    const ownerId = req.user.userId;
    const buffer = req.file.buffer;

    const originalName = String(req.file.originalname || "upload")
      .replace(/^.*[\\/]/, "")
      .slice(0, 255);

    const fileChecksum = calculateChecksum(buffer);

    const totalChunks = Math.max(
      1,
      Math.ceil(buffer.length / CHUNK_SIZE)
    );

    // Reserve quota and create processing metadata.
    const quotaClient = await pool.connect();

    try {
      await quotaClient.query("BEGIN");

      await quotaClient.query(
        `SELECT user_id
         FROM users
         WHERE user_id = $1
         FOR UPDATE`,
        [ownerId]
      );

      const usageResult = await quotaClient.query(
        `SELECT COALESCE(SUM(file_size), 0)::bigint AS used_bytes
         FROM files
         WHERE owner_id = $1
           AND upload_status IN (
             'pending', 'processing', 'completed', 'deleting'
           )`,
        [ownerId]
      );

      const usedBytes = Number(usageResult.rows[0].used_bytes);

      if (usedBytes + buffer.length > STORAGE_QUOTA_BYTES) {
        await quotaClient.query("ROLLBACK");

        return res.status(413).json({
          success: false,
          message: "Storage quota exceeded.",
          storage: {
            usedBytes,
            requestedBytes: buffer.length,
            quotaBytes: STORAGE_QUOTA_BYTES,
            availableBytes: Math.max(
              0,
              STORAGE_QUOTA_BYTES - usedBytes
            ),
          },
        });
      }

      const fileResult = await quotaClient.query(
        `INSERT INTO files (
           owner_id,
           original_name,
           file_size,
           checksum,
           chunk_count,
           upload_status
         )
         VALUES ($1, $2, $3, $4, $5, 'processing')
         RETURNING file_id`,
        [
          ownerId,
          originalName,
          buffer.length,
          fileChecksum,
          totalChunks,
        ]
      );

      fileId = fileResult.rows[0].file_id;

      await quotaClient.query("COMMIT");
    } catch (error) {
      await quotaClient.query("ROLLBACK");
      throw error;
    } finally {
      quotaClient.release();
    }

    // Upload chunks to Neon Object Storage.
    const chunkMetadata = [];

    for (let index = 0; index < totalChunks; index++) {
      const start = index * CHUNK_SIZE;
      const end = Math.min(start + CHUNK_SIZE, buffer.length);

      const chunkBuffer = buffer.subarray(start, end);
      const chunkId = crypto.randomUUID();
      const chunkChecksum = calculateChecksum(chunkBuffer);

      const uploaded = await uploadChunk(
        chunkId,
        chunkBuffer,
        chunkChecksum
      );

      if (!uploaded.success) {
        throw new Error(`Cloud upload failed for chunk ${index}.`);
      }

      uploadedObjects.push(chunkId);

      chunkMetadata.push({
        chunkId,
        chunkIndex: index,
        chunkSize: chunkBuffer.length,
        checksum: chunkChecksum,
        objectKey: uploaded.objectKey,
      });

      console.log(
        `Neon chunk ${index + 1}/${totalChunks} uploaded and verified.`
      );
    }

    // Save chunk and cloud-object metadata transactionally.
    const client = await pool.connect();

    try {
      await client.query("BEGIN");

      for (const chunk of chunkMetadata) {
        await client.query(
          `INSERT INTO file_chunks (
             chunk_id,
             file_id,
             chunk_index,
             chunk_size,
             checksum
           )
           VALUES ($1, $2, $3, $4, $5)`,
          [
            chunk.chunkId,
            fileId,
            chunk.chunkIndex,
            chunk.chunkSize,
            chunk.checksum,
          ]
        );

        await client.query(
          `INSERT INTO cloud_chunk_objects (
             chunk_id,
             provider,
             bucket_name,
             object_key,
             object_status,
             chunk_size,
             checksum
           )
           VALUES (
             $1,
             'neon_object_storage',
             $2,
             $3,
             'available',
             $4,
             $5
           )`,
          [
            chunk.chunkId,
            process.env.AWS_BUCKET_NAME,
            chunk.objectKey,
            chunk.chunkSize,
            chunk.checksum,
          ]
        );
      }

      await client.query(
        `UPDATE files
         SET upload_status = 'completed'
         WHERE file_id = $1`,
        [fileId]
      );

      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }

    await recordActivity({
      userId: ownerId,
      type: "file_uploaded",
      description: `Uploaded file: ${originalName}`,
      metadata: {
        fileId,
        fileName: originalName,
        fileSize: buffer.length,
        chunkCount: totalChunks,
        storageProvider: "neon_object_storage",
      },
    });

    return res.status(201).json({
      success: true,
      message: "File uploaded successfully to Neon Object Storage.",
      file: {
        file_id: fileId,
        original_name: originalName,
        file_size: buffer.length,
        checksum: fileChecksum,
        chunk_count: totalChunks,
        upload_status: "completed",
      },
      storage: {
        provider: "neon_object_storage",
        bucket: process.env.AWS_BUCKET_NAME,
        chunks_stored: totalChunks,
        replicas_per_chunk: 1,
      },
    });
  } catch (error) {
    console.error("Neon file upload error:", error.message);

    // Remove objects uploaded before the failure.
    for (const chunkId of uploadedObjects) {
      try {
        await deleteChunk(chunkId);
      } catch (cleanupError) {
        console.error(
          `Cloud cleanup failed for ${chunkId}:`,
          cleanupError.message
        );
      }
    }

    if (fileId) {
      try {
        await pool.query(
          `UPDATE files
           SET upload_status = 'failed'
           WHERE file_id = $1`,
          [fileId]
        );
      } catch (databaseError) {
        console.error(
          "Unable to mark failed upload:",
          databaseError.message
        );
      }
    }

    return res.status(error.statusCode || 500).json({
      success: false,
      message: "File upload failed.",
    });
  }
};

// --------------------------------------------------
// 2. LIST FILES
// --------------------------------------------------

const listFiles = async (req, res) => {
  try {
    const ownerId = req.user.userId;

    const result = await pool.query(
      `SELECT
         f.file_id,
         f.original_name,
         f.file_size,
         f.checksum,
         f.chunk_count,
         f.upload_status,
         f.created_at,
         COUNT(DISTINCT fc.chunk_id)::int AS stored_chunks,
         COUNT(DISTINCT cco.object_id)::int AS cloud_objects
       FROM files f
       LEFT JOIN file_chunks fc
         ON fc.file_id = f.file_id
       LEFT JOIN cloud_chunk_objects cco
         ON cco.chunk_id = fc.chunk_id
         AND cco.object_status = 'available'
       WHERE f.owner_id = $1
       GROUP BY f.file_id
       ORDER BY f.created_at DESC`,
      [ownerId]
    );

    const usageResult = await pool.query(
      `SELECT COALESCE(SUM(file_size), 0)::bigint AS used_bytes
       FROM files
       WHERE owner_id = $1
         AND upload_status IN (
           'pending', 'processing', 'completed', 'deleting'
         )`,
      [ownerId]
    );

    const usedBytes = Number(usageResult.rows[0].used_bytes);

    const availableBytes = Math.max(
      0,
      STORAGE_QUOTA_BYTES - usedBytes
    );

    const usagePercent = Math.min(
      100,
      (usedBytes / STORAGE_QUOTA_BYTES) * 100
    );

    return res.status(200).json({
      success: true,
      count: result.rows.length,
      files: result.rows,
      storage: {
        provider: "neon_object_storage",
        usedBytes,
        quotaBytes: STORAGE_QUOTA_BYTES,
        availableBytes,
        usagePercent: Number(usagePercent.toFixed(2)),
      },
    });
  } catch (error) {
    console.error("Neon list files error:", error.message);

    return res.status(500).json({
      success: false,
      message: "Unable to retrieve files.",
    });
  }
};

// --------------------------------------------------
// 3. DOWNLOAD FILE
// --------------------------------------------------

const downloadFile = async (req, res) => {
  try {
    const ownerId = req.user.userId;
    const fileId = req.params.fileId;

    const fileResult = await pool.query(
      `SELECT
         file_id,
         original_name,
         file_size,
         checksum,
         chunk_count,
         upload_status
       FROM files
       WHERE file_id = $1 AND owner_id = $2`,
      [fileId, ownerId]
    );

    if (fileResult.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: "File not found.",
      });
    }

    const file = fileResult.rows[0];

    if (file.upload_status !== "completed") {
      return res.status(409).json({
        success: false,
        message: "File is not available for download.",
      });
    }

    const chunkResult = await pool.query(
      `SELECT
         fc.chunk_id,
         fc.chunk_index,
         fc.checksum,
         cco.object_key,
         cco.object_status
       FROM file_chunks fc
       LEFT JOIN cloud_chunk_objects cco
         ON cco.chunk_id = fc.chunk_id
         AND cco.provider = 'neon_object_storage'
       WHERE fc.file_id = $1
       ORDER BY fc.chunk_index`,
      [fileId]
    );

    if (chunkResult.rows.length !== Number(file.chunk_count)) {
      throw new Error("File chunk metadata is incomplete.");
    }

    const downloadedChunks = [];

    for (const chunk of chunkResult.rows) {
      if (
        !chunk.object_key ||
        chunk.object_status !== "available"
      ) {
        throw new Error(
          `Cloud object unavailable for chunk ${chunk.chunk_index}.`
        );
      }

      const chunkBuffer = await downloadChunk(
        chunk.chunk_id,
        chunk.checksum
      );

      downloadedChunks.push(chunkBuffer);

      console.log(
        `Downloaded and verified cloud chunk ${chunk.chunk_index}.`
      );
    }

    const fileBuffer = Buffer.concat(downloadedChunks);

    if (fileBuffer.length !== Number(file.file_size)) {
      throw new Error("Reconstructed file size does not match.");
    }

    const calculatedChecksum = calculateChecksum(fileBuffer);

    if (calculatedChecksum !== file.checksum) {
      throw new Error("Complete file checksum verification failed.");
    }

    await recordActivity({
      userId: ownerId,
      type: "file_downloaded",
      description: `Downloaded file: ${file.original_name}`,
      metadata: {
        fileId,
        fileName: file.original_name,
        fileSize: Number(file.file_size),
        storageProvider: "neon_object_storage",
      },
    });

    res.attachment(file.original_name);
    return res.status(200).send(fileBuffer);
  } catch (error) {
    console.error("Neon file download error:", error.message);

    return res.status(502).json({
      success: false,
      message: "Unable to download and verify the file.",
    });
  }
};

// --------------------------------------------------
// 4. DELETE FILE
// --------------------------------------------------

const deleteFile = async (req, res) => {
  const fileId = req.params.fileId;
  const ownerId = req.user.userId;

  try {
    const updateResult = await pool.query(
      `UPDATE files
       SET upload_status = 'deleting'
       WHERE file_id = $1
         AND owner_id = $2
         AND upload_status IN ('completed', 'deleting')
       RETURNING file_id`,
      [fileId, ownerId]
    );

    if (updateResult.rows.length === 0) {
      const existing = await pool.query(
        `SELECT upload_status
         FROM files
         WHERE file_id = $1 AND owner_id = $2`,
        [fileId, ownerId]
      );

      if (existing.rows.length === 0) {
        return res.status(404).json({
          success: false,
          message: "File not found.",
        });
      }

      return res.status(409).json({
        success: false,
        message: "File cannot be deleted in its current state.",
      });
    }

    const objectResult = await pool.query(
      `SELECT
         fc.chunk_id,
         cco.object_key,
         cco.object_status
       FROM file_chunks fc
       LEFT JOIN cloud_chunk_objects cco
         ON cco.chunk_id = fc.chunk_id
         AND cco.provider = 'neon_object_storage'
       WHERE fc.file_id = $1`,
      [fileId]
    );

    if (objectResult.rows.length === 0) {
      return res.status(502).json({
        success: false,
        message: "Cloud object metadata is missing.",
        deletionPending: true,
      });
    }

    const deletionErrors = [];

    for (const object of objectResult.rows) {
      if (!object.object_key) {
        deletionErrors.push({
          chunkId: object.chunk_id,
          message: "Cloud object metadata is missing.",
        });
        continue;
      }

      try {
        await deleteChunk(object.chunk_id);

        console.log(
          `Deleted Neon cloud object for chunk ${object.chunk_id}.`
        );
      } catch (error) {
        deletionErrors.push({
          chunkId: object.chunk_id,
          message: error.message,
        });
      }
    }

    if (deletionErrors.length > 0) {
      console.error("Cloud deletion incomplete:", deletionErrors);

      return res.status(502).json({
        success: false,
        message: "Some cloud objects could not be deleted. Retry later.",
        deletionPending: true,
      });
    }

    const result = await pool.query(
      `DELETE FROM files
       WHERE file_id = $1 AND owner_id = $2
       RETURNING file_id`,
      [fileId, ownerId]
    );

    if (result.rows.length === 0) {
      return res.status(409).json({
        success: false,
        message: "Cloud objects deleted, but metadata cleanup failed.",
        deletionPending: true,
      });
    }

    await recordActivity({
      userId: ownerId,
      type: "file_deleted",
      description: `Deleted file: ${fileId}`,
      metadata: {
        fileId,
        storageProvider: "neon_object_storage",
      },
    });

    return res.status(200).json({
      success: true,
      message: "File and all Neon cloud objects deleted successfully.",
      fileId,
    });
  } catch (error) {
    console.error("Neon file deletion error:", error.message);

    return res.status(500).json({
      success: false,
      message: "File deletion failed. Please retry.",
    });
  }
};

module.exports = {
  uploadFile,
  listFiles,
  downloadFile,
  deleteFile,
};
