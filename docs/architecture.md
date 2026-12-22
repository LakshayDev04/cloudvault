
# CloudVault Architecture

## 1. System Overview

CloudVault is a distributed cloud storage system consisting of a web frontend, backend API, PostgreSQL metadata database, and multiple independent storage nodes.

## 2. Architecture Diagram

```mermaid
flowchart TB
    U[User] --> F[Frontend<br/>HTML CSS JavaScript]
    F -->|REST API / JWT| B[Node.js / Express Backend]

    B --> A[Authentication Service]
    B --> FC[File Controller]
    B --> NM[Node Monitoring]
    B --> RH[Replica Health Service]
    B --> RR[Replica Repair Service]

    FC --> DB[(PostgreSQL)]
    NM --> DB
    RH --> DB
    RR --> DB

    FC --> N1[Storage Node 1]
    FC --> N2[Storage Node 2]
    FC --> N3[Storage Node 3]
    FC --> N4[Storage Node 4]
    FC --> N5[Storage Node 5]

    RR --> N1
    RR --> N2
    RR --> N3
    RR --> N4
    RR --> N5
```

## 3. Main Components

### Frontend
- User authentication interface.
- File management dashboard.
- Storage node management.
- System monitoring and activity display.

### Backend
- Express REST API.
- JWT authentication.
- File upload, download and deletion.
- Chunk distribution and replica management.
- Node monitoring and replica recovery.
- Activity logging.

### Database
PostgreSQL stores:
- Users
- Storage nodes
- Files
- File chunks
- Chunk replicas
- Activity logs

### Storage Nodes
Each storage node operates as an independent HTTP storage service.

The current development environment uses five nodes on separate ports.

## 4. File Storage Workflow

1. An authenticated user uploads a file.
2. The backend validates the request and user quota.
3. The file is divided into chunks.
4. SHA-256 checksums are calculated.
5. Chunks are distributed to storage nodes.
6. Replica metadata is recorded in PostgreSQL.
7. The completed file becomes available for download.

## 5. Reliability Workflow

1. Node monitoring checks storage-node health.
2. Replica health monitoring checks replica availability.
3. Missing or corrupted replicas are identified.
4. The repair service restores replicas from healthy copies.
5. Checksums verify restored data integrity.

## 6. Security

- JWT-protected API routes.
- Password hashing with bcrypt.
- Google authentication.
- Protected storage-node repair and deletion operations.
- Environment-based secret configuration.

## 7. Current Development Environment

| Component | Configuration |
|---|---|
| Backend | Port 5000 |
| PostgreSQL | Port 5432 |
| Storage Node 1 | Port 6001 |
| Storage Node 2 | Port 6002 |
| Storage Node 3 | Port 6003 |
| Storage Node 4 | Port 6004 |
| Storage Node 5 | Port 6005 |

## 8. Development Status

Core file operations, storage replication, node monitoring, replica health, replica repair, authentication and dashboard interfaces have been implemented and tested in the local development environment.

Additional analytics, security hardening and deployment work remain planned.
```

Save the file.

## Step 14 — Final safety verification

Run:

```powershell
git check-ignore -v .\backend\.env .\storage-nodes\data\node1 .\node_modules

git status --short
```

The first command should confirm that private environment and runtime data paths are ignored. If `node_modules` doesn't exist, that particular path may not produce a result.

Send me the output. Then we'll prepare the initial commit and publish CloudVault to GitHub.

One important note: don't publish until we have also checked that the development database password and Google configuration are not embedded in other tracked source files.