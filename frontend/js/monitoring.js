
document.addEventListener("DOMContentLoaded", async () => {
    const $ = (id) => document.getElementById(id);

    const refreshButton = $("monitoringRefresh");
    const distributionContainer = $("replicaDistribution");
    const activityContainer = $("monitoringActivity");

    let refreshTimer = null;

    // -----------------------------
    // Theme management
    // -----------------------------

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

    // -----------------------------
    // Authentication
    // -----------------------------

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

    // -----------------------------
    // Helpers
    // -----------------------------

    const setText = (id, value) => {
        $(id).textContent = value ?? "—";
    };

    const formatNumber = (value) => {
        const number = Number(value);
        return Number.isFinite(number)
            ? number.toLocaleString("en-IN")
            : "0";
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

    // -----------------------------
    // Infrastructure health
    // -----------------------------

    const renderInfrastructure = (data) => {
        const summary = data.summary || {};
        const nodes = Array.isArray(data.nodes) ? data.nodes : [];

        const totalNodes = Number(summary.total_nodes || 0);
        const onlineNodes = Number(summary.online_nodes || 0);
        const offlineNodes = Number(summary.offline_nodes || 0);
        const totalReplicas = Number(summary.total_replicas || 0);

        setText("monitorTotalNodes", formatNumber(totalNodes));
        setText("monitorOnlineNodes", formatNumber(onlineNodes));
        setText("monitorOfflineNodes", formatNumber(offlineNodes));
        setText("monitorTotalReplicas", formatNumber(totalReplicas));

        const badge = $("systemHealthBadge");

        badge.className = "system-health-badge";

        if (totalNodes === 0 || onlineNodes === 0) {
            badge.textContent = "Critical";
            badge.classList.add("health-critical");
        } else if (offlineNodes > 0 || onlineNodes < totalNodes) {
            badge.textContent = "Degraded";
            badge.classList.add("health-degraded");
        } else {
            badge.textContent = "Operational";
            badge.classList.add("health-operational");
        }

        renderDistribution(nodes);
    };

    // -----------------------------
    // Replica distribution
    // -----------------------------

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

    // -----------------------------
    // File replica health
    // -----------------------------

    const loadReplicaHealth = async () => {
        const data = await apiRequest("/replicas/health");

        if (!data.success || !data.summary) {
            throw new Error("Replica health data is unavailable.");
        }

        const summary = data.summary;

        setText(
            "monitorHealthyFiles",
            formatNumber(summary.healthy_files)
        );

        setText(
            "monitorDegradedFiles",
            formatNumber(summary.degraded_files)
        );

        setText(
            "monitorUnavailableFiles",
            formatNumber(summary.unavailable_files)
        );
    };

    // -----------------------------
    // Recent activity
    // -----------------------------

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

    // -----------------------------
    // Main refresh
    // -----------------------------

    const refreshMonitoring = async () => {
        refreshButton.disabled = true;
        refreshButton.textContent = "↻ Refreshing...";

        const results = await Promise.allSettled([
            apiRequest("/nodes/stats"),
            loadReplicaHealth(),
            loadActivity()
        ]);

        const nodeResult = results[0];

        if (nodeResult.status === "fulfilled") {
            if (nodeResult.value.success) {
                renderInfrastructure(nodeResult.value);
            } else {
                $("systemHealthBadge").textContent = "Unavailable";
                $("systemHealthBadge").className =
                    "system-health-badge health-critical";
            }
        } else {
            console.error("Infrastructure monitoring error:", nodeResult.reason);

            $("systemHealthBadge").textContent = "Unavailable";
            $("systemHealthBadge").className =
                "system-health-badge health-critical";
        }

        if (results[1].status === "rejected") {
            console.error("Replica health error:", results[1].reason);

            setText("monitorHealthyFiles", "—");
            setText("monitorDegradedFiles", "—");
            setText("monitorUnavailableFiles", "—");
        }

        if (results[2].status === "rejected") {
            console.error("Activity loading error:", results[2].reason);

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

    // -----------------------------
    // Initialize
    // -----------------------------

    refreshButton.addEventListener("click", refreshMonitoring);

    await refreshMonitoring();

    // Automatically refresh every 10 seconds.
    refreshTimer = setInterval(refreshMonitoring, 10000);

    window.addEventListener("beforeunload", () => {
        if (refreshTimer) clearInterval(refreshTimer);
    });
});
