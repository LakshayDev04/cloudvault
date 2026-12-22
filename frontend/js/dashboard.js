

document.addEventListener("DOMContentLoaded", () => {

    // =====================================
    // 1. THEME MANAGEMENT
    // =====================================

    const themeToggle = document.getElementById("themeToggle");

    const savedTheme = localStorage.getItem("cloudvault-theme");

    if (savedTheme === "dark") {
        document.body.classList.add("dark");
    }

    if (themeToggle) {
        themeToggle.textContent =
            document.body.classList.contains("dark") ? "☾" : "☼";

        themeToggle.addEventListener("click", () => {
            document.body.classList.toggle("dark");

            const isDark = document.body.classList.contains("dark");

            themeToggle.textContent = isDark ? "☾" : "☼";

            localStorage.setItem(
                "cloudvault-theme",
                isDark ? "dark" : "light"
            );
        });
    }

    // =====================================
    // 2. COMMON HELPERS
    // =====================================

    const lastUpdated = document.querySelector(".last-updated");

    function formatFileSize(bytes) {
        if (bytes <= 0) return "0 B";

        const units = ["B", "KB", "MB", "GB", "TB"];
        const index = Math.min(
            Math.floor(Math.log(bytes) / Math.log(1024)),
            units.length - 1
        );

        return `${(bytes / Math.pow(1024, index)).toFixed(2)} ${units[index]}`;
    }

    function updateLastUpdated() {
        if (lastUpdated) {
            lastUpdated.textContent =
                `Last updated: ${new Date().toLocaleTimeString()}`;
        }
    }

    // =====================================
    // 3. STORAGE NODE MONITORING
    // =====================================

    async function loadNodeStatus() {
        try {
            const data = await apiRequest("/nodes");

            if (!data.success || !Array.isArray(data.nodes)) {
                throw new Error("Invalid node response.");
            }

            data.nodes.forEach((node, index) => {
                const card = document.getElementById(`node${index + 1}`);

                if (!card) return;

                const statusElement =
                    card.querySelector(".node-status");

                const nameElement = card.querySelector("strong");
                const portElement = card.querySelector("small");

                const isOnline = node.status === "online";

                if (nameElement) {
                    nameElement.textContent = node.node_name;
                }

                if (portElement) {
                    portElement.textContent =
                        node.port ? `Port ${node.port}` : "Port unavailable";
                }

                if (statusElement) {
                    statusElement.textContent =
                        isOnline ? "Online" : "Offline";

                    statusElement.className =
                        `node-status ${isOnline ? "online" : "offline"}`;
                }
            });

            const systemHealth =
                document.getElementById("systemHealth");

            if (systemHealth) {
                systemHealth.textContent =
                    `${data.online_nodes}/${data.total_nodes} Online`;

                systemHealth.style.color =
                    data.offline_nodes === 0
                        ? "#16a34a"
                        : data.online_nodes === 0
                            ? "#ef4444"
                            : "#f59e0b";
            }

            updateLastUpdated();

        } catch (error) {
            console.error("Node monitoring error:", error);
        }
    }

    // =====================================
    // 4. DASHBOARD FILE AND STORAGE DATA
    // =====================================

    async function loadDashboardData() {
        try {
            const data = await apiRequest("/files");

            if (!data.success) {
                throw new Error("Unable to retrieve file information.");
            }

            const files = data.files || [];
            const storage = data.storage;

            // Only completed files count as successfully stored files.
            const completedFiles = files.filter(
                file => file.upload_status === "completed"
            );

            // Total files
            const totalFiles = document.getElementById("totalFiles");

            if (totalFiles) {
                totalFiles.textContent = completedFiles.length;
            }

            // Total replicas
            const totalReplicas = document.getElementById("totalReplicas");

            if (totalReplicas) {
                const replicaCount = completedFiles.reduce(
                    (total, file) =>
                        total + Number(file.replica_count || 0),
                    0
                );

                totalReplicas.textContent = replicaCount;
            }

            if (!storage) {
                throw new Error("Storage usage information is missing.");
            }

            const usedBytes = Number(storage.usedBytes) || 0;
            const quotaBytes = Number(storage.quotaBytes) || 0;
            const availableBytes = Number(storage.availableBytes) || 0;

            const percentage = Math.min(
                100,
                Math.max(0, Number(storage.usagePercent) || 0)
            );

            // Total storage card
            const totalStorage =
                document.getElementById("totalStorage");

            if (totalStorage) {
                totalStorage.textContent = formatFileSize(quotaBytes);
            }

            // Storage chart percentage
            const storagePercentage =
                document.getElementById("storagePercentage");

            if (storagePercentage) {
                storagePercentage.textContent =
                    percentage > 0 && percentage < 0.1
                        ? "<0.1%"
                        : `${percentage.toFixed(1)}%`;
            }

            // Storage donut chart
            const storageChart =
                document.getElementById("storageChart");

            if (storageChart) {
                storageChart.style.background = `
                    conic-gradient(
                        #426ef1 ${percentage}%,
                        #334155 ${percentage}% 100%
                    )
                `;
            }

            // Storage details
            const usedStorage =
                document.getElementById("usedStorage");

            const freeStorage =
                document.getElementById("freeStorage");

            const availableStorage =
                document.getElementById("availableStorage");

            if (usedStorage) {
                usedStorage.textContent = formatFileSize(usedBytes);
            }

            if (freeStorage) {
                freeStorage.textContent =
                    formatFileSize(availableBytes);
            }

            if (availableStorage) {
                availableStorage.textContent =
                    formatFileSize(quotaBytes);
            }

            // Recent files
            renderRecentFiles(completedFiles);

        } catch (error) {
            console.error("Dashboard data error:", error);
        }
    }

    // =====================================
    // 5. RECENT FILES
    // =====================================

    function renderRecentFiles(files) {
        const recentFiles =
            document.getElementById("recentFiles");

        if (!recentFiles) return;

        recentFiles.replaceChildren();

        const latestFiles = [...files]
            .sort((a, b) =>
                new Date(b.created_at) - new Date(a.created_at)
            )
            .slice(0, 5);

        if (latestFiles.length === 0) {
            const row = document.createElement("tr");
            const cell = document.createElement("td");

            cell.colSpan = 4;
            cell.className = "empty-state";
            cell.textContent = "Your recent files will appear here.";

            row.appendChild(cell);
            recentFiles.appendChild(row);

            return;
        }

        latestFiles.forEach(file => {
            const row = document.createElement("tr");

            const nameCell = document.createElement("td");
            nameCell.textContent = file.original_name;

            const sizeCell = document.createElement("td");
            sizeCell.textContent =
                formatFileSize(Number(file.file_size));

            const statusCell = document.createElement("td");
            statusCell.textContent = file.upload_status;

            const dateCell = document.createElement("td");
            dateCell.textContent = file.created_at
                ? new Date(file.created_at).toLocaleDateString()
                : "—";

            row.append(
                nameCell,
                sizeCell,
                statusCell,
                dateCell
            );

            recentFiles.appendChild(row);
        });
    }


    // =====================================
    // 6. SYSTEM ACTIVITY
    // =====================================

    async function loadSystemActivity() {
        const activityContainer =
            document.getElementById("systemActivity");

        if (!activityContainer) return;

        try {
            const data = await apiRequest("/activity");

            if (!data.success || !Array.isArray(data.activities)) {
                throw new Error("Invalid activity response.");
            }

            activityContainer.replaceChildren();

            if (data.activities.length === 0) {
                const empty = document.createElement("div");
                empty.className = "empty-state";
                empty.textContent = "No recent activity yet.";
                activityContainer.appendChild(empty);
                return;
            }

            data.activities.forEach(activity => {
                const item = document.createElement("div");
                item.className = "activity-item";

                const icon = document.createElement("div");
                icon.className = "activity-icon";

                const type = activity.activity_type || "";

                if (type === "file_uploaded") {
                    icon.textContent = "↑";
                    icon.style.color = "#16a34a";
                    icon.style.background = "rgba(22,163,74,0.12)";
                } else if (type === "file_downloaded") {
                    icon.textContent = "↓";
                    icon.style.color = "#426ef1";
                    icon.style.background = "rgba(66,110,241,0.12)";
                } else if (type === "file_deleted") {
                    icon.textContent = "×";
                    icon.style.color = "#ef4444";
                    icon.style.background = "rgba(239,68,68,0.12)";
                } else {
                    icon.textContent = "•";
                }

                const details = document.createElement("div");
                details.className = "activity-details";

                const description = document.createElement("strong");
                description.textContent = activity.description;

                const time = document.createElement("small");
                time.textContent = activity.created_at
                    ? new Date(activity.created_at).toLocaleString()
                    : "Time unavailable";

                details.append(description, time);
                item.append(icon, details);
                activityContainer.appendChild(item);
            });

        } catch (error) {
            console.error("Activity loading error:", error);

            activityContainer.replaceChildren();

            const message = document.createElement("div");
            message.className = "empty-state";
            message.textContent = "Unable to load recent activity.";

            activityContainer.appendChild(message);
        }
    }


    // =====================================
    // 6. INITIAL LOAD AND AUTO REFRESH
    // =====================================

    async function refreshDashboard() {
    await Promise.allSettled([
        loadNodeStatus(),
        loadDashboardData(),
        loadSystemActivity()
    ]);
}

    refreshDashboard();

    // Refresh dashboard data every 10 seconds.
    setInterval(refreshDashboard, 10000);

});
