-- CloudVault: Neon Object Storage Migration
-- Keeps existing local storage tables unchanged.

CREATE TABLE IF NOT EXISTS cloud_chunk_objects (
    object_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    chunk_id UUID NOT NULL
        REFERENCES file_chunks(chunk_id)
        ON DELETE CASCADE,

    provider VARCHAR(30) NOT NULL
        DEFAULT 'neon_object_storage'
        CHECK (provider = 'neon_object_storage'),

    bucket_name VARCHAR(255) NOT NULL,

    object_key TEXT NOT NULL UNIQUE,

    object_status VARCHAR(20) NOT NULL
        DEFAULT 'pending'
        CHECK (
            object_status IN (
                'pending',
                'available',
                'failed'
            )
        ),

    chunk_size BIGINT NOT NULL
        CHECK (chunk_size >= 0),

    checksum CHAR(64) NOT NULL,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    UNIQUE (chunk_id, provider)
);

CREATE INDEX IF NOT EXISTS idx_cloud_objects_chunk
    ON cloud_chunk_objects(chunk_id);

CREATE INDEX IF NOT EXISTS idx_cloud_objects_status
    ON cloud_chunk_objects(object_status);

-- Allow files to enter the deleting state during deletion.

ALTER TABLE files
DROP CONSTRAINT IF EXISTS files_upload_status_check;

ALTER TABLE files
ADD CONSTRAINT files_upload_status_check
CHECK (
    upload_status IN (
        'pending',
        'processing',
        'completed',
        'failed',
        'deleting'
    )
);