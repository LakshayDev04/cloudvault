
const crypto = require("crypto");
const pool = require("../config/db");
const { logActivity } = require("../services/activityLogService");

const {
  getStorageNodes,
  checkNodeHealth,
  uploadChunkToNode,
  downloadChunkFromNode,
  deleteChunkFromNode,
} = require("../services/storageNodeService");

const CHUNK_SIZE = 1024 * 1024; // 1 MiB
const REPLICATION_FACTOR = 2;
const STORAGE_QUOTA_BYTES = 1024 * 1024 * 1024; // 1 GiB per user

const uploadFile = async (req, res) => {
  let fileId = null;

  try {
    // 1. Validate uploaded file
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

    // 2. Calculate complete file checksum
    const fileChecksum = crypto
      .createHash("sha256")
      .update(buffer)
      .digest("hex");

    // 3. Find healthy storage nodes
    const nodes = await getStorageNodes();

    const healthResults = await Promise.all(
      nodes.map(async (node) => ({
        node,
        healthy: await checkNodeHealth(node),
      }))
    );

    const healthyNodes = healthResults
      .filter((result) => result.healthy)
      .map((result) => result.node);

    if (healthyNodes.length < REPLICATION_FACTOR) {
      return res.status(503).json({
        success: false,
        message: "Two healthy storage nodes are required.",
      });
    }

    const selectedNodes = healthyNodes.slice(
      0,
      REPLICATION_FACTOR
    );

    // 4. Calculate the number of chunks
    const totalChunks = Math.max(
      1,
      Math.ceil(buffer.length / CHUNK_SIZE)
    );


    // 5. Reserve storage quota and create file metadata.
    // Lock the user's row to prevent concurrent uploads
    // from exceeding the storage quota.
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
      const requestedBytes = buffer.length;

      if (usedBytes + requestedBytes > STORAGE_QUOTA_BYTES) {
        await quotaClient.query("ROLLBACK");

        return res.status(413).json({
          success: false,
          message: "Storage quota exceeded. Delete some files to upload more.",
          storage: {
            usedBytes,
            requestedBytes,
            quotaBytes: STORAGE_QUOTA_BYTES,
            availableBytes: Math.max(
              0,
              STORAGE_QUOTA_BYTES - usedBytes
            ),
          },
        });
      }

      const fileResult = await quotaClient.query(
        `INSERT INTO files
          (owner_id, original_name, file_size,
           checksum, chunk_count, upload_status)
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


    const chunkMetadata = [];

    // 6. Split file and upload each chunk
    for (let index = 0; index < totalChunks; index++) {
      const start = index * CHUNK_SIZE;
      const end = Math.min(start + CHUNK_SIZE, buffer.length);

      const chunkBuffer = buffer.subarray(start, end);
      const chunkId = crypto.randomUUID();

      const chunkChecksum = crypto
        .createHash("sha256")
        .update(chunkBuffer)
        .digest("hex");

      // Upload both replicas and wait for both attempts
      const uploadResults = await Promise.allSettled(
        selectedNodes.map((node) =>
          uploadChunkToNode(
            node,
            chunkId,
            chunkBuffer,
            chunkChecksum
          )
        )
      );

      const failedUploads = uploadResults.filter(
        (result) => result.status === "rejected"
      );

      if (failedUploads.length > 0) {
        const error = new Error(
          `Replication failed for chunk ${index}.`
        );

        error.statusCode = 502;
        throw error;
      }

      chunkMetadata.push({
        chunkId,
        chunkIndex: index,
        chunkSize: chunkBuffer.length,
        checksum: chunkChecksum,
        nodes: selectedNodes,
      });

      console.log(
        `Chunk ${index + 1}/${totalChunks} replicated successfully.`
      );
    }

    // 7. Save chunk and replica metadata transactionally
    const client = await pool.connect();

    try {
      await client.query("BEGIN");

      for (const chunk of chunkMetadata) {
        await client.query(
          `INSERT INTO file_chunks
            (chunk_id, file_id, chunk_index, chunk_size, checksum)
           VALUES ($1, $2, $3, $4, $5)`,
          [
            chunk.chunkId,
            fileId,
            chunk.chunkIndex,
            chunk.chunkSize,
            chunk.checksum,
          ]
        );

        for (const node of chunk.nodes) {
          await client.query(
            `INSERT INTO chunk_replicas
              (chunk_id, node_id, replica_status)
             VALUES ($1, $2, 'available')`,
            [chunk.chunkId, node.node_id]
          );
        }
      }

      // 8. Mark file completed only after all replicas
      // and metadata have been saved successfully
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

    // Record successful upload activity
    await logActivity({
        userId: ownerId,
        type: "file_uploaded",
        description: `Uploaded file: ${originalName}`,
        metadata: {
            fileId,
            fileName: originalName,
            fileSize: buffer.length,
            chunkCount: totalChunks,
        },
    });


    // 9. Return successful upload response
    return res.status(201).json({
      success: true,
      message: "File uploaded and replicated successfully.",
      file: {
        file_id: fileId,
        original_name: originalName,
        file_size: buffer.length,
        checksum: fileChecksum,
        chunk_count: totalChunks,
        upload_status: "completed",
      },
      replication: {
        replicas_per_chunk: REPLICATION_FACTOR,
        storage_nodes: selectedNodes.map(
          (node) => node.node_name
        ),
      },
    });

  } catch (error) {
    console.error("File upload error:", error.message);

    // Mark an incomplete upload as failed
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
          "Unable to update failed upload status:",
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



const listFiles = async (req, res) => {
  try {
    const ownerId = req.user.userId;

    // 1. Retrieve the user's files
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
         COUNT(cr.replica_id)::int AS replica_count
       FROM files f
       LEFT JOIN file_chunks fc
         ON fc.file_id = f.file_id
       LEFT JOIN chunk_replicas cr
         ON cr.chunk_id = fc.chunk_id
       WHERE f.owner_id = $1
       GROUP BY f.file_id
       ORDER BY f.created_at DESC`,
      [ownerId]
    );

    // 2. Calculate logical storage usage (count each file once)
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
        usedBytes,
        quotaBytes: STORAGE_QUOTA_BYTES,
        availableBytes,
        usagePercent: Number(usagePercent.toFixed(2))
      }
    });

  } catch (error) {
    console.error("List files error:", error.message);

    return res.status(500).json({
      success: false,
      message: "Unable to retrieve files."
    });
  }
};


