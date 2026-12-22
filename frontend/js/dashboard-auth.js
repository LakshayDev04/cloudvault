
document.addEventListener("DOMContentLoaded", async () => {
    // Verify the current CloudVault session
    const user = await requireAuthentication();

    if (!user) return;

    // Profile elements
    const userInfo = document.querySelector(".user-info strong");
    const userEmail = document.querySelector(".user-info small");

    const sidebarAvatar = document.querySelector(".user-avatar");
    const profileAvatar = document.getElementById("profileAvatar");

    const profileName = document.getElementById("profileDisplayName");
    const dropdownName = document.getElementById("dropdownUserName");
    const dropdownEmail = document.getElementById("dropdownUserEmail");

    // Get user's initials
    const initials = user.name
        .trim()
        .split(/\s+/)
        .map(part => part[0])
        .join("")
        .substring(0, 2)
        .toUpperCase();

    // Display user information
    if (userInfo) userInfo.textContent = user.name;
    if (userEmail) userEmail.textContent = user.email;

    if (sidebarAvatar) sidebarAvatar.textContent = initials;
    if (profileAvatar) profileAvatar.textContent = initials;

    if (profileName) profileName.textContent = user.name;
    if (dropdownName) dropdownName.textContent = user.name;
    if (dropdownEmail) dropdownEmail.textContent = user.email;

    // Profile dropdown
    const profileButton = document.getElementById("profileMenuButton");
    const profileDropdown = document.getElementById("profileDropdown");

    const closeDropdown = () => {
        profileDropdown.hidden = true;
        profileButton.setAttribute("aria-expanded", "false");
    };

    profileButton.addEventListener("click", (event) => {
        event.stopPropagation();

        const isOpening = profileDropdown.hidden;

        profileDropdown.hidden = !isOpening;
        profileButton.setAttribute(
            "aria-expanded",
            String(isOpening)
        );
    });

    // Close dropdown when clicking outside
    document.addEventListener("click", (event) => {
        if (
            !profileDropdown.contains(event.target) &&
            !profileButton.contains(event.target)
        ) {
            closeDropdown();
        }
    });

    // Close dropdown using Escape
    document.addEventListener("keydown", (event) => {
        if (event.key === "Escape") {
            closeDropdown();
            profileButton.focus();
        }
    });

    // Logout function
    const logout = () => {
        const confirmed = window.confirm(
            "Are you sure you want to log out of CloudVault?"
        );

        if (!confirmed) return;

        sessionStorage.removeItem("cloudvault-token");
        sessionStorage.removeItem("cloudvault-user");

        window.location.replace("login.html");
    };

    // Connect both logout buttons
    const sidebarLogout = document.getElementById("logoutButton");
    const dropdownLogout = document.getElementById("dropdownLogoutButton");

    if (sidebarLogout) {
        sidebarLogout.addEventListener("click", logout);
    }

    if (dropdownLogout) {
        dropdownLogout.addEventListener("click", logout);
    }

    // Account details are already displayed in the dropdown.
    const accountButton = document.getElementById("dropdownAccountButton");

    if (accountButton) {
        accountButton.addEventListener("click", () => {
            dropdownEmail.scrollIntoView({
                behavior: "smooth",
                block: "nearest"
            });
        });
    }
});
