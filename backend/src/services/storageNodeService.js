
const pool = require("../config/db");
const crypto = require("crypto");

const REQUEST_TIMEOUT = 10000;

// Get registered storage nodes from PostgreSQL
const getStorageNodes = async () => {
  const result = await pool.query(
    `SELECT node_id, node_name, endpoint, status
     FROM storage_nodes
     ORDER BY node_name`
  );

  return result.rows;
};

// Check storage node health
const checkNodeHealth = async (node) => {
  try {
    const response = await fetch(
      `${node.endpoint}/health`,
      {
        signal: AbortSignal.timeout(REQUEST_TIMEOUT),
      }
    );

    if (!response.ok) return false;

    const data = await response.json();

    return data.success === true &&
      data.nodeId === node.node_name;

  } catch (error) {
    console.error(
      `Health check failed for ${node.node_name}:`,
      error.message
    );

    return false;
  }
};

// Upload a new chunk without overwriting existing data
const uploadChunkToNode = async (
  node,
  chunkId,
  buffer,
  checksum
) => {
  if (!Buffer.isBuffer(buffer)) {
    throw new Error("Chunk data must be a Buffer.");
  }

  const actualChecksum = crypto
    .createHash("sha256")
    .update(buffer)
    .digest("hex");

  if (actualChecksum !== checksum.toLowerCase()) {
    throw new Error("Chunk checksum mismatch before upload.");
  }

  const response = await fetch(
    `${node.endpoint}/chunks/${chunkId}`,
    {
      method: "PUT",
      headers: {
        "Content-Type": "application/octet-stream",
        "x-checksum-sha256": checksum,
      },
      body: buffer,
      signal: AbortSignal.timeout(REQUEST_TIMEOUT),
    }
  );

  const data = await response.json();

  if (!response.ok) {
    throw new Error(
      `${node.node_name}: ${data.message || "Upload failed."}`
    );
  }

  if (
    data.success !== true ||
    data.checksum.toLowerCase() !== checksum.toLowerCase() ||
    data.chunkId !== chunkId
  ) {
    throw new Error("Storage node returned an invalid upload response.");
  }

  return data;
};

// Replace a missing or corrupted chunk through the protected repair endpoint
const repairChunkOnNode = async (
  node,
  chunkId,
  buffer,
  checksum
) => {
  if (!Buffer.isBuffer(buffer)) {
    throw new Error("Repair data must be a Buffer.");
  }

  const repairToken = process.env.CLOUDVAULT_REPAIR_TOKEN;

  if (!repairToken) {
    throw new Error("CloudVault repair authorization is not configured.");
  }

  const actualChecksum = crypto
    .createHash("sha256")
    .update(buffer)
    .digest("hex");

  if (actualChecksum !== checksum.toLowerCase()) {
    throw new Error("Repair source checksum mismatch.");
  }

  const response = await fetch(
    `${node.endpoint}/chunks/${chunkId}/repair`,
    {
      method: "PUT",
      headers: {
        "Content-Type": "application/octet-stream",
        "x-checksum-sha256": checksum,
        "x-repair-token": repairToken,
      },
      body: buffer,
      signal: AbortSignal.timeout(REQUEST_TIMEOUT),
    }
  );

  const data = await response.json();

  if (!response.ok) {
    throw new Error(
      `${node.node_name}: ${data.message || "Replica repair failed."}`
    );
  }

  if (
    data.success !== true ||
    data.chunkId !== chunkId ||
    data.checksum.toLowerCase() !== checksum.toLowerCase()
  ) {
    throw new Error("Storage node returned an invalid repair response.");
  }

  return data;
};

// Download a chunk and verify its SHA-256 checksum
const downloadChunkFromNode = async (
  node,
  chunkId,
  expectedChecksum
) => {
  const response = await fetch(
    `${node.endpoint}/chunks/${chunkId}`,
    {
      method: "GET",
      signal: AbortSignal.timeout(REQUEST_TIMEOUT),
    }
  );

  if (!response.ok) {
    throw new Error(
      `${node.node_name}: Chunk download failed (${response.status}).`
    );
  }

  const arrayBuffer = await response.arrayBuffer();
  const buffer = Buffer.from(arrayBuffer);

  const actualChecksum = crypto
    .createHash("sha256")
    .update(buffer)
    .digest("hex");

  if (
    expectedChecksum &&
    actualChecksum !== expectedChecksum.toLowerCase()
  ) {
    throw new Error("Downloaded chunk checksum verification failed.");
  }

  return buffer;
};


// Delete a chunk from a storage node using protected authorization
const deleteChunkFromNode = async (node, chunkId) => {
  const deleteToken = process.env.CLOUDVAULT_DELETE_TOKEN;

  if (!deleteToken) {
    throw new Error(
      "CloudVault deletion authorization is not configured."
    );
  }

  const response = await fetch(
    `${node.endpoint}/chunks/${chunkId}`,
    {
      method: "DELETE",
      headers: {
        "x-delete-token": deleteToken,
      },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT),
    }
  );

  // Treat an already-missing chunk as successfully absent.
  if (response.status === 404) {
    return {
      success: true,
      alreadyAbsent: true,
      nodeId: node.node_name,
      chunkId,
    };
  }

  let data;

  try {
    data = await response.json();
  } catch {
    throw new Error(
      `${node.node_name}: Invalid deletion response.`
    );
  }

  if (!response.ok || data.success !== true) {
    throw new Error(
      `${node.node_name}: ${data.message || "Chunk deletion failed."}`
    );
  }

  if (data.chunkId !== chunkId) {
    throw new Error(
      "Storage node returned an invalid deletion response."
    );
  }

  return data;
};


module.exports = {
  getStorageNodes,
  checkNodeHealth,
  uploadChunkToNode,
  deleteChunkFromNode,
  repairChunkOnNode,
  downloadChunkFromNode,
};