const downloadFile = async (req, res) => {
  try {
    const ownerId = req.user.userId;
    const fileId = req.params.fileId;

    // 1. Verify file ownership
    const fileResult = await pool.query(
      `SELECT file_id, original_name, file_size,
              checksum, chunk_count, upload_status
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

    // 2. Retrieve chunks and their available replicas
    const chunkResult = await pool.query(
      `SELECT
         fc.chunk_id,
         fc.chunk_index,
         fc.checksum,
         sn.node_id,
         sn.node_name,
         sn.endpoint
       FROM file_chunks fc
       LEFT JOIN chunk_replicas cr
         ON cr.chunk_id = fc.chunk_id
         AND cr.replica_status = 'available'
       LEFT JOIN storage_nodes sn
         ON sn.node_id = cr.node_id
       WHERE fc.file_id = $1
       ORDER BY fc.chunk_index, sn.node_name`,
      [fileId]
    );

    // 3. Group replicas by chunk
    const chunksMap = new Map();

    for (const row of chunkResult.rows) {
      if (!chunksMap.has(row.chunk_index)) {
        chunksMap.set(row.chunk_index, {
          chunk_id: row.chunk_id,
          chunk_index: row.chunk_index,
          checksum: row.checksum,
          replicas: [],
        });
      }

      if (row.node_id) {
        chunksMap.get(row.chunk_index).replicas.push({
          node_id: row.node_id,
          node_name: row.node_name,
          endpoint: row.endpoint,
        });
      }
    }

    const chunks = Array.from(chunksMap.values())
      .sort((a, b) => a.chunk_index - b.chunk_index);

    if (chunks.length !== Number(file.chunk_count)) {
      throw new Error("File chunk metadata is incomplete.");
    }

    // 4. Download chunks, using another replica if necessary
    const downloadedChunks = [];

    for (const chunk of chunks) {
      let chunkBuffer = null;

      for (const node of chunk.replicas) {
        try {
          chunkBuffer = await downloadChunkFromNode(
            node,
            chunk.chunk_id,
            chunk.checksum
          );

          console.log(
            `Downloaded chunk ${chunk.chunk_index} from ${node.node_name}`
          );

          break;
        } catch (error) {
          console.warn(
            `Download failed from ${node.node_name}: ${error.message}`
          );
        }
      }

      if (!chunkBuffer) {
        throw new Error(
          `No healthy replica available for chunk ${chunk.chunk_index}.`
        );
      }

      downloadedChunks.push(chunkBuffer);
    }

    // 5. Reconstruct the original file
    const fileBuffer = Buffer.concat(downloadedChunks);

    if (fileBuffer.length !== Number(file.file_size)) {
      throw new Error("Reconstructed file size does not match.");
    }

    // 6. Verify complete file checksum
    const calculatedChecksum = crypto
      .createHash("sha256")
      .update(fileBuffer)
      .digest("hex");

    if (calculatedChecksum !== file.checksum) {
      throw new Error("Final file checksum verification failed.");
    }


console.log("File reconstructed and verified successfully.");

// Record successful download activity
await logActivity({
    userId: ownerId,
    type: "file_downloaded",
    description: `Downloaded file: ${file.original_name}`,
    metadata: {
        fileId,
        fileName: file.original_name,
        fileSize: Number(file.file_size),
    },
});

// Send file to the user
res.attachment(file.original_name);
return res.status(200).send(fileBuffer);

  } catch (error) {
    console.error("File download error:", error.message);

    return res.status(502).json({
      success: false,
      message: "Unable to download and verify the file.",
    });
  }
};

const deleteFile = async (req, res) => {
  const fileId = req.params.fileId;
  const ownerId = req.user.userId;

  try {
    // 1. Mark file as deleting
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
        `SELECT upload_status FROM files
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

    // 2. Get all physical replicas
    const replicaResult = await pool.query(
      `SELECT
         fc.chunk_id,
         sn.node_id,
         sn.node_name,
         sn.endpoint
       FROM file_chunks fc
       LEFT JOIN chunk_replicas cr
         ON cr.chunk_id = fc.chunk_id
       LEFT JOIN storage_nodes sn
         ON sn.node_id = cr.node_id
       WHERE fc.file_id = $1`,
      [fileId]
    );

    // 3. Delete every physical replica
    const deletionErrors = [];

    for (const replica of replicaResult.rows) {
      if (!replica.node_id || !replica.endpoint) {
        deletionErrors.push({
          chunkId: replica.chunk_id,
          message: "Replica storage node information is missing.",
        });
        continue;
      }

      try {
        await deleteChunkFromNode(
          replica,
          replica.chunk_id
        );

        console.log(
          `Deleted ${replica.chunk_id} from ${replica.node_name}`
        );
      } catch (error) {
        deletionErrors.push({
          node: replica.node_name,
          chunkId: replica.chunk_id,
          message: error.message,
        });
      }
    }

    // 4. Keep metadata if any replica deletion failed
    if (deletionErrors.length > 0) {
      console.error("Deletion incomplete:", deletionErrors);

      return res.status(502).json({
        success: false,
        message: "Some replicas could not be deleted. Retry later.",
        deletionPending: true,
      });
    }

    // 5. Delete database metadata
    // Foreign-key CASCADE removes chunks and replica records
    const result = await pool.query(
      `DELETE FROM files
       WHERE file_id = $1 AND owner_id = $2
       RETURNING file_id`,
      [fileId, ownerId]
    );

    if (result.rows.length === 0) {
      return res.status(409).json({
        success: false,
        message: "Physical chunks deleted, but metadata cleanup failed.",
        deletionPending: true,
      });
    }


await logActivity({
    userId: ownerId,
    type: "file_deleted",
    description: `Deleted file: ${fileId}`,
    metadata: {
        fileId,
    },
});

return res.status(200).json({
    success: true,
    message: "File and all replicas deleted successfully.",
    fileId,
});


  } catch (error) {
    console.error("File deletion error:", error.message);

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
