
const pool = require("../config/db");

const getFileReplicaHealth = async (ownerId) => {
  const result = await pool.query(
    `SELECT
       f.file_id,
       f.original_name,
       f.file_size,
       f.upload_status,
       fc.chunk_index,
       COUNT(cr.replica_id)::INTEGER AS total_replicas,
       COUNT(cr.replica_id) FILTER (
         WHERE cr.replica_status = 'available'
       )::INTEGER AS available_replicas,
       COUNT(cr.replica_id) FILTER (
         WHERE cr.replica_status = 'available'
         AND sn.status = 'online'
       )::INTEGER AS healthy_replicas
     FROM files f
     LEFT JOIN file_chunks fc
       ON fc.file_id = f.file_id
     LEFT JOIN chunk_replicas cr
       ON cr.chunk_id = fc.chunk_id
     LEFT JOIN storage_nodes sn
       ON sn.node_id = cr.node_id
     WHERE f.owner_id = $1
       AND f.upload_status = 'completed'
     GROUP BY
       f.file_id,
       f.original_name,
       f.file_size,
       f.upload_status,
       fc.chunk_index
     ORDER BY f.created_at DESC, fc.chunk_index`,
    [ownerId]
  );

  const filesMap = new Map();

  for (const row of result.rows) {
    if (!filesMap.has(row.file_id)) {
      filesMap.set(row.file_id, {
        file_id: row.file_id,
        original_name: row.original_name,
        file_size: row.file_size,
        upload_status: row.upload_status,
        total_chunks: 0,
        total_replicas: 0,
        available_replicas: 0,
        healthy_replicas: 0,
        chunks: [],
        health_status: "healthy",
      });
    }

    const file = filesMap.get(row.file_id);

    if (row.chunk_index !== null) {
      const chunk = {
        chunk_index: row.chunk_index,
        total_replicas: row.total_replicas,
        available_replicas: row.available_replicas,
        healthy_replicas: row.healthy_replicas,
      };

      file.chunks.push(chunk);
      file.total_chunks += 1;
      file.total_replicas += chunk.total_replicas;
      file.available_replicas += chunk.available_replicas;
      file.healthy_replicas += chunk.healthy_replicas;

      if (chunk.healthy_replicas === 0) {
        file.health_status = "unavailable";
      } else if (
        chunk.healthy_replicas < 2 &&
        file.health_status !== "unavailable"
      ) {
        file.health_status = "degraded";
      }
    }
  }

  return Array.from(filesMap.values());
};

module.exports = {
  getFileReplicaHealth,
};
