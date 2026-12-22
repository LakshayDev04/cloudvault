
const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

// Read configuration from environment variables
const NODE_ID = process.env.NODE_ID || "node1";
const PORT = Number(process.env.PORT) || 6001;

const STORAGE_DIR =
  process.env.STORAGE_DIR ||
  path.join(__dirname, "..", "data", NODE_ID);

  const DELETE_TOKEN = process.env.CLOUDVAULT_DELETE_TOKEN;

// Create the storage directory if it doesn't exist
fs.mkdirSync(STORAGE_DIR, { recursive: true });


const MAX_CHUNK_SIZE = 1024 * 1024; // 1 MiB
const REPAIR_TOKEN = process.env.CLOUDVAULT_REPAIR_TOKEN;

const storeChunk = async (req, res, chunkId) => {
  let temporaryPath;

  try {
    // 1. Validate the chunk identifier
    const uuidPattern =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

    if (!uuidPattern.test(chunkId)) {
      return res.writeHead(400, {
        "Content-Type": "application/json",
      }).end(JSON.stringify({
        success: false,
        message: "Invalid chunk ID.",
      }));
    }

    // 2. Read the expected checksum
    const expectedChecksum = req.headers["x-checksum-sha256"];

    if (
      typeof expectedChecksum !== "string" ||
      !/^[a-f0-9]{64}$/i.test(expectedChecksum)
    ) {
      return res.writeHead(400, {
        "Content-Type": "application/json",
      }).end(JSON.stringify({
        success: false,
        message: "A valid SHA-256 checksum is required.",
      }));
    }

    // 3. Collect binary request data with a size limit
    const chunks = [];
    let totalSize = 0;

    for await (const part of req) {
      totalSize += part.length;

      if (totalSize > MAX_CHUNK_SIZE) {
        return res.writeHead(413, {
          "Content-Type": "application/json",
        }).end(JSON.stringify({
          success: false,
          message: "Chunk exceeds the 1 MiB size limit.",
        }));
      }

      chunks.push(part);
    }

    const buffer = Buffer.concat(chunks);

    // 4. Calculate SHA-256
    const actualChecksum = crypto
      .createHash("sha256")
      .update(buffer)
      .digest("hex");

    // 5. Verify integrity
    if (actualChecksum !== expectedChecksum.toLowerCase()) {
      return res.writeHead(422, {
        "Content-Type": "application/json",
      }).end(JSON.stringify({
        success: false,
        message: "Chunk checksum verification failed.",
      }));
    }

    // 6. Prepare storage paths
    const finalPath = path.join(STORAGE_DIR, chunkId);

    if (fs.existsSync(finalPath)) {
      return res.writeHead(409, {
        "Content-Type": "application/json",
      }).end(JSON.stringify({
        success: false,
        message: "Chunk already exists on this node.",
      }));
    }

    temporaryPath = path.join(
      STORAGE_DIR,
      `${chunkId}.${crypto.randomUUID()}.tmp`
    );

    // 7. Write to a temporary file without overwriting
    await fs.promises.writeFile(temporaryPath, buffer, {
      flag: "wx",
    });

    // 8. Move the verified temporary file into place
    try {
      await fs.promises.link(temporaryPath, finalPath);
    } catch (error) {
      if (error.code === "EEXIST") {
        return res.writeHead(409, {
          "Content-Type": "application/json",
        }).end(JSON.stringify({
          success: false,
          message: "Chunk already exists on this node.",
        }));
      }

      throw error;
    }

    return res.writeHead(201, {
      "Content-Type": "application/json",
    }).end(JSON.stringify({
      success: true,
      message: "Chunk stored successfully.",
      nodeId: NODE_ID,
      chunkId,
      size: totalSize,
      checksum: actualChecksum,
    }));

  } catch (error) {
    console.error("Chunk storage error:", error.message);

    if (!res.headersSent && !res.destroyed) {
      res.writeHead(500, {
        "Content-Type": "application/json",
      });

      res.end(JSON.stringify({
        success: false,
        message: "Unable to store chunk.",
      }));
    }
  } finally {
    if (temporaryPath) {
      await fs.promises.unlink(temporaryPath).catch(() => {});
    }
  }
};


