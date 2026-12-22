
-- 1. USERS
CREATE TABLE IF NOT EXISTS users (
    user_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(100) NOT NULL,
    email VARCHAR(255) NOT NULL UNIQUE,
    password_hash TEXT,
    google_sub VARCHAR(255),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_users_google_sub_unique
ON users(google_sub)
WHERE google_sub IS NOT NULL;

-- 2. STORAGE NODES
CREATE TABLE IF NOT EXISTS storage_nodes (
    node_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    node_name VARCHAR(100) NOT NULL UNIQUE,
    endpoint TEXT NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'offline'
        CHECK (status IN ('online', 'offline', 'degraded')),
    total_capacity BIGINT NOT NULL DEFAULT 0
        CHECK (total_capacity >= 0),
    used_capacity BIGINT NOT NULL DEFAULT 0
        CHECK (used_capacity >= 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. FILES
CREATE TABLE IF NOT EXISTS files (
    file_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id UUID NOT NULL REFERENCES users(user_id)
        ON DELETE CASCADE,
    original_name VARCHAR(255) NOT NULL,
    file_size BIGINT NOT NULL CHECK (file_size >= 0),
    checksum CHAR(64),
    chunk_count INTEGER NOT NULL DEFAULT 0
        CHECK (chunk_count >= 0),
    upload_status VARCHAR(20) NOT NULL DEFAULT 'pending'
        CHECK (upload_status IN ('pending', 'processing', 'completed', 'failed')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. FILE CHUNKS
CREATE TABLE IF NOT EXISTS file_chunks (
    chunk_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    file_id UUID NOT NULL REFERENCES files(file_id)
        ON DELETE CASCADE,
    chunk_index INTEGER NOT NULL CHECK (chunk_index >= 0),
    chunk_size BIGINT NOT NULL CHECK (chunk_size >= 0),
    checksum CHAR(64) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (file_id, chunk_index)
);

-- 5. CHUNK REPLICAS
CREATE TABLE IF NOT EXISTS chunk_replicas (
    replica_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    chunk_id UUID NOT NULL REFERENCES file_chunks(chunk_id)
        ON DELETE CASCADE,
    node_id UUID NOT NULL REFERENCES storage_nodes(node_id)
        ON DELETE CASCADE,
    replica_status VARCHAR(20) NOT NULL DEFAULT 'pending'
        CHECK (replica_status IN ('pending', 'available', 'failed')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (chunk_id, node_id)
);


-- 6. ACTIVITY LOGS
CREATE TABLE IF NOT EXISTS activity_logs (
    activity_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    user_id UUID REFERENCES users(user_id)
        ON DELETE SET NULL,

    activity_type VARCHAR(50) NOT NULL,

    description TEXT NOT NULL,

    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Activity log indexes
CREATE INDEX IF NOT EXISTS idx_activity_logs_user
    ON activity_logs(user_id);

CREATE INDEX IF NOT EXISTS idx_activity_logs_created
    ON activity_logs(created_at DESC);

CREATE INDEX IF NOT EXISTS idx_activity_logs_type
    ON activity_logs(activity_type);


-- INDEXES
CREATE INDEX IF NOT EXISTS idx_files_owner
    ON files(owner_id);

CREATE INDEX IF NOT EXISTS idx_files_created
    ON files(created_at DESC);

CREATE INDEX IF NOT EXISTS idx_chunks_file
    ON file_chunks(file_id);

CREATE INDEX IF NOT EXISTS idx_replicas_node
    ON chunk_replicas(node_id);
