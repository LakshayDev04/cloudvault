
const bcrypt = require("bcrypt");
const pool = require("../config/db");
const jwt = require("jsonwebtoken");

const { OAuth2Client } = require("google-auth-library");

const googleClient = new OAuth2Client(
  process.env.GOOGLE_CLIENT_ID
);

const registerUser = async (req, res) => {
  try {
    // 1. Extract registration details
    const { name, email, password } = req.body;

    // 2. Validate required fields
    if (!name || !email || !password) {
      return res.status(400).json({
        success: false,
        message: "Name, email and password are required.",
      });
    }

    // 3. Normalize input
    const normalizedName = name.trim();
    const normalizedEmail = email.trim().toLowerCase();

    if (!normalizedName || normalizedName.length > 100) {
      return res.status(400).json({
        success: false,
        message: "Name must contain 1 to 100 characters.",
      });
    }

    const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

    if (!emailPattern.test(normalizedEmail)) {
      return res.status(400).json({
        success: false,
        message: "Please provide a valid email address.",
      });
    }

    if (normalizedEmail.length > 255) {
      return res.status(400).json({
        success: false,
        message: "Email address is too long.",
      });
    }

    if (typeof password !== "string" || password.length < 8) {
      return res.status(400).json({
        success: false,
        message: "Password must contain at least 8 characters.",
      });
    }

    if (Buffer.byteLength(password, "utf8") > 72) {
      return res.status(400).json({
        success: false,
        message: "Password exceeds the supported length.",
      });
    }

    // 4. Hash the password
    const passwordHash = await bcrypt.hash(password, 12);

    // 5. Insert the user into PostgreSQL
    const result = await pool.query(
      `INSERT INTO users (name, email, password_hash)
       VALUES ($1, $2, $3)
       RETURNING user_id, name, email, created_at`,
      [normalizedName, normalizedEmail, passwordHash]
    );

    // 6. Send success response
    return res.status(201).json({
      success: true,
      message: "User registered successfully!",
      user: result.rows[0],
    });

  } catch (error) {
    // PostgreSQL error code 23505 means unique constraint violation
    if (error.code === "23505") {
      return res.status(409).json({
        success: false,
        message: "An account with this email already exists.",
      });
    }

    console.error("Registration error:", error.message);

    return res.status(500).json({
      success: false,
      message: "Internal server error during registration.",
    });
  }
};

const loginUser = async (req, res) => {
  try {
    // 1. Extract login details
    const { email, password } = req.body;

    // 2. Validate required fields
    if (!email || !password) {
      return res.status(400).json({
        success: false,
        message: "Email and password are required.",
      });
    }

    if (typeof email !== "string" || typeof password !== "string") {
      return res.status(400).json({
        success: false,
        message: "Invalid input.",
      });
    }

    const normalizedEmail = email.trim().toLowerCase();

    // 3. Find the user in PostgreSQL
    const result = await pool.query(
      `SELECT user_id, name, email, password_hash
       FROM users
       WHERE email = $1`,
      [normalizedEmail]
    );

    if (result.rows.length === 0) {
      return res.status(401).json({
        success: false,
        message: "Invalid email or password.",
      });
    }

    const user = result.rows[0];

    // 4. Compare submitted password with stored hash
    const passwordMatches = await bcrypt.compare(
      password,
      user.password_hash
    );

    if (!passwordMatches) {
      return res.status(401).json({
        success: false,
        message: "Invalid email or password.",
      });
    }

    // 5. Ensure JWT configuration exists
    if (!process.env.JWT_SECRET) {
      throw new Error("JWT_SECRET is not configured.");
    }

    // 6. Generate authentication token
    const token = jwt.sign(
      { userId: user.user_id },
      process.env.JWT_SECRET,
      { expiresIn: process.env.JWT_EXPIRES_IN || "1h" }
    );

    // 7. Send successful login response
    return res.status(200).json({
      success: true,
      message: "Login successful!",
      token,
      user: {
        user_id: user.user_id,
        name: user.name,
        email: user.email,
      },
    });

  } catch (error) {
    console.error("Login error:", error.message);

    return res.status(500).json({
      success: false,
      message: "Internal server error during login.",
    });
  }
};

