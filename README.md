# CloudVault
### Distributed Cloud Storage System

CloudVault is a distributed cloud storage platform designed to store, replicate, retrieve, and manage files across multiple independent storage nodes.

The project uses a Node.js and Express backend, PostgreSQL for metadata management, and a multi-node storage architecture with replica health monitoring and recovery.

## Features

### Authentication
- Email and password authentication.
- Google authentication.
- JWT-based protected API routes.

### Distributed File Storage
- Chunk-based file uploads.
- Multiple replicas across storage nodes.
- File download and deletion.
- SHA-256 checksum verification.
- Per-user storage quota management.

### Storage Node Management
- Multiple independent storage nodes.
- Node health monitoring.
- Node-level chunk and replica statistics.
- Storage capacity reporting.

### Reliability and Recovery
- Replica health monitoring.
- Detection of unavailable and degraded files.
- Replica repair and recovery.
- Checksum verification after repair.

### Dashboard and Monitoring
- Storage usage overview.
- Recent file activity.
- Storage node management interface.
- System monitoring and replica distribution.

## Technology Stack

| Component | Technology |
|---|---|
| Backend | Node.js, Express.js |
| Frontend | HTML, CSS, JavaScript |
| Database | PostgreSQL 17 |
| Database Driver | node-postgres |
| Authentication | JWT, bcrypt |
| Google Login | Google OAuth |
| File Upload | Multer |
| Storage | Distributed storage nodes |
| Infrastructure | Docker Compose |
| Development | Nodemon |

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
└── .gitignore
```

## Architecture

CloudVault separates file metadata management from physical file storage.

1. The frontend communicates with the Express backend.
2. The backend authenticates users and manages file operations.
3. PostgreSQL stores user, file, chunk, node, and replica metadata.
4. Files are divided into chunks.
5. Chunks are distributed across independent storage nodes.
6. Replica health services monitor availability and integrity.
7. The repair service restores damaged or missing replicas when possible.

## Local Setup

### Prerequisites

- Node.js 22 or compatible version.
- npm.
- Docker Desktop.
- Git.

### 1. Clone the repository

```bash
git clone https://github.com/YOUR_USERNAME/cloudvault.git
cd cloudvault
```

### 2. Configure PostgreSQL

Create your local root environment file:

```bash
cp .env.example .env
```

Set a secure PostgreSQL password in `.env`.

Start PostgreSQL:

```bash
docker compose up -d postgres
```

### 3. Configure the backend

```bash
cd backend
npm install
```

Copy the environment template:

```bash
cp .env.example .env
```

Configure the database URL, JWT secret, Google client ID, repair token, and delete token.

Apply the database schema using the project's database setup procedure.

### 4. Start the backend

```bash
npm run dev
```

The backend runs at:

```text
http://127.0.0.1:5000
```

### 5. Start storage nodes

Run the storage-node entry point separately for each configured node.

Configure unique node IDs, ports, storage directories, and matching repair/delete tokens.

Example node ports:

- Node 1: 6001
- Node 2: 6002
- Node 3: 6003
- Node 4: 6004
- Node 5: 6005

### 6. Start the frontend

Serve the `frontend` directory using a local static web server, such as VS Code Live Server.

Open:

```text
http://127.0.0.1:5500/login.html
```

## Security

- Never commit real `.env` files.
- Use unique and strong authentication and service tokens.
- Keep storage-node runtime data outside version control.
- Use HTTPS and secure deployment configuration in production.
- Do not expose internal storage-node credentials to frontend code.

## Project Status

CloudVault is an actively developed project.

Features are being implemented and tested incrementally. Production deployment, security hardening, and additional monitoring capabilities remain part of the development roadmap.

## Author

**Lakshay Bhardwaj**

GitHub: Add your GitHub profile URL here.