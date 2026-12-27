# CloudVault

**A mode-aware cloud storage application with chunk-based file handling, metadata management, and storage monitoring.**

[Live application](https://cloudvault.lakshaybhardwaj791.workers.dev) · [Backend health](https://cloudvault-ekg9.onrender.com/api/health) · [Repository](https://github.com/LakshayDev04/cloudvault)

## Overview

CloudVault is a file-storage project built with Node.js, Express, PostgreSQL, and cloud object storage. It supports two distinct storage modes:

- **Local mode** — uses the project's storage-node architecture, chunk placement, replication, checksum verification, node health monitoring, and replica repair workflows.
- **Neon mode** — uses Neon PostgreSQL for application metadata and Neon Object Storage for chunk objects. Local storage-node monitoring and replica repair are intentionally disabled in this mode.

The production application is deployed with a Cloudflare Workers frontend and a Render-hosted Express API.

## Key capabilities

- User authentication and protected API routes.
- Google Sign-In integration.
- File upload, download, and delete workflows.
- Chunk-oriented file storage and metadata tracking.
- SHA-256 checksum verification in the storage workflows.
- Local storage-node health monitoring and replica repair.
- Neon cloud-storage integration for chunk objects.
- Mode-aware System Monitoring dashboard.
- Recent activity view.

## Architecture

```text
Browser
  |
  v
Cloudflare Workers (frontend)
  |
  v
Render (Node.js / Express API)
  |
  +--> Authentication and application APIs
  |
  +--> PostgreSQL / Neon metadata
  |
  +--> Storage layer selected by STORAGE_MODE
         |
         +--> local: custom storage nodes, chunk replicas,
         |           node monitoring and replica repair
         |
         +--> neon: Neon Object Storage chunk objects
```

### Storage modes

| Area | Local mode | Neon mode |
|---|---|---|
| Metadata | PostgreSQL | Neon PostgreSQL |
| Chunk storage | Custom storage nodes | Neon Object Storage |
| Replication | Application-managed local replicas | No application-managed multi-node replication |
| Node monitoring | Enabled | Disabled |
| Replica repair scheduler | Enabled | Disabled |
| Monitoring view | Node and replica health | Files, chunks, object states and storage usage |

Set `STORAGE_MODE` to `local` or `neon` in the backend environment. The application defaults to `local` when the variable is not set.

## System Monitoring

The monitoring page adapts its metrics to the active storage mode.

### Local mode
- Online, offline, and total storage nodes.
- Replica totals and replica distribution.
- Healthy, degraded, and unavailable file summaries.

### Neon mode
- Available, pending, and failed cloud objects.
- Completed stored files and chunks.
- Bytes represented by available cloud objects.
- Storage quota and percentage utilisation.

Neon-mode monitoring is based on persisted file and object metadata. The status shown is not a live connectivity probe of the object-storage service. Local node and replica metrics are not presented as Neon-mode capabilities.

## Technology stack

- **Backend:** Node.js, Express
- **Database:** PostgreSQL, Neon
- **Storage:** custom HTTP storage nodes (Local mode), Neon Object Storage (Neon mode)
- **Security:** JWT authentication, bcrypt, protected routes
- **Integrity:** SHA-256 checksums
- **Deployment:** Render, Cloudflare Workers
- **Development:** JavaScript, Git, GitHub, Docker Compose

## Production deployment

| Component | Platform |
|---|---|
| Frontend | [Cloudflare Workers](https://cloudvault.lakshaybhardwaj791.workers.dev) |
| Backend API | [Render](https://cloudvault-ekg9.onrender.com) |
| Database | Neon PostgreSQL |
| Cloud chunk storage | Neon Object Storage |

### Health endpoints

- API health: <https://cloudvault-ekg9.onrender.com/api/health>
- Database status: <https://cloudvault-ekg9.onrender.com/api/database/status>

## Local development

1. Clone the repository:

   ```bash
   git clone https://github.com/LakshayDev04/cloudvault.git
   cd cloudvault
   ```

2. Install backend dependencies:

   ```bash
   cd backend
   npm install
   ```

3. Configure the backend environment variables required by the selected storage mode. Keep secrets in a local environment file and never commit credentials.

4. Start the backend using the project's configured start script:

   ```bash
   npm start
   ```

5. Serve the frontend using a local static server and configure its API base URL for the local backend when testing locally.

> The exact environment-variable names and optional services depend on the selected storage mode and the current backend configuration. Do not copy production secrets into source control.

## Project status

CloudVault is deployed and its production application workflows have been manually tested, including registration/login, Google Sign-In, upload, download, and delete. The production backend health and database status endpoints have also been checked. The mode-aware System Monitoring page has been deployed and tested.

## Engineering notes

- Local and Neon modes have different storage and monitoring responsibilities; their metrics should not be mixed.
- Neon object-state counts reflect stored metadata and should not be interpreted as a live provider availability test.
- No application-managed multi-node replication is claimed for Neon mode.

## Author

**Lakshay Bhardwaj**

- GitHub: <https://github.com/LakshayDev04>
- LinkedIn: <https://www.linkedin.com/in/lakshay-bhardwaj-aa7629217/>
- Live CloudVault: <https://cloudvault.lakshaybhardwaj791.workers.dev>