const getCurrentUser = async (req, res) => {
  try {
    const userId = req.user.userId;

    const result = await pool.query(
      `SELECT
          user_id,
          name,
          email,
          created_at,
          CASE
              WHEN google_sub IS NOT NULL THEN 'Google'
              ELSE 'Email and Password'
          END AS auth_method
       FROM users
       WHERE user_id = $1`,
      [userId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: "User not found.",
      });
    }

    return res.status(200).json({
      success: true,
      user: result.rows[0],
    });

  } catch (error) {
    console.error("Get current user error:", error.message);

    return res.status(500).json({
      success: false,
      message: "Unable to retrieve user profile.",
    });
  }
};


const googleLogin = async (req, res) => {
  const dbClient = await pool.connect();

  try {
    const { credential } = req.body;

    if (!credential || typeof credential !== "string") {
      return res.status(400).json({
        success: false,
        message: "Google credential is required.",
      });
    }

    if (!process.env.GOOGLE_CLIENT_ID) {
      throw new Error("GOOGLE_CLIENT_ID is not configured.");
    }

    if (!process.env.JWT_SECRET) {
      throw new Error("JWT_SECRET is not configured.");
    }

    // Verify Google's ID token
    const ticket = await googleClient.verifyIdToken({
      idToken: credential,
      audience: process.env.GOOGLE_CLIENT_ID,
    });

    const payload = ticket.getPayload();

    if (
      !payload ||
      !payload.sub ||
      !payload.email ||
      payload.email_verified !== true
    ) {
      return res.status(401).json({
        success: false,
        message: "Google account verification failed.",
      });
    }

    const googleSub = payload.sub;
    const email = payload.email.trim().toLowerCase();
    const name = (payload.name || email.split("@")[0]).trim();

    if (!name || name.length > 100 || email.length > 255) {
      return res.status(400).json({
        success: false,
        message: "Invalid Google account details.",
      });
    }

    await dbClient.query("BEGIN");

    // First, check whether this Google identity is already linked
    let result = await dbClient.query(
      `SELECT user_id, name, email
       FROM users
       WHERE google_sub = $1`,
      [googleSub]
    );

    let user;

    if (result.rows.length > 0) {
      user = result.rows[0];
    } else {
      // Check whether a CloudVault account already uses this email
      result = await dbClient.query(
        `SELECT user_id, name, email, google_sub
         FROM users
         WHERE email = $1
         FOR UPDATE`,
        [email]
      );

      if (result.rows.length > 0) {
        user = result.rows[0];

        // Never silently replace an existing Google identity
        if (user.google_sub && user.google_sub !== googleSub) {
          await dbClient.query("ROLLBACK");

          return res.status(409).json({
            success: false,
            message: "This email is linked to another Google account.",
          });
        }

        // Link the verified Google identity to the existing account
        await dbClient.query(
          `UPDATE users
           SET google_sub = $1
           WHERE user_id = $2`,
          [googleSub, user.user_id]
        );
      } else {
        // Create a new Google-only CloudVault account
        result = await dbClient.query(
          `INSERT INTO users (name, email, google_sub)
           VALUES ($1, $2, $3)
           RETURNING user_id, name, email`,
          [name, email, googleSub]
        );

        user = result.rows[0];
      }
    }

    await dbClient.query("COMMIT");

    // Issue CloudVault's own JWT
    const token = jwt.sign(
      { userId: user.user_id },
      process.env.JWT_SECRET,
      {
        expiresIn: process.env.JWT_EXPIRES_IN || "1h",
      }
    );

    return res.status(200).json({
      success: true,
      message: "Google login successful!",
      token,
      user: {
        user_id: user.user_id,
        name: user.name,
        email: user.email,
      },
    });

  } catch (error) {
    await dbClient.query("ROLLBACK").catch(() => {});

    console.error("Google login error:", error.message);

    if (error.code === "23505") {
      return res.status(409).json({
        success: false,
        message: "This account is already linked. Please try again.",
      });
    }

    return res.status(401).json({
      success: false,
      message: "Google authentication failed.",
    });

  } finally {
    dbClient.release();
  }
};
module.exports = {
  registerUser,
  loginUser,
  googleLogin,
  getCurrentUser,
};
