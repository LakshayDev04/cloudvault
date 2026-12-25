
const crypto = require("crypto");

const {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
  HeadObjectCommand,
} = require("@aws-sdk/client-s3");

const endpoint = process.env.AWS_ENDPOINT_URL_S3;
const region = process.env.AWS_REGION;
const bucket = process.env.AWS_BUCKET_NAME;

const getClient = () => {
  if (
    !endpoint ||
    !region ||
    !bucket ||
    !process.env.AWS_ACCESS_KEY_ID ||
    !process.env.AWS_SECRET_ACCESS_KEY
  ) {
    throw new Error("Neon Object Storage configuration is incomplete.");
  }

  return new S3Client({
    endpoint,
    region,
    forcePathStyle: true,
    credentials: {
      accessKeyId: process.env.AWS_ACCESS_KEY_ID,
      secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
    },
  });
};

const calculateChecksum = (buffer) =>
  crypto.createHash("sha256").update(buffer).digest("hex");

// Upload a chunk after verifying its checksum.
const uploadChunk = async (chunkId, buffer, expectedChecksum) => {
  if (!Buffer.isBuffer(buffer)) {
    throw new Error("Chunk data must be a Buffer.");
  }

  const actualChecksum = calculateChecksum(buffer);

  if (actualChecksum !== expectedChecksum.toLowerCase()) {
    throw new Error("Chunk checksum mismatch before upload.");
  }

  const client = getClient();

  try {
    await client.send(
      new PutObjectCommand({
        Bucket: bucket,
        Key: `chunks/${chunkId}`,
        Body: buffer,
        ContentLength: buffer.length,
        ContentType: "application/octet-stream",
        Metadata: {
          sha256: actualChecksum,
        },
      })
    );

    return {
      success: true,
      chunkId,
      size: buffer.length,
      checksum: actualChecksum,
      objectKey: `chunks/${chunkId}`,
    };
  } finally {
    client.destroy();
  }
};

// Download a chunk and verify its checksum.
const downloadChunk = async (chunkId, expectedChecksum) => {
  const client = getClient();

  try {
    const result = await client.send(
      new GetObjectCommand({
        Bucket: bucket,
        Key: `chunks/${chunkId}`,
      })
    );

    const buffer = Buffer.from(
      await result.Body.transformToByteArray()
    );

    const actualChecksum = calculateChecksum(buffer);

    if (
      expectedChecksum &&
      actualChecksum !== expectedChecksum.toLowerCase()
    ) {
      throw new Error("Downloaded chunk checksum verification failed.");
    }

    return buffer;
  } finally {
    client.destroy();
  }
};

// Delete a chunk from Neon Object Storage.
const deleteChunk = async (chunkId) => {
  const client = getClient();

  try {
    await client.send(
      new DeleteObjectCommand({
        Bucket: bucket,
        Key: `chunks/${chunkId}`,
      })
    );

    return {
      success: true,
      chunkId,
    };
  } finally {
    client.destroy();
  }
};

// Check whether a chunk exists.
const checkChunkExists = async (chunkId) => {
  const client = getClient();

  try {
    await client.send(
      new HeadObjectCommand({
        Bucket: bucket,
        Key: `chunks/${chunkId}`,
      })
    );

    return true;
  } catch (error) {
    if (error.name === "NotFound" || error.$metadata?.httpStatusCode === 404) {
      return false;
    }

    throw error;
  } finally {
    client.destroy();
  }
};

module.exports = {
  uploadChunk,
  downloadChunk,
  deleteChunk,
  checkChunkExists,
};
