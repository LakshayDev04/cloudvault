
const pool = require("../config/db");

const {
  getStorageNodes,
  checkNodeHealth,
  downloadChunkFromNode,
  repairChunkOnNode,
} = require("./storageNodeService");

const REPLICATION_FACTOR = 2;

const repairUserReplicas = async (ownerId) => {
  const nodes = await getStorageNodes();

  const result = await pool.query(
    `SELECT
       f.file_id,
       fc.chunk_id,
       fc.chunk_index,
       fc.checksum,
       cr.node_id,
       cr.replica_status
     FROM files f
     JOIN file_chunks fc
       ON fc.file_id = f.file_id
     LEFT JOIN chunk_replicas cr
       ON cr.chunk_id = fc.chunk_id
     WHERE f.owner_id = $1
       AND f.upload_status = 'completed'
     ORDER BY f.created_at DESC, fc.chunk_index`,
    [ownerId]
  );

  const chunks = new Map();

  for (const row of result.rows) {
    if (!chunks.has(row.chunk_id)) {
      chunks.set(row.chunk_id, {
        chunk_id: row.chunk_id,
        chunk_index: row.chunk_index,
        checksum: row.checksum,
        replicas: [],
      });
    }

    if (row.node_id) {
      chunks.get(row.chunk_id).replicas.push({
        node_id: row.node_id,
        replica_status: row.replica_status,
      });
    }
  }

  const report = {
    chunks_checked: 0,
    chunks_repaired: 0,
    replicas_created: 0,
    replicas_restored: 0,
    failures: [],
  };

  for (const chunk of chunks.values()) {
    report.chunks_checked++;

    try {
      const existingReplicas = new Map(
        chunk.replicas.map((replica) => [
          replica.node_id,
          replica,
        ])
      );

      const healthySources = [];
      const onlineNodes = [];

      // Check actual physical replicas, not just database status.
      for (const node of nodes) {
        const isOnline = await checkNodeHealth(node);

        if (!isOnline) continue;

        onlineNodes.push(node);

        const replica = existingReplicas.get(node.node_id);

        if (!replica) continue;

        try {
          const buffer = await downloadChunkFromNode(
            node,
            chunk.chunk_id,
            chunk.checksum
          );

          healthySources.push({
            node,
            buffer,
          });

        } catch (error) {
          // The node is online, but its chunk is missing or invalid.
          await pool.query(
            `UPDATE chunk_replicas
             SET replica_status = 'failed'
             WHERE chunk_id = $1
               AND node_id = $2`,
            [chunk.chunk_id, node.node_id]
          );

          console.warn(
            `Invalid replica on ${node.node_name}: ${error.message}`
          );
        }
      }

      if (healthySources.length >= REPLICATION_FACTOR) {
        continue;
      }

      if (healthySources.length === 0) {
        report.failures.push({
          chunk_id: chunk.chunk_id,
          reason: "No physically verified source replica is available.",
        });
        continue;
      }

      const healthyNodeIds = new Set(
        healthySources.map((source) => source.node.node_id)
      );

      // Includes nodes with failed or missing replicas, provided
      // they are online and are not already healthy sources.
      const destinations = onlineNodes.filter(
        (node) => !healthyNodeIds.has(node.node_id)
      );

      let repaired = false;

      for (const destination of destinations) {
        if (healthySources.length >= REPLICATION_FACTOR) {
          break;
        }

        try {
          const sourceBuffer = healthySources[0].buffer;

          await repairChunkOnNode(
            destination,
            chunk.chunk_id,
            sourceBuffer,
            chunk.checksum
          );

          // Verify the destination by downloading it again.
          const verifiedBuffer = await downloadChunkFromNode(
            destination,
            chunk.chunk_id,
            chunk.checksum
          );

          if (!verifiedBuffer.equals(sourceBuffer)) {
            throw new Error(
              "Destination verification failed: content mismatch."
            );
          }

          const previousReplica = existingReplicas.get(
            destination.node_id
          );

          await pool.query(
            `INSERT INTO chunk_replicas (
               chunk_id,
               node_id,
               replica_status
             )
             VALUES ($1, $2, 'available')
             ON CONFLICT (chunk_id, node_id)
             DO UPDATE SET replica_status = 'available'`,
            [chunk.chunk_id, destination.node_id]
          );

          healthySources.push({
            node: destination,
            buffer: verifiedBuffer,
          });

          report.replicas_restored++;

          if (!previousReplica) {
            report.replicas_created++;
          }

          repaired = true;

          console.log(
            `Repaired and verified chunk ${chunk.chunk_id} on ${destination.node_name}`
          );

        } catch (error) {
          report.failures.push({
            chunk_id: chunk.chunk_id,
            node: destination.node_name,
            reason: error.message,
          });
        }
      }

      if (repaired) {
        report.chunks_repaired++;
      }

      if (healthySources.length < REPLICATION_FACTOR) {
        report.failures.push({
          chunk_id: chunk.chunk_id,
          reason:
            "Could not restore the required number of verified replicas.",
        });
      }

    } catch (error) {
      report.failures.push({
        chunk_id: chunk.chunk_id,
        reason: error.message,
      });
    }
  }

  return report;
};

module.exports = {
  repairUserReplicas,
};
