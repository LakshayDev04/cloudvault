
document.addEventListener("DOMContentLoaded", async () => {
    const $ = (id) => document.getElementById(id);

    const nodeCards = $("nodeCards");
    const nodeTable = $("nodeDetailsTable");
    const refreshButton = $("refreshNodes");

    let refreshTimer = null;

    // -----------------------------
    // Theme management
    // -----------------------------

    const applyTheme = () => {
        const theme = localStorage.getItem("cloudvault-theme");
        document.body.classList.toggle("dark", theme === "dark");

        const toggle = $("nodesThemeToggle");
        if (toggle) {
            toggle.textContent = theme === "dark" ? "☾" : "☼";
        }
    };

    applyTheme();

    $("nodesThemeToggle")?.addEventListener("click", () => {
        const isDark = document.body.classList.toggle("dark");
        localStorage.setItem("cloudvault-theme", isDark ? "dark" : "light");
        applyTheme();
    });

    // -----------------------------
    // Authentication and user info
    // -----------------------------

    const user = await requireAuthentication();
    if (!user) return;

    const userName =
        user.name ||
        user.full_name ||
        user.email?.split("@")[0] ||
        "CloudVault User";

    $("nodePageUser").textContent = userName;

    const avatar = document.querySelector(".user-avatar");
    if (avatar) {
        avatar.textContent = userName.charAt(0).toUpperCase();
    }

    $("nodesLogoutButton")?.addEventListener("click", () => {
        sessionStorage.removeItem("cloudvault-token");
        sessionStorage.removeItem("cloudvault-user");
        window.location.replace("login.html");
    });

    // -----------------------------
    // Formatting helpers
    // -----------------------------

    const formatBytes = (bytes) => {
        const value = Number(bytes);

        if (!Number.isFinite(value) || value < 0) return "—";
        if (value === 0) return "0 Bytes";

        const units = ["Bytes", "KB", "MB", "GB", "TB"];
        const index = Math.min(
            Math.floor(Math.log(value) / Math.log(1024)),
            units.length - 1
        );

        return `${(value / Math.pow(1024, index)).toFixed(2)} ${units[index]}`;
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
            createElement("div", "nodes-message", message)
        );
    };

    const setText = (id, value) => {
        const element = $(id);
        if (element) element.textContent = value ?? "—";
    };

    // -----------------------------
    // Node status badge
    // -----------------------------

    const createStatusBadge = (status) => {
        const normalized = String(status || "unknown").toLowerCase();

        const badge = createElement(
            "span",
            `node-status-badge status-${normalized}`,
            normalized
        );

        return badge;
    };

    // -----------------------------
    // Render individual node cards
    // -----------------------------

    const renderNodeCards = (nodes) => {
        nodeCards.replaceChildren();

        if (!nodes.length) {
            showMessage(nodeCards, "No storage nodes are registered.");
            return;
        }

        nodes.forEach((node) => {
            const card = createElement("article", "managed-node-card");

            const header = createElement("div", "managed-node-header");
            const identity = createElement("div", "managed-node-identity");

            identity.append(
                createElement("div", "node-icon", "▣")
            );

            const nameBlock = createElement("div");
            nameBlock.append(
                createElement("h3", "", node.node_name || "Storage Node"),
                createElement(
                    "p",
                    "",
                    `Port ${node.port ?? "—"}`
                )
            );

            identity.append(nameBlock);
            header.append(identity, createStatusBadge(node.status));
            card.append(header);

            const metrics = createElement("div", "node-metrics");

            const metricData = [
                ["Total Chunks", formatNumber(node.total_chunks)],
                ["Total Replicas", formatNumber(node.total_replicas)],
                ["Available Replicas", formatNumber(node.available_replicas)],
                ["Failed Replicas", formatNumber(node.failed_replicas)]
            ];

            metricData.forEach(([label, value]) => {
                const metric = createElement("div", "node-metric");
                metric.append(
                    createElement("span", "", label),
                    createElement("strong", "", value)
                );
                metrics.append(metric);
            });

            card.append(metrics);

            const capacity = createElement("div", "node-capacity");
            const totalCapacity = Number(node.total_capacity || 0);
            const usedBytes = Number(node.calculated_used_bytes || 0);

            if (totalCapacity > 0) {
                const percentage = Math.min(
                    100,
                    Math.max(0, (usedBytes / totalCapacity) * 100)
                );

                const capacityHeading = createElement(
                    "div",
                    "node-capacity-heading"
                );

                capacityHeading.append(
                    createElement("span", "", "Storage utilization"),
                    createElement(
                        "strong",
                        "",
                        `${percentage.toFixed(1)}%`
                    )
                );

                const track = createElement("div", "capacity-track");
                const fill = createElement("div", "capacity-fill");

                fill.style.width = `${percentage}%`;

                if (percentage >= 90) {
                    fill.classList.add("critical-usage");
                } else if (percentage >= 75) {
                    fill.classList.add("high-usage");
                }

                track.append(fill);

                const details = createElement(
                    "div",
                    "node-capacity-heading"
                );

                details.style.marginTop = "10px";
                details.append(
                    createElement("span", "", `Used: ${formatBytes(usedBytes)}`),
                    createElement("span", "", `Capacity: ${formatBytes(totalCapacity)}`)
                );

                capacity.append(capacityHeading, track, details);
            } else {
                capacity.append(
                    createElement(
                        "div",
                        "capacity-unconfigured",
                        `Capacity not configured · Calculated usage: ${formatBytes(usedBytes)}`
                    )
                );
            }

            card.append(capacity);
            nodeCards.append(card);
        });
    };

    // -----------------------------
    // Render node details table
    // -----------------------------

    const renderNodeTable = (nodes) => {
        nodeTable.replaceChildren();

        if (!nodes.length) {
            const row = document.createElement("tr");
            const cell = createElement(
                "td",
                "empty-state",
                "No node information available."
            );
            cell.colSpan = 7;
            row.append(cell);
            nodeTable.append(row);
            return;
        }

        nodes.forEach((node) => {
            const row = document.createElement("tr");

            const values = [
                node.node_name || "—",
                node.port ?? "—",
                node.status || "unknown",
                formatNumber(node.total_chunks),
                formatNumber(node.total_replicas),
                formatBytes(node.calculated_used_bytes),
                Number(node.total_capacity) > 0
                    ? formatBytes(node.total_capacity)
                    : "Not configured"
            ];

            values.forEach((value, index) => {
                const cell = createElement("td", "", String(value));

                if (index === 2) {
                    cell.replaceChildren(createStatusBadge(value));
                }

                row.append(cell);
            });

            nodeTable.append(row);
        });
    };

    // -----------------------------
    // Load replica health
    // -----------------------------

    const loadReplicaHealth = async () => {
        const data = await apiRequest("/replicas/health");

        if (!data.success || !data.summary) {
            throw new Error("Replica health information is unavailable.");
        }

        setText("healthyFiles", formatNumber(data.summary.healthy_files));
        setText("degradedFiles", formatNumber(data.summary.degraded_files));
        setText("unavailableFiles", formatNumber(data.summary.unavailable_files));
    };

    // -----------------------------
    // Load node statistics
    // -----------------------------

    const loadNodeStatistics = async () => {
        const data = await apiRequest("/nodes/stats");

        if (!data.success) {
            throw new Error("Unable to retrieve node statistics.");
        }

        const summary = data.summary || {};
        const nodes = Array.isArray(data.nodes) ? data.nodes : [];

        setText("statTotalNodes", formatNumber(summary.total_nodes));
        setText("statOnlineNodes", formatNumber(summary.online_nodes));
        setText("statOfflineNodes", formatNumber(summary.offline_nodes));
        setText("statTotalReplicas", formatNumber(summary.total_replicas));

        renderNodeCards(nodes);
        renderNodeTable(nodes);
    };

    // -----------------------------
    // Refresh all dashboard data
    // -----------------------------

    const refreshNodes = async () => {
        refreshButton.disabled = true;
        refreshButton.textContent = "↻ Refreshing...";

        try {
            const results = await Promise.allSettled([
                loadNodeStatistics(),
                loadReplicaHealth()
            ]);

            const nodeResult = results[0];
            const replicaResult = results[1];

            if (nodeResult.status === "rejected") {
                console.error("Node statistics error:", nodeResult.reason);
                showMessage(nodeCards, "Unable to load storage nodes. Please retry.");
                nodeTable.replaceChildren();

                const row = document.createElement("tr");
                const cell = createElement(
                    "td",
                    "empty-state",
                    "Node information could not be loaded."
                );
                cell.colSpan = 7;
                row.append(cell);
                nodeTable.append(row);
            }

            if (replicaResult.status === "rejected") {
                console.error("Replica health error:", replicaResult.reason);
                setText("healthyFiles", "—");
                setText("degradedFiles", "—");
                setText("unavailableFiles", "—");
            }

            setText(
                "nodesLastUpdated",
                `Last updated: ${new Date().toLocaleTimeString()}`
            );
        } catch (error) {
            console.error("Storage node refresh error:", error);
        } finally {
            refreshButton.disabled = false;
            refreshButton.textContent = "↻ Refresh";
        }
    };

    refreshButton.addEventListener("click", refreshNodes);

    await refreshNodes();

    // Refresh every 10 seconds.
    refreshTimer = setInterval(refreshNodes, 10000);

    window.addEventListener("beforeunload", () => {
        if (refreshTimer) clearInterval(refreshTimer);
    });
});
