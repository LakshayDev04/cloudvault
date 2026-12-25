# CloudVault
### Distributed Cloud Storage System

CloudVault is a cloud storage platform built to explore distributed storage architecture, secure authentication, chunk-based file handling, data integrity, and storage reliability.

It provides a web-based interface for users to upload, download, manage, and delete files securely.

The system supports two storage configurations:

- **Local distributed mode:** Multiple independent storage nodes with chunk replication, health monitoring, and recovery.
- **Cloud production mode:** Neon PostgreSQL for metadata and Neon Object Storage for persistent file chunks.

## Live Demo

| Component | Deployment |
|---|---|
| Frontend | [CloudVault Web App](https://cloudvault.lakshaybhardwaj791.workers.dev) |
| Backend API | [CloudVault Backend](https://cloudvault-ekg9.onrender.com) |
| API Health | [Health Check](https://cloudvault-ekg9.onrender.com/api/health) |
| Database Status | [Database Check](https://cloudvault-ekg9.onrender.com/api/database/status) |

## Features

### Authentication and Security
- Email and password registration and login.
- Google Sign-In integration.
- JWT-based authentication.
- Protected API endpoints.
- Password hashing using bcrypt.

### File Management
- Chunk-based file uploads.
- File listing and management.
- File download and deletion.
- SHA-256 checksum verification.
- Per-user storage quota management.
- File metadata management.

### Storage Architecture
- Configurable local and cloud storage modes.
- Independent storage nodes in local distributed mode.
- Chunk replication and replica metadata management in local mode.
- Neon Object Storage integration in cloud mode.
- Persistent cloud-based file storage.

### Monitoring and Reliability
- Storage node health monitoring in local mode.
- Node-level storage statistics.
- Replica distribution monitoring.
- Detection of unavailable or degraded replicas.
- Replica repair and recovery capabilities in local mode.

### Web Dashboard
- Storage usage overview.
- File management interface.
- Recent activity.
- Storage node monitoring.
- System monitoring dashboard.

## Technology Stack

| Component | Technology |
|---|---|
| Backend | Node.js, Express.js |
| Frontend | HTML5, CSS3, JavaScript |
| Database | PostgreSQL / Neon PostgreSQL |
| Database Driver | node-postgres |
| Cloud Storage | Neon Object Storage |
| Object Storage SDK | AWS SDK for JavaScript |
| Authentication | JWT, bcrypt |
| Google Authentication | Google OAuth |
| File Upload | Multer |
| File Integrity | SHA-256 |
| Local Infrastructure | Docker Compose |
| Cloud Backend Hosting | Render |
| Frontend Hosting | Cloudflare Workers |
| Development | Nodemon, Git, npm |

## System Architecture

CloudVault uses a modular architecture that separates the frontend, backend, metadata database, and file storage layer.

### Production Architecture

```text
                 USER
                   |
                   v
          CLOUDFLARE WORKERS
             Static Frontend
                   |
                   v
             RENDER BACKEND
             Node.js / Express
                   |
          +--------+---------+
          |                  |
          v                  v
    NEON POSTGRESQL    NEON OBJECT STORAGE
    File Metadata      File Chunks
    User Accounts      Chunk Objects
    Activity Logs      Persistent Storage
```

### Local Distributed Architecture

```text
              FRONTEND
                  |
                  v
            EXPRESS API
                  |
          +-------+-------+
          |               |
          v               v
      POSTGRESQL      STORAGE SERVICE
                          |
               +----------+----------+
               |          |          |
               v          v          v
             NODE 1     NODE 2     NODE N
               |          |          |
               +----------+----------+
                          |
                   REPLICATION
                   AND RECOVERY
```

## Storage Modes

CloudVault supports two storage modes controlled by the `STORAGE_MODE` environment variable.

| Mode | Description |
|---|---|
| `local` | Uses independent storage nodes and the local distributed storage architecture. |
| `neon` | Uses Neon Object Storage for file chunks and Neon PostgreSQL for metadata. |

In production, the application currently uses `neon` mode. Local node monitoring and replica repair services are disabled in this mode.

**Note:** The cloud implementation stores file chunks as objects in Neon Object Storage. It does not currently perform application-level replication across multiple independent storage nodes.

## File Upload Workflow

1. A user authenticates with the backend.
2. The frontend sends a file through the protected upload API.
3. Multer processes the uploaded file.
4. The backend divides the file into chunks.
5. Chunk data is stored using the configured storage service.
6. File and chunk metadata is recorded in PostgreSQL.
7. SHA-256 checksums are used for integrity verification.
8. The file becomes available through the user's dashboard.

## Project Structure

```text
cloudvault/
│
├── backend/
│   ├── src/
│   │   ├── config/
│   │   ├── controllers/
│   │   ├── middleware/
│   │   ├── routes/
│   │   ├── services/
│   │   └── server.js
│   ├── .env.example
│   └── package.json
│
├── frontend/
│   ├── css/
│   ├── js/
│   ├── index.html
│   ├── login.html
│   ├── files.html
│   ├── nodes.html
│   ├── monitoring.html
│   └── account.html
│
├── storage-nodes/
│   └── src/
│       └── storageNode.js
│
├── docs/
├── test/
├── docker-compose.yml
├── .env.example
├── .gitignore
└── README.md
```

## API Endpoints

All endpoints are prefixed with `/api`.

### Health and Database

| Method | Endpoint | Description |
|---|---|---|
| GET | `/health` | Backend health check |
| GET | `/database/status` | Database connection status |

### Authentication

| Method | Endpoint | Description |
|---|---|---|
| POST | `/auth/register` | Register a user |
| POST | `/auth/login` | User login |
| POST | `/auth/google` | Google authentication |
| GET | `/auth/me` | Get authenticated user |

### File Management

| Method | Endpoint | Description |
|---|---|---|
| POST | `/files/upload` | Upload a file |
| GET | `/files/` | List user files |
| GET | `/files/:fileId/download` | Download a file |
| DELETE | `/files/:fileId` | Delete a file |

Protected endpoints require a valid JWT access token in the Authorization header.

## Local Development Setup

### Prerequisites

- Node.js 22 or compatible version.
- npm.
- Git.
- Docker Desktop (for local PostgreSQL).

### 1. Clone the repository

```bash
git clone https://github.com/LakshayDev04/cloudvault.git
cd cloudvault
```

### 2. Configure the database

Create the root environment file:

```bash
cp .env.example .env
```

Configure your local PostgreSQL credentials and database settings.

Start PostgreSQL:

```bash
docker compose up -d postgres
```

### 3. Install backend dependencies

```bash
cd backend
npm install
```

Create the backend environment file:

```bash
cp .env.example .env
```

Configure the required database URL, JWT secret, Google Client ID, and other settings.

For local distributed storage, configure the storage node settings and use:

```env
STORAGE_MODE=local
```

For Neon cloud storage, configure the Neon database and object storage credentials and use:

```env
STORAGE_MODE=neon
```

Apply the appropriate database schema and migrations before starting the application.

### 4. Start the backend

```bash
npm run dev
```

The default local backend address is:

```text
http://127.0.0.1:5000
```

### 5. Start local storage nodes

For local distributed mode, start each configured storage node separately.

Example ports:

- Node 1: 6001
- Node 2: 6002
- Node 3: 6003

Configure unique node IDs, ports, storage directories, and the required service tokens.

### 6. Start the frontend

Serve the `frontend` directory using a static development server, such as VS Code Live Server.

Open:

```text
http://127.0.0.1:5500/login.html
```

Ensure the frontend API configuration points to your local backend when developing locally.

## Environment Variables

Configure the variables through local `.env` files or