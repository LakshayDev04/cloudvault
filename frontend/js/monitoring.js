
document.addEventListener("DOMContentLoaded", async () => {
    const $ = (id) => document.getElementById(id);

    const refreshButton = $("monitoringRefresh");
    const distributionContainer = $("replicaDistribution");
    const activityContainer = $("monitoringActivity");

    let refreshTimer = null;

    // Theme management
    const applyTheme = () => {
        const theme = localStorage.getItem("cloudvault-theme");
        document.body.classList.toggle("dark", theme === "dark");
        $("monitoringThemeToggle").textContent =
            theme === "dark" ? "☾" : "☼";
    };

    applyTheme();

    $("monitoringThemeToggle").addEventListener("click", () => {
        const isDark = document.body.classList.toggle("dark");

        localStorage.setItem(
            "cloudvault-theme",
            isDark ? "dark" : "light"
        );

        applyTheme();
    });

    // Authentication
    const user = await requireAuthentication();
    if (!user) return;

    const userName =
        user.name ||
        user.full_name ||
        user.email?.split("@")[0] ||
        "CloudVault User";

    $("monitoringUser").textContent = userName;

    const avatar = document.querySelector(".user-avatar");
    if (avatar) {
        avatar.textContent = userName.charAt(0).toUpperCase();
    }

    $("monitoringLogout").addEventListener("click", () => {
        sessionStorage.removeItem("cloudvault-token");
        sessionStorage.removeItem("cloudvault-user");
        window.location.replace("login.html");
    });

    // Helpers
    const setText = (id, value) => {
        const element = $(id);
        if (element) element.textContent = value ?? "—";
    };

    const formatNumber = (value) => {
        const number = Number(value);
        return Number.isFinite(number)
            ? number.toLocaleString("en-IN")
            : "0";
    };

    const formatBytes = (bytes) => {
        const value = Number(bytes);

        if (!Number.isFinite(value) || value <= 0) {
            return "0 Bytes";
        }

        const units = ["Bytes", "KB", "MB", "GB", "TB"];
        const index = Math.min(
            Math.floor(Math.log(value) / Math.log(1024)),
            units.length - 1
        );

        return `${(value / Math.pow(1024, index)).toFixed(2)} ${units[index]}`;
    };

    const createElement = (tag, className, text) => {
        const element = document.createElement(tag);

        if (className) element.className = className;
        if (text !== undefined) element.textContent = text;

        return element;
    };

    const showMessage = (container, message) => {
        container.replaceChildren(
            createElement("div", "monitoring-message", message)
        );
    };

    const setHealthBadge = (text, className) => {
        const badge = $("systemHealthBadge");
        badge.className = `system-health-badge ${className}`;
        badge.textContent = text;
    };

    // Change metric labels according to storage mode
    const setMetricLabels = (labels) => {
        const grid = document.querySelector(".system-status-grid");
        if (!grid) return;

        grid.querySelectorAll("span").forEach((element, index) => {
            if (labels[index]) element.textContent = labels[index];
        });
    };

    const setReliabilityLabels = (labels) => {
        document.querySelectorAll(".monitoring-stat-card").forEach(
            (card, index) => {
                const span = card.querySelector("span");
                const small = card.querySelector("small");

                if (span && labels[index]) {
                    span.textContent = labels[index].title;
                }

                if (small && labels[index]) {
                    small.textContent = labels[index].description;
                }
            }
        );
    };

    // Local-mode distribution
    const renderDistribution = (nodes) => {
        distributionContainer.replaceChildren();

        if (!nodes.length) {
            showMessage(
                distributionContainer,
                "No storage node distribution data is available."
            );
            return;
        }

        const totalReplicas = nodes.reduce(
            (total, node) => total + Number(node.total_replicas || 0),
            0
        );

        nodes.forEach((node) => {
            const count = Number(node.total_replicas || 0);

            const percentage = totalReplicas > 0
                ? (count / totalReplicas) * 100
                : 0;

            const item = createElement("div", "distribution-item");
            const heading = createElement("div", "distribution-heading");

            heading.append(
                createElement(
                    "span",
                    "distribution-node",
                    node.node_name || "Storage Node"
                ),
                createElement(
                    "span",
                    "distribution-count",
                    `${formatNumber(count)} replicas · ${percentage.toFixed(1)}%`
                )
            );

            const track = createElement("div", "distribution-track");
            const fill = createElement("div", "distribution-fill");

            fill.style.width = `${percentage}%`;

            track.append(fill);
            item.append(heading, track);
            distributionContainer.append(item);
        });
    };

   // Local-mode monitoring
const renderLocalInfrastructure = (data) => {
    const summary = data.summary || {};

    const reliabilityHeading = document.querySelector(
        ".monitoring-section-heading p"
    );

    if (reliabilityHeading) {
        reliabilityHeading.textContent =
            "Health and availability of stored file replicas.";
    }

    const nodes = Array.isArray(data.nodes) ? data.nodes : [];

        const totalNodes = Number(summary.total_nodes || 0);
        const onlineNodes = Number(summary.online_nodes || 0);
        const offlineNodes = Number(summary.offline_nodes || 0);
        const totalReplicas = Number(summary.total_replicas || 0);

        setMetricLabels([
            "Online Nodes",
            "Offline Nodes",
            "Total Nodes",
            "Total Replicas"
        ]);

        setReliabilityLabels([
            {
                title: "Healthy Files",
                description: "All required replicas available"
            },
            {
                title: "Degraded Files",
                description: "Reduced replica availability"
            },
            {
                title: "Unavailable Files",
                description: "No healthy replica for at least one chunk"
            }
        ]);

        setText("monitorTotalNodes", formatNumber(totalNodes));
        setText("monitorOnlineNodes", formatNumber(onlineNodes));
        setText("monitorOfflineNodes", formatNumber(offlineNodes));
        setText("monitorTotalReplicas", formatNumber(totalReplicas));

        const badge = $("systemHealthBadge");

        if (totalNodes === 0 || onlineNodes === 0) {
            setHealthBadge("Critical", "health-critical");
        } else if (offlineNodes > 0 || onlineNodes < totalNodes) {
            setHealthBadge("Degraded", "health-degraded");
        } else {
            setHealthBadge("Operational", "health-operational");
        }

        const panelHeading = document.querySelector(
            ".monitoring-panel .panel-heading h2"
        );

        if (panelHeading) panelHeading.textContent = "Replica Distribution";

        const panelDescription = document.querySelector(
            ".monitoring-panel .panel-heading p"
        );

        if (panelDescription) {
            panelDescription.textContent =
                "How replicas are distributed across storage nodes.";
        }

        renderDistribution(nodes);
    };

    // Neon cloud-storage monitoring
    const renderNeonInfrastructure = (data) => {
        const summary = data.summary || {};
        const reliabilityHeading = document.querySelector(
    ".monitoring-section-heading p"
);

if (reliabilityHeading) {
    reliabilityHeading.textContent =
        "Cloud object availability and storage utilization.";
}

        const totalFiles = Number(summary.total_files || 0);
        const totalChunks = Number(summary.total_chunks || 0);
        const availableObjects = Number(summary.available_objects || 0);
        const pendingObjects = Number(summary.pending_objects || 0);
        const failedObjects = Number(summary.failed_objects || 0);

        const usedBytes = Number(summary.used_bytes || 0);
        const quotaBytes = Number(summary.quota_bytes || 0);
        const usagePercent = Number(summary.usage_percent || 0);

        setMetricLabels([
            "Available Objects",
            "Pending Objects",
            "Stored Files",
            "Stored Chunks"
        ]);

        setReliabilityLabels([
            {
                title: "Storage Used",
                description: "Actual bytes in available cloud objects"
            },
            {
                title: "Failed Objects",
                description: "Cloud objects marked as failed"
            },
            {
                title: "Storage Quota",
                description: "Used percentage of your storage quota"
            }
        ]);

        setText("monitorOnlineNodes", formatNumber(availableObjects));
        setText("monitorOfflineNodes", formatNumber(pendingObjects));
        setText("monitorTotalNodes", formatNumber(totalFiles));
        setText("monitorTotalReplicas", formatNumber(totalChunks));

        setText("monitorHealthyFiles", formatBytes(usedBytes));
        setText("monitorDegradedFiles", formatNumber(failedObjects));
        setText("monitorUnavailableFiles", `${usagePercent.toFixed(2)}%`);

        if (failedObjects > 0 || pendingObjects > 0) {
         setHealthBadge("Degraded",      "health-degraded");
        } else {
        setHealthBadge("No Reported Issues",    "health-operational");
        }

        const panelHeading = document.querySelector(
            ".monitoring-panel .panel-heading h2"
        );

        if (panelHeading) {
            panelHeading.textContent = "Cloud Storage Overview";
        }

        const panelDescription = document.querySelector(
            ".monitoring-panel .panel-heading p"
        );

        if (panelDescription) {
            panelDescription.textContent =
                `${data.provider || "Neon Object Storage"} · ` +
                `Bucket: ${data.bucket || "Configured"}`;
        }

        distributionContainer.replaceChildren();

        const details = [
            {
                label: "Available Objects",
                count: availableObjects,
                percentage: availableObjects + pendingObjects + failedObjects > 0
                    ? availableObjects /
                      (availableObjects + pendingObjects + failedObjects) * 100
                    : 0
            },
            {
                label: "Pending Objects",
                count: pendingObjects,
                percentage: availableObjects + pendingObjects + failedObjects > 0
                    ? pendingObjects /
                      (availableObjects + pendingObjects + failedObjects) * 100
                    : 0
            },
            {
                label: "Failed Objects",
                count: failedObjects,
                percentage: availableObjects + pendingObjects + failedObjects > 0
                    ? failedObjects /
                      (availableObjects + pendingObjects + failedObjects) * 100
                    : 0
            }
        ];

        details.forEach((detail) => {
            const item = createElement("div", "distribution-item");
            const heading = createElement("div", "distribution-heading");

            heading.append(
                createElement("span", "distribution-node", detail.label),
                createElement(
                    "span",
                    "distribution-count",
                    `${formatNumber(detail.count)} · ${detail.percentage.toFixed(1)}%`
                )
            );

            const track = createElement("div", "distribution-track");
            const fill = createElement("div", "distribution-fill");

            fill.style.width = `${detail.percentage}%`;

            track.append(fill);
            item.append(heading, track);
            distributionContainer.append(item);
        });

        if (totalFiles === 0) {
            showMessage(
                distributionContainer,
                "No files have been stored in your cloud account yet."
            );
        }

        if (quotaBytes > 0) {
            const quotaNote = createElement(
                "div",
                "monitoring-message",
                `Storage used: ${formatBytes(usedBytes)} of ${formatBytes(quotaBytes)}`
            );

            distributionContainer.append(quotaNote);
        }
    };

    // Replica health (local mode only)
    const loadReplicaHealth = async () => {
        const data = await apiRequest("/replicas/health");

        if (!data.success || !data.summary) {
            throw new Error("Replica health data is unavailable.");
        }

        const summary = data.summary;

        setText("monitorHealthyFiles", formatNumber(summary.healthy_files));
        setText("monitorDegradedFiles", formatNumber(summary.degraded_files));
        setText("monitorUnavailableFiles", formatNumber(summary.unavailable_files));
    };

    // Recent activity
    const getActivityIcon = (type) => {
        const icons = {
            file_uploaded: "↑",
            file_downloaded: "↓",
            file_deleted: "×"
        };

        return icons[type] || "•";
    };

    const formatActivityDate = (dateValue) => {
        const date = new Date(dateValue);

        if (Number.isNaN(date.getTime())) {
            return "Date unavailable";
        }

        return date.toLocaleString();
    };

    const loadActivity = async () => {
        const data = await apiRequest("/activity");

        if (!data.success) {
            throw new Error("Activity data is unavailable.");
        }

        const activities = Array.isArray(data.activities)
            ? data.activities
            : [];

        activityContainer.replaceChildren();

        if (!activities.length) {
            showMessage(activityContainer, "No recent system activity.");
            return;
        }

        activities.forEach((activity) => {
            const item = createElement(
                "div",
                "monitoring-activity-item"
            );

            const icon = createElement(
                "div",
                "monitoring-activity-icon",
                getActivityIcon(activity.activity_type)
            );

            const details = createElement(
                "div",
                "monitoring-activity-details"
            );

            details.append(
                createElement(
                    "p",
                    "",
                    activity.description || "System activity recorded"
                ),
                createElement(
                    "small",
                    "",
                    formatActivityDate(activity.created_at)
                )
            );

            item.append(icon, details);
            activityContainer.append(item);
        });
    };

    // Main refresh
    const refreshMonitoring = async () => {
        refreshButton.disabled = true;
        refreshButton.textContent = "↻ Refreshing...";

        try {
            const nodeData = await apiRequest("/nodes/stats");

            if (!nodeData.success) {
                throw new Error("Infrastructure statistics unavailable.");
            }

            if (nodeData.mode === "neon") {
                renderNeonInfrastructure(nodeData);
            } else {
                renderLocalInfrastructure(nodeData);

                try {
                    await loadReplicaHealth();
                } catch (error) {
                    console.error("Replica health error:", error);

                    setText("monitorHealthyFiles", "—");
                    setText("monitorDegradedFiles", "—");
                    setText("monitorUnavailableFiles", "—");
                }
            }
        } catch (error) {
            console.error("Infrastructure monitoring error:", error);

            setHealthBadge("Unavailable", "health-critical");
        }

        try {
            await loadActivity();
        } catch (error) {
            console.error("Activity loading error:", error);

            showMessage(
                activityContainer,
                "Unable to load recent activity."
            );
        }

        setText(
            "monitoringLastUpdated",
            `Last updated: ${new Date().toLocaleTimeString()}`
        );

        refreshButton.disabled = false;
        refreshButton.textContent = "↻ Refresh";
    };

    // Initialize
    refreshButton.addEventListener("click", refreshMonitoring);

    await refreshMonitoring();

    refreshTimer = setInterval(refreshMonitoring, 10000);

    window.addEventListener("beforeunload", () => {
        if (refreshTimer) clearInterval(refreshTimer);
    });
});