const repairChunk = async (req, res, chunkId) => {
  let temporaryPath;
  let backupPath;
  let originalMoved = false;

  try {
    // 1. Verify repair authorization
    const suppliedToken = req.headers["x-repair-token"];

    if (
      !REPAIR_TOKEN ||
      typeof suppliedToken !== "string" ||
      suppliedToken.length !== REPAIR_TOKEN.length ||
      !crypto.timingSafeEqual(
        Buffer.from(suppliedToken),
        Buffer.from(REPAIR_TOKEN)
      )
    ) {
      return res.writeHead(403, {
        "Content-Type": "application/json",
      }).end(JSON.stringify({
        success: false,
        message: "Unauthorized repair request.",
      }));
    }

    // 2. Validate chunk ID
    const uuidPattern =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

    if (!uuidPattern.test(chunkId)) {
      return res.writeHead(400, {
        "Content-Type": "application/json",
      }).end(JSON.stringify({
        success: false,
        message: "Invalid chunk ID.",
      }));
    }

    // 3. Validate expected checksum
    const expectedChecksum = req.headers["x-checksum-sha256"];

    if (
      typeof expectedChecksum !== "string" ||
      !/^[a-f0-9]{64}$/i.test(expectedChecksum)
    ) {
      return res.writeHead(400, {
        "Content-Type": "application/json",
      }).end(JSON.stringify({
        success: false,
        message: "A valid SHA-256 checksum is required.",
      }));
    }

    // 4. Read replacement data with size limit
    const chunks = [];
    let totalSize = 0;

    for await (const part of req) {
      totalSize += part.length;

      if (totalSize > MAX_CHUNK_SIZE) {
        return res.writeHead(413, {
          "Content-Type": "application/json",
        }).end(JSON.stringify({
          success: false,
          message: "Chunk exceeds the 1 MiB size limit.",
        }));
      }

      chunks.push(part);
    }

    const buffer = Buffer.concat(chunks);

    // 5. Verify replacement data
    const actualChecksum = crypto
      .createHash("sha256")
      .update(buffer)
      .digest("hex");

    if (actualChecksum !== expectedChecksum.toLowerCase()) {
      return res.writeHead(422, {
        "Content-Type": "application/json",
      }).end(JSON.stringify({
        success: false,
        message: "Replacement checksum verification failed.",
      }));
    }

    // 6. Prepare temporary and backup paths
    const finalPath = path.join(STORAGE_DIR, chunkId);

    temporaryPath = path.join(
      STORAGE_DIR,
      `${chunkId}.${crypto.randomUUID()}.repair.tmp`
    );

    backupPath = path.join(
      STORAGE_DIR,
      `${chunkId}.${crypto.randomUUID()}.backup`
    );

    // 7. Write replacement to a new temporary file
    await fs.promises.writeFile(temporaryPath, buffer, {
      flag: "wx",
    });

    // 8. Move existing chunk to backup, if present
    try {
      await fs.promises.rename(finalPath, backupPath);
      originalMoved = true;
    } catch (error) {
      if (error.code !== "ENOENT") {
        throw error;
      }
    }

    // 9. Install replacement
    await fs.promises.rename(temporaryPath, finalPath);
    temporaryPath = null;

    // 10. Verify the installed file
    const installedBuffer = await fs.promises.readFile(finalPath);

    const installedChecksum = crypto
      .createHash("sha256")
      .update(installedBuffer)
      .digest("hex");

    if (installedChecksum !== expectedChecksum.toLowerCase()) {
      throw new Error("Installed replacement failed checksum verification.");
    }

    // 11. Remove backup only after successful verification
    if (originalMoved) {
      await fs.promises.unlink(backupPath);
      backupPath = null;
      originalMoved = false;
    }

    return res.writeHead(200, {
      "Content-Type": "application/json",
    }).end(JSON.stringify({
      success: true,
      message: "Chunk repaired and verified successfully.",
      nodeId: NODE_ID,
      chunkId,
      size: totalSize,
      checksum: installedChecksum,
    }));

  } catch (error) {
    console.error("Chunk repair error:", error.message);

    // Restore original file if replacement failed
    if (originalMoved && backupPath) {
      try {
        await fs.promises.unlink(
          path.join(STORAGE_DIR, chunkId)
        ).catch(() => {});

        await fs.promises.rename(
          backupPath,
          path.join(STORAGE_DIR, chunkId)
        );

        backupPath = null;
        originalMoved = false;

      } catch (restoreError) {
        console.error(
          "CRITICAL: Backup restoration failed:",
          restoreError.message
        );
      }
    }

    if (!res.headersSent && !res.destroyed) {
      return res.writeHead(500, {
        "Content-Type": "application/json",
      }).end(JSON.stringify({
        success: false,
        message: "Unable to repair chunk.",
      }));
    }

  } finally {
    if (temporaryPath) {
      await fs.promises.unlink(temporaryPath).catch(() => {});
    }
  }
};


