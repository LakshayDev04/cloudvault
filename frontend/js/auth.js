

const loginForm = document.getElementById("loginForm");
const authMessage = document.getElementById("authMessage");

// Store CloudVault authentication details
const saveAuthentication = (data) => {
    if (!data.success || !data.token || !data.user) {
        throw new Error("Invalid authentication response.");
    }

    sessionStorage.setItem("cloudvault-token", data.token);
    sessionStorage.setItem(
        "cloudvault-user",
        JSON.stringify(data.user)
    );
};

// Display authentication messages
const showAuthMessage = (message, type = "error") => {
    authMessage.textContent = message;
    authMessage.className = `auth-message ${type}`;
};

// Existing email/password login
if (loginForm) {
    if (getAuthToken()) {
        window.location.replace("index.html");
    }

    loginForm.addEventListener("submit", async (event) => {
        event.preventDefault();

        const email = document.getElementById("email").value.trim();
        const password = document.getElementById("password").value;
        const button = document.getElementById("loginButton");

        authMessage.textContent = "";
        authMessage.className = "auth-message";

        button.disabled = true;
        button.textContent = "Signing in...";

        try {
            const data = await apiRequest("/auth/login", {
                method: "POST",
                body: JSON.stringify({ email, password }),
            });

            saveAuthentication(data);

            showAuthMessage("Login successful!", "success");

            window.location.replace("index.html");

        } catch (error) {
            showAuthMessage(error.message);
        } finally {
            button.disabled = false;
            button.innerHTML = 'Sign In <span>→</span>';
        }
    });
}

// Google sign-in callback
window.handleGoogleCredential = async (response) => {
    try {
        if (!response.credential) {
            throw new Error("Google did not return a credential.");
        }

        showAuthMessage("Verifying your Google account...", "success");

        const data = await apiRequest("/auth/google", {
            method: "POST",
            body: JSON.stringify({
                credential: response.credential,
            }),
        });

        saveAuthentication(data);

        showAuthMessage("Google login successful!", "success");

        window.location.replace("index.html");

    } catch (error) {
        showAuthMessage(error.message);
    }
};

// Load and initialize Google Identity Services
const initializeGoogleSignIn = () => {
    if (!window.google || !window.google.accounts) {
        showAuthMessage("Google sign-in could not be loaded. Please refresh.");
        return;
    }

    if (getAuthToken()) return;

    google.accounts.id.initialize({
        client_id: GOOGLE_CLIENT_ID,
        callback: window.handleGoogleCredential,
    });

    google.accounts.id.renderButton(
        document.getElementById("googleSignInButton"),
        {
            theme: "outline",
            size: "large",
            shape: "rect",
            text: "continue_with",
            width: 320,
        }
    );
};

// Load Google's official sign-in library
if (loginForm && !getAuthToken()) {
    const googleScript = document.createElement("script");

    googleScript.src = "https://accounts.google.com/gsi/client";
    googleScript.async = true;
    googleScript.defer = true;

    googleScript.onload = initializeGoogleSignIn;

    googleScript.onerror = () => {
        showAuthMessage("Unable to load Google sign-in. Please try again.");
    };

    document.head.appendChild(googleScript);
}
