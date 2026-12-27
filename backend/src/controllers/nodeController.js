const pool = require("../config/db");

const getStorageNodeStatus = async (req, res) => {
    try {
        const result = await pool.query(
            `SELECT
                node_id,
                node_name,
                endpoint,
                status,
                total_capacity,
                used_capacity
             FROM storage_nodes
             ORDER BY node_name`
        );

        const nodes = result.rows.map((node) => {
            let port = null;

            try {
                port = Number(new URL(node.endpoint).port) || null;
            } catch {
                port = null;
            }

            return {
                node_id: node.node_id,
                node_name: node.node_name,
                port,
                status: node.status,
                total_capacity: node.total_capacity,
                used_capacity: node.used_capacity,
            };
        });

        return res.status(200).json({
            success: true,
            total_nodes: nodes.length,
            online_nodes: nodes.filter(
                (node) => node.status === "online"
            ).length,
            offline_nodes: nodes.filter(
                (node) => node.status === "offline"
            ).length,
            nodes,
        });

    } catch (error) {
        console.error("Storage node status error:", error.message);

        return res.status(500).json({
            success: false,
            message: "Unable to retrieve storage node information.",
        });
    }
};


const getNeonStorageStats = async (req, res) => {
    try {
        const result = await pool.query(
            `SELECT
                COUNT(DISTINCT f.file_id)
                    FILTER (WHERE f.upload_status = 'completed')::INTEGER
                    AS total_files,

                COUNT(DISTINCT fc.chunk_id)
                    FILTER (WHERE f.upload_status = 'completed')::INTEGER
                    AS total_chunks,

                COUNT(DISTINCT cco.object_id)
    FILTER (WHERE cco.object_status = 'available'
        AND f.upload_status = 'completed')::INTEGER
    AS available_objects,

COUNT(DISTINCT cco.object_id)
    FILTER (WHERE cco.object_status = 'pending'
        AND f.upload_status = 'completed')::INTEGER
    AS pending_objects,

COUNT(DISTINCT cco.object_id)
    FILTER (WHERE cco.object_status = 'failed'
        AND f.upload_status = 'completed')::INTEGER
    AS failed_objects,

COALESCE(
    SUM(cco.chunk_size)
    FILTER (WHERE cco.object_status = 'available'
        AND f.upload_status = 'completed'),
    0
)::BIGINT AS used_bytes

             FROM files f
             LEFT JOIN file_chunks fc
                ON fc.file_id = f.file_id
             LEFT JOIN cloud_chunk_objects cco
                ON cco.chunk_id = fc.chunk_id
                AND cco.provider = 'neon_object_storage'

             WHERE f.owner_id = $1`,
            [req.user.userId]
        );

        const stats = result.rows[0];

        const quotaBytes = 1024 * 1024 * 1024;
        const usedBytes = Number(stats.used_bytes);
        const usagePercent = Number(
            ((usedBytes / quotaBytes) * 100).toFixed(2)
        );

        return res.status(200).json({
            success: true,
            mode: "neon",

            summary: {
                total_nodes: null,
                online_nodes: null,
                offline_nodes: null,
                total_replicas: null,

                total_files: Number(stats.total_files),
                total_chunks: Number(stats.total_chunks),
                available_objects: Number(stats.available_objects),
                pending_objects: Number(stats.pending_objects),
                failed_objects: Number(stats.failed_objects),

                used_bytes: usedBytes,
                quota_bytes: quotaBytes,
                usage_percent: usagePercent,
            },

            provider: "Neon Object Storage",
            bucket: process.env.AWS_BUCKET_NAME,
            nodes: [],
        });

    } catch (error) {
        console.error("Neon storage statistics error:", error.message);

        return res.status(500).json({
            success: false,
            message: "Unable to retrieve cloud storage statistics.",
        });
    }
};


const getStorageNodeStats = async (req, res) => {
    if ((process.env.STORAGE_MODE || "local").toLowerCase() === "neon") {
        return getNeonStorageStats(req, res);
    }

    try {
        const result = await pool.query(
            `SELECT
                sn.node_id,
                sn.node_name,
                sn.endpoint,
                sn.status,
                sn.total_capacity,
                COUNT(DISTINCT cr.replica_id)::INTEGER AS total_replicas,
                COUNT(DISTINCT cr.chunk_id)::INTEGER AS total_chunks,
                COUNT(DISTINCT cr.replica_id)
                    FILTER (WHERE cr.replica_status = 'available')::INTEGER
                    AS available_replicas,
                COUNT(DISTINCT cr.replica_id)
                    FILTER (WHERE cr.replica_status = 'failed')::INTEGER
                    AS failed_replicas,
                COALESCE(
                    SUM(fc.chunk_size)
                    FILTER (WHERE cr.replica_status = 'available'),
                    0
                )::BIGINT AS calculated_used_bytes
             FROM storage_nodes sn
             LEFT JOIN chunk_replicas cr
                ON cr.node_id = sn.node_id
             LEFT JOIN file_chunks fc
                ON fc.chunk_id = cr.chunk_id
             GROUP BY
                sn.node_id,
                sn.node_name,
                sn.endpoint,
                sn.status,
                sn.total_capacity
             ORDER BY sn.node_name`
        );

        const nodes = result.rows.map(node => ({
            ...node,
            port: Number(new URL(node.endpoint).port) || null,
            total_capacity: Number(node.total_capacity),
            calculated_used_bytes: Number(node.calculated_used_bytes),
            available_capacity: Number(node.total_capacity) > 0
                ? Math.max(
                    0,
                    Number(node.total_capacity) -
                    Number(node.calculated_used_bytes)
                )
                : null,
            usage_percent: Number(node.total_capacity) > 0
                ? Number(
                    (
                        Number(node.calculated_used_bytes) /
                        Number(node.total_capacity)
                    ) * 100
                ).toFixed(2)
                : null,
            total_replicas: Number(node.total_replicas),
            total_chunks: Number(node.total_chunks),
            available_replicas: Number(node.available_replicas),
            failed_replicas: Number(node.failed_replicas),
        }));

        return res.status(200).json({
            success: true,
            mode: "local",
            summary: {
                total_nodes: nodes.length,
                online_nodes: nodes.filter(n => n.status === "online").length,
                offline_nodes: nodes.filter(n => n.status === "offline").length,
                degraded_nodes: nodes.filter(n => n.status === "degraded").length,
                total_replicas: nodes.reduce((sum, n) => sum + n.total_replicas, 0),
                total_chunks: nodes.reduce((sum, n) => sum + n.total_chunks, 0),
            },
            nodes,
        });

    } catch (error) {
        console.error("Storage node statistics error:", error.message);

        return res.status(500).json({
            success: false,
            message: "Unable to retrieve storage node statistics.",
        });
    }
};


module.exports = {
    getStorageNodeStatus,
    getStorageNodeStats,
};