const retrieveChunk = async (res, chunkId) => {
  try {
    // 1. Validate the chunk ID
    const uuidPattern =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

    if (!uuidPattern.test(chunkId)) {
      return res.writeHead(400, {
        "Content-Type": "application/json",
      }).end(JSON.stringify({
        success: false,
        message: "Invalid chunk ID.",
      }));
    }

    // 2. Find the chunk in this node's storage directory
    const chunkPath = path.join(STORAGE_DIR, chunkId);

    // 3. Check whether the chunk exists
    const stats = await fs.promises.stat(chunkPath);

    if (!stats.isFile()) {
      return res.writeHead(404, {
        "Content-Type": "application/json",
      }).end(JSON.stringify({
        success: false,
        message: "Chunk not found.",
      }));
    }

    // 4. Return the binary chunk as a stream
    res.writeHead(200, {
      "Content-Type": "application/octet-stream",
      "Content-Length": stats.size,
    });

    const readStream = fs.createReadStream(chunkPath);

    readStream.on("error", (error) => {
      console.error("Chunk download error:", error.message);

      if (!res.headersSent) {
        res.writeHead(500);
        res.end();
      } else {
        res.destroy(error);
      }
    });

    readStream.pipe(res);

  } catch (error) {
    if (error.code === "ENOENT") {
      return res.writeHead(404, {
        "Content-Type": "application/json",
      }).end(JSON.stringify({
        success: false,
        message: "Chunk not found.",
      }));
    }

    console.error("Chunk retrieval error:", error.message);

    if (!res.headersSent && !res.destroyed) {
      res.writeHead(500, {
        "Content-Type": "application/json",
      });

      res.end(JSON.stringify({
        success: false,
        message: "Unable to retrieve chunk.",
      }));
    }
  }
};

const deleteChunk = async (req, res, chunkId) => {
    try {
        // 1. Verify deletion authorization
        const suppliedToken = req.headers["x-delete-token"];

        if (
            !DELETE_TOKEN ||
            typeof suppliedToken !== "string" ||
            suppliedToken.length !== DELETE_TOKEN.length ||
            !crypto.timingSafeEqual(
                Buffer.from(suppliedToken),
                Buffer.from(DELETE_TOKEN)
            )
        ) {
            return res.writeHead(403, {
                "Content-Type": "application/json",
            }).end(JSON.stringify({
                success: false,
                message: "Unauthorized deletion request.",
            }));
        }

        // 2. Validate chunk ID
        const uuidPattern =
            /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

        if (!uuidPattern.test(chunkId)) {
            return res.writeHead(400, {
                "Content-Type": "application/json",
            }).end(JSON.stringify({
                success: false,
                message: "Invalid chunk ID.",
            }));
        }

        // 3. Resolve the chunk path safely
        const chunkPath = path.join(STORAGE_DIR, chunkId);

        // 4. Delete the physical chunk
        try {
            await fs.promises.unlink(chunkPath);
        } catch (error) {
            if (error.code === "ENOENT") {
                return res.writeHead(404, {
                    "Content-Type": "application/json",
                }).end(JSON.stringify({
                    success: false,
                    message: "Chunk not found.",
                }));
            }

            throw error;
        }

        // 5. Confirm deletion
        return res.writeHead(200, {
            "Content-Type": "application/json",
        }).end(JSON.stringify({
            success: true,
            message: "Chunk deleted successfully.",
            nodeId: NODE_ID,
            chunkId,
        }));

    } catch (error) {
        console.error("Chunk deletion error:", error.message);

        if (!res.headersSent && !res.destroyed) {
            return res.writeHead(500, {
                "Content-Type": "application/json",
            }).end(JSON.stringify({
                success: false,
                message: "Unable to delete chunk.",
            }));
        }
    }
};


// Create the HTTP server
const server = http.createServer((req, res) => {
  const requestUrl = new URL(req.url, `http://127.0.0.1:${PORT}`);
  const pathname = requestUrl.pathname;

  // Health-check endpoint
  if (req.method === "GET" && pathname === "/health") {
    res.writeHead(200, {
      "Content-Type": "application/json",
    });

    return res.end(JSON.stringify({
      success: true,
      message: "Storage node is healthy.",
      nodeId: NODE_ID,
      port: PORT,
    }));
  }

  // Match requests for individual chunks
  const chunkMatch = pathname.match(/^\/chunks\/([^/]+)$/);

  // Upload a chunk
  if (req.method === "PUT" && chunkMatch) {
    return storeChunk(req, res, chunkMatch[1]);
  }

  // Repair an existing or missing chunk
const repairMatch = pathname.match(
  /^\/chunks\/([^/]+)\/repair$/
);

if (req.method === "PUT" && repairMatch) {
  return repairChunk(req, res, repairMatch[1]);
}

  // Download a chunk
  if (req.method === "GET" && chunkMatch) {
    return retrieveChunk(res, chunkMatch[1]);
  }

  // Delete a chunk
if (req.method === "DELETE" && chunkMatch) {
    return deleteChunk(req, res, chunkMatch[1]);
}

  // Unknown endpoint
  res.writeHead(404, {
    "Content-Type": "application/json",
  });

  res.end(JSON.stringify({
    success: false,
    message: "Endpoint not found.",
  }));
});

// Start the storage-node service
server.listen(PORT, "127.0.0.1", () => {
  console.log(`${NODE_ID} storage node running on port ${PORT}`);
  console.log(`Storage directory: ${STORAGE_DIR}`);
});
