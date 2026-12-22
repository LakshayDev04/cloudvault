
document.addEventListener("DOMContentLoaded", async () => {

    // Verify authentication and retrieve the real user profile
    const user = await requireAuthentication();

    if (!user) return;

    // Helper to safely display account information
    const setText = (id, value) => {
        const element = document.getElementById(id);

        if (element) {
            element.textContent = value ?? "Not available";
        }
    };

    // Generate user initials
    const initials = (user.name || "User")
        .trim()
        .split(/\s+/)
        .map(part => part[0])
        .join("")
        .substring(0, 2)
        .toUpperCase();

    // Display profile information
    setText("sidebarName", user.name);
    setText("headerName", user.name);
    setText("accountName", user.name);
    setText("accountEmail", user.email);

    setText("fieldName", user.name);
    setText("fieldEmail", user.email);
    setText("fieldUserId", user.user_id);

    // Format account creation date
    const createdDate = user.created_at
        ? new Date(user.created_at).toLocaleString(undefined, {
            day: "numeric",
            month: "long",
            year: "numeric"
        })
        : "Not available";

    setText("fieldCreated", createdDate);
    setText("fieldAuthMethod", user.auth_method);

    // Update all avatars
    setText("sidebarAvatar", initials);
    setText("headerAvatar", initials);
    setText("largeAvatar", initials);

    // Logout functionality
    const logout = () => {
        const confirmed = window.confirm(
            "Are you sure you want to log out of CloudVault?"
        );

        if (!confirmed) return;

        sessionStorage.removeItem("cloudvault-token");
        sessionStorage.removeItem("cloudvault-user");

        window.location.replace("login.html");
    };

    document
        .getElementById("logoutButton")
        ?.addEventListener("click", logout);

    document
        .getElementById("accountLogoutButton")
        ?.addEventListener("click", logout);

    // Theme management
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

});
