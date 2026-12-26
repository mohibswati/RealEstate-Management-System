// Single shared login (HTTP Basic auth) for the website and the API.
const crypto = require("crypto");

const digest = value => crypto.createHash("sha256").update(value).digest();

function requireLogin(req, res, next) {
    const { APP_USERNAME, APP_PASSWORD, NODE_ENV } = process.env;

    if (!APP_USERNAME || !APP_PASSWORD) {
        // Never expose data online without a login configured.
        if (NODE_ENV === "production") {
            return res.status(503).send(
                "Login is not configured. Set APP_USERNAME and APP_PASSWORD."
            );
        }
        return next();
    }

    const [scheme, encoded = ""] = (req.headers.authorization || "").split(" ");
    const given = Buffer.from(encoded, "base64").toString();
    const expected = `${APP_USERNAME}:${APP_PASSWORD}`;

    if (scheme === "Basic" &&
        crypto.timingSafeEqual(digest(given), digest(expected))) {
        return next();
    }

    res.set("WWW-Authenticate", 'Basic realm="Estate Manager", charset="UTF-8"');
    res.status(401).send("Login required.");
}

module.exports = requireLogin;
