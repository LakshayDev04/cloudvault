
const API_BASE_URL = "https://cloudvault-ekg9.onrender.com/api";
const GOOGLE_CLIENT_ID =
    "238863805040-t2hs1u7sa42ppvd0kon4rv82kmv4pk00.apps.googleusercontent.com";

const getAuthToken = () => {
    return sessionStorage.getItem("cloudvault-token");
};

const apiRequest = async (endpoint, options = {}) => {
    const headers = {
        ...(options.headers || {}),
    };

    if (getAuthToken()) {
        headers.Authorization = `Bearer ${getAuthToken()}`;
    }

    if (options.body && !(options.body instanceof FormData)) {
        headers["Content-Type"] = "application/json";
    }

    const response = await fetch(`${API_BASE_URL}${endpoint}`, {
        ...options,
        headers,
    });

    const data = await response.json();

    if (!response.ok) {
        throw new Error(data.message || "API request failed.");
    }

    return data;
};

// Verify existing login before showing dashboard
const requireAuthentication = async () => {
    const token = getAuthToken();

    if (!token) {
        window.location.replace("login.html");
        return null;
    }

    try {
        const data = await apiRequest("/auth/me");
        return data.user;
    } catch (error) {
        sessionStorage.removeItem("cloudvault-token");
        sessionStorage.removeItem("cloudvault-user");

        window.location.replace("login.html");
        return null;
    }
};
