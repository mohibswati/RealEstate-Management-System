const express = require("express");
const db = require("./db");
const path = require("path");
const auth = require("./auth");
require("dotenv").config();

const app = express();

// Railway terminates HTTPS in front of the app.
app.set("trust proxy", 1);
app.disable("x-powered-by");

app.use((req, res, next) => {
    res.set({
        "X-Content-Type-Options": "nosniff",
        "X-Frame-Options": process.env.NODE_ENV === "production" ?
            "DENY" : "SAMEORIGIN",
        "Referrer-Policy": "same-origin"
    });
    if (req.path.startsWith("/api/")) res.set("Cache-Control", "no-store");
    next();
});

// Writes must be JSON. Other websites cannot send JSON with a user's cookie,
// which blocks cross-site request forgery.
app.use((req, res, next) => {
    if (["POST", "PUT", "PATCH"].includes(req.method) &&
        !req.is("application/json")) {
        return res.status(415).json({ message: "Send the data as JSON." });
    }
    next();
});

app.use(express.json({ limit: "50kb" }));

// Every request body is a flat object of short text, numbers or true/false.
app.use((req, res, next) => {
    if (!["POST", "PUT", "PATCH"].includes(req.method)) return next();

    const body = req.body;
    const valid = body && typeof body === "object" && !Array.isArray(body) &&
        Object.values(body).every(value =>
            value === null || typeof value === "number" ||
            typeof value === "boolean" ||
            (typeof value === "string" && value.length <= 2000));

    if (!valid) {
        return res.status(400).json({ message: "The submitted data is not valid." });
    }
    next();
});

// These fields must be text.
const TEXT_FIELDS = ["property_title", "description", "client_name", "phone",
    "email", "address", "employee_name", "job_title", "notes"];

app.use("/api", (req, res, next) => {
    const wrong = TEXT_FIELDS.find(field => {
        const value = req.body?.[field];
        return value !== undefined && value !== null &&
            typeof value !== "string";
    });

    if (wrong) {
        return res.status(400).json({
            message: `${wrong.replaceAll("_", " ")} must be text.`
        });
    }
    next();
});

function isPositiveInteger(value) {
    return Number.isInteger(Number(value)) && Number(value) > 0;
}

function isNonNegativeNumber(value) {
    return value !== "" && value !== null &&
        Number.isFinite(Number(value)) && Number(value) >= 0;
}

function isValidDate(value) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
        return false;
    }

    const [year, month, day] = value.split("-").map(Number);
    const date = new Date(Date.UTC(year, month - 1, day));

    return date.getUTCFullYear() === year &&
        date.getUTCMonth() === month - 1 &&
        date.getUTCDate() === day;
}

function isValidEmail(value) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

function optionalValue(value) {
    return value === undefined || value === null || value === "" ?
        null : value;
}

async function recordExists(tableName, idColumn, id) {
    const [rows] = await db.query(
        `SELECT 1 FROM ${tableName} WHERE ${idColumn} = ? LIMIT 1`,
        [id]
    );

    return rows.length > 0;
}

function sendDatabaseError(res, error, context) {
    if (error.code === "ER_NO_REFERENCED_ROW_2") {
        return res.status(400).json({
            message: "A selected related record does not exist. Please refresh and choose another value."
        });
    }

    if (error.code === "ER_DUP_ENTRY") {
        return res.status(409).json({
            message: "A record with these values already exists."
        });
    }

    if (error.code === "ER_ROW_IS_REFERENCED_2") {
        return res.status(409).json({
            message: `${context} cannot be deleted because it is linked to other records.`
        });
    }

    if (error.code === "ER_DATA_TOO_LONG") {
        return res.status(400).json({
            message: "One of the entered values is too long."
        });
    }

    if (["ER_BAD_NULL_ERROR", "ER_TRUNCATED_WRONG_VALUE",
        "ER_TRUNCATED_WRONG_VALUE_FOR_FIELD", "ER_WARN_DATA_OUT_OF_RANGE",
        "WARN_DATA_TRUNCATED"].includes(error.code)) {
        return res.status(400).json({
            message: "One of the entered values is not valid."
        });
    }

    console.error(`${context}: ${error.code} ${error.message}`);
    return res.status(500).json({
        message: `${context} could not be saved.`
    });
}

function sendServerError(res, error) {
    console.error(`Request failed: ${error.code} ${error.message}`);
    res.status(500).json({ error: "Something went wrong. Please try again." });
}

// Website files. Listed one by one so server code is never downloadable.
const sendPage = file => (req, res) =>
    res.sendFile(path.join(__dirname, file));

// Open to everyone: the login and sign-up pages.
app.get("/style.css", sendPage("style.css"));
app.get("/account.js", sendPage("account.js"));
app.get(["/login", "/signup"], async(req, res) => {
    if (await auth.currentUser(req)) return res.redirect("/");
    res.sendFile(path.join(__dirname, `${req.path.slice(1)}.html`));
});
app.use(auth.publicRoutes);

// Everything below requires a signed-in user.
app.use(auth.requireLogin);
app.use(auth.sessionRoutes);
app.use(auth.userRoutes);

// Each record is owned by the account that created it. Admin can manage all.
const OWNED_RESOURCES = {
    properties: ["properties", "property_id"],
    clients: ["clients", "client_id"],
    employees: ["employees", "employee_id"],
    deals: ["deals", "deal_id"],
    inquiries: ["propertyinquiries", "inquiry_id"],
    payments: ["payments", "payment_id"],
    commissions: ["commissions", "commission_id"]
};
let ownershipSchemaReady;
async function ensureOwnershipSchema() {
    if (!ownershipSchemaReady) {
        ownershipSchemaReady = (async () => {
            for (const [table] of Object.values(OWNED_RESOURCES)) {
                const [columns] = await db.query(
                    "SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = 'created_by'",
                    [table]
                );
                if (!columns.length) {
                    await db.query(`ALTER TABLE ${table} ADD COLUMN created_by INT NULL`);
                }
            }
            const [rateColumns] = await db.query(
                "SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'employees' AND COLUMN_NAME = 'commission_rate'"
            );
            if (!rateColumns.length) {
                await db.query("ALTER TABLE employees ADD COLUMN commission_rate DECIMAL(5,2) NOT NULL DEFAULT 0");
            }
        })().catch(error => { ownershipSchemaReady = undefined; throw error; });
    }
    return ownershipSchemaReady;
}
app.use("/api", async (req, res, next) => {
    try {
        await ensureOwnershipSchema();
        const match = req.path.match(/^\/(properties|clients|employees|deals|inquiries|payments|commissions)(?:\/(\d+))?$/);
        if (!match || !["POST", "PUT", "DELETE"].includes(req.method)) return next();
        const [table, idColumn] = OWNED_RESOURCES[match[1]];
        if (req.method === "POST") return next();
        if (req.user.role === "admin") return next();

        const id = Number(match[2]);
        const [rows] = await db.query(
            `SELECT created_by FROM ${table} WHERE ${idColumn} = ? LIMIT 1`,
            [id]
        );
        if (!rows.length) return res.status(404).json({ message: "Record not found." });
        if (rows[0].created_by === null || Number(rows[0].created_by) !== Number(req.user.id)) {
            return res.status(403).json({ message: "You can only edit or delete records created by your account." });
        }
        next();
    } catch (error) {
        sendServerError(res, error);
    }
});

app.get(["/", "/index.html"], sendPage("index.html"));
app.get("/script.js", sendPage("script.js"));
app.get("/users", auth.requireAdmin, sendPage("users.html"));
app.get("/users.js", auth.requireAdmin, sendPage("users.js"));

// Record IDs in the address must be positive whole numbers.
app.param("id", (req, res, next, id) => {
    if (!isPositiveInteger(id)) {
        return res.status(400).json({ message: "Invalid record ID." });
    }
    next();
});

// Test MySQL connection
app.get("/api/test-db", async(req, res) => {
    try {
        const [result] = await db.query(
            "SELECT DATABASE() AS database_name"
        );

        res.json({
            status: "Connected",
            database: result[0].database_name
        });
    } catch (error) {
        console.error(`Database test: ${error.code} ${error.message}`);
        res.status(500).json({ status: "Failed" });
    }
});

// Dashboard statistics
app.get("/api/dashboard", async(req, res) => {
    try {
        const [employees] = await db.query(
            "SELECT COUNT(*) AS total FROM employees"
        );
        const [clients] = await db.query(
            "SELECT COUNT(*) AS total FROM clients"
        );
        const [properties] = await db.query(
            "SELECT COUNT(*) AS total FROM properties"
        );
        const [deals] = await db.query(
            "SELECT COUNT(*) AS total FROM deals"
        );

        res.json({
            employees: employees[0].total,
            clients: clients[0].total,
            properties: properties[0].total,
            deals: deals[0].total
        });
    } catch (error) {
        sendServerError(res, error);
    }
});


// ================= PROPERTIES =================

// Get all properties
app.get("/api/properties", async(req, res) => {
    try {
        const [rows] = await db.query(`
            SELECT p.*, pt.type_name, l.city, l.area,
                   c.client_name AS owner_name
            FROM properties p
            JOIN propertytypes pt ON p.type_id = pt.type_id
            JOIN locations l ON p.location_id = l.location_id
            JOIN clients c ON p.owner_id = c.client_id
            ORDER BY p.property_id DESC
        `);

        res.json(rows);
    } catch (error) {
        sendServerError(res, error);
    }
});

// Add property
app.post("/api/properties", async(req, res) => {
    try {
        const {
            property_title,
            type_id,
            location_id,
            owner_id,
            area_size,
            area_unit,
            price,
            purpose,
            status,
            description
        } = req.body;

        if (!property_title || !isPositiveInteger(type_id) ||
            !isPositiveInteger(location_id) || !isPositiveInteger(owner_id) ||
            !isNonNegativeNumber(area_size) || !area_unit ||
            !isNonNegativeNumber(price) || !purpose) {
            return res.status(400).json({
                message: "Please fill all required property fields."
            });
        }

        if (!["Marla", "Kanal", "Sq Ft"].includes(area_unit)) {
            return res.status(400).json({
                message: "Area unit must be Marla, Kanal or Sq Ft."
            });
        }

        if (!["Sale", "Rent"].includes(purpose)) {
            return res.status(400).json({
                message: "Property purpose must be Sale or Rent."
            });
        }

        if (status && !["Available", "Sold", "Rented", "Inactive"].includes(status)) {
            return res.status(400).json({
                message: "Property status is not valid."
            });
        }

        const [result] = await db.query(`
            INSERT INTO properties
            (property_title, type_id, location_id, owner_id,
             area_size, area_unit, price, purpose, status, description, created_by)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `, [
            property_title.trim(), type_id, location_id, owner_id,
            Number(area_size), area_unit, Number(price), purpose,
            status || "Available", description || null,
            req.user.id || null
        ]);

        res.status(201).json({
            message: "Property added successfully!",
            property_id: result.insertId
        });
    } catch (error) {
        sendDatabaseError(res, error, "Property");
    }
});

// Update property
app.put("/api/properties/:id", async(req, res) => {
    try {
        const { id } = req.params;

        const {
            property_title,
            type_id,
            location_id,
            owner_id,
            area_size,
            area_unit,
            price,
            purpose,
            status,
            description
        } = req.body;

        if (!isPositiveInteger(id)) {
            return res.status(400).json({ message: "Invalid property ID." });
        }

        if (!property_title || !isPositiveInteger(type_id) ||
            !isPositiveInteger(location_id) || !isPositiveInteger(owner_id) ||
            !isNonNegativeNumber(area_size) || !area_unit ||
            !isNonNegativeNumber(price) || !purpose) {
            return res.status(400).json({
                message: "Please fill all required property fields."
            });
        }

        if (!["Marla", "Kanal", "Sq Ft"].includes(area_unit)) {
            return res.status(400).json({
                message: "Area unit must be Marla, Kanal or Sq Ft."
            });
        }

        if (!["Sale", "Rent"].includes(purpose)) {
            return res.status(400).json({
                message: "Property purpose must be Sale or Rent."
            });
        }

        if (!["Available", "Sold", "Rented", "Inactive"].includes(status)) {
            return res.status(400).json({
                message: "Property status is not valid."
            });
        }

        const [result] = await db.query(`
            UPDATE properties
            SET property_title = ?,
                type_id = ?,
                location_id = ?,
                owner_id = ?,
                area_size = ?,
                area_unit = ?,
                price = ?,
                purpose = ?,
                status = ?,
                description = ?
            WHERE property_id = ?
        `, [
            property_title.trim(), type_id, location_id, owner_id,
            Number(area_size), area_unit, Number(price), purpose,
            status, description || null, id
        ]);

        if (result.affectedRows === 0 &&
            !await recordExists("properties", "property_id", id)) {
            return res.status(404).json({
                message: "Property not found."
            });
        }

        res.json({ message: "Property updated successfully!" });
    } catch (error) {
        sendDatabaseError(res, error, "Property");
    }
});

// Delete property
app.delete("/api/properties/:id", async(req, res) => {
    try {
        const { id } = req.params;

        if (!isPositiveInteger(id)) {
            return res.status(400).json({ message: "Invalid property ID." });
        }

        const [result] = await db.query(
            "DELETE FROM properties WHERE property_id = ?", [id]
        );

        if (result.affectedRows === 0) {
            return res.status(404).json({
                message: "Property not found."
            });
        }

        res.json({ message: "Property deleted successfully!" });
    } catch (error) {
        sendDatabaseError(res, error, "Property");
    }
});


// ================= CLIENTS =================

// Get all clients
app.get("/api/clients", async(req, res) => {
    try {
        const [rows] = await db.query(
            "SELECT * FROM clients ORDER BY client_id DESC"
        );

        res.json(rows);
    } catch (error) {
        sendServerError(res, error);
    }
});

// Add client
app.post("/api/clients", async(req, res) => {
    try {
        const {
            client_name,
            phone,
            email,
            address,
            client_type
        } = req.body;

        if (!client_name || !phone || !client_type) {
            return res.status(400).json({
                message: "Client name, phone and client type are required."
            });
        }

        if (!["Buyer", "Seller", "Tenant", "Other"].includes(client_type)) {
            return res.status(400).json({
                message: "Client type is not valid."
            });
        }

        if (email && !isValidEmail(email)) {
            return res.status(400).json({
                message: "Please enter a valid email address."
            });
        }

        const [result] = await db.query(`
            INSERT INTO clients
            (client_name, phone, email, address, client_type, created_by)
            VALUES (?, ?, ?, ?, ?, ?)
        `, [
            client_name.trim(),
            phone,
            email || null,
            address || null,
            client_type,
            req.user.id || null
        ]);

        res.status(201).json({
            message: "Client added successfully!",
            client_id: result.insertId
        });
    } catch (error) {
        sendDatabaseError(res, error, "Client");
    }
});

// Update client
app.put("/api/clients/:id", async(req, res) => {
    try {
        const { id } = req.params;

        const {
            client_name,
            phone,
            email,
            address,
            client_type
        } = req.body;

        if (!client_name || !phone || !client_type) {
            return res.status(400).json({
                message: "Client name, phone and client type are required."
            });
        }

        if (!["Buyer", "Seller", "Tenant", "Other"].includes(client_type)) {
            return res.status(400).json({
                message: "Client type is not valid."
            });
        }

        if (email && !isValidEmail(email)) {
            return res.status(400).json({
                message: "Please enter a valid email address."
            });
        }

        const [result] = await db.query(`
            UPDATE clients
            SET client_name = ?,
                phone = ?,
                email = ?,
                address = ?,
                client_type = ?
            WHERE client_id = ?
        `, [
            client_name.trim(),
            phone,
            email || null,
            address || null,
            client_type,
            id
        ]);

        if (result.affectedRows === 0) {
            const [rows] = await db.query(
                "SELECT client_id FROM clients WHERE client_id = ?", [id]
            );

            if (!rows.length) {
                return res.status(404).json({
                    message: "Client not found."
                });
            }
        }

        res.json({ message: "Client updated successfully!" });
    } catch (error) {
        sendDatabaseError(res, error, "Client");
    }
});

// Delete client
app.delete("/api/clients/:id", async(req, res) => {
    try {
        const { id } = req.params;

        const [result] = await db.query(
            "DELETE FROM clients WHERE client_id = ?", [id]
        );

        if (result.affectedRows === 0) {
            return res.status(404).json({
                message: "Client not found."
            });
        }

        res.json({ message: "Client deleted successfully!" });
    } catch (error) {
        sendDatabaseError(res, error, "Client");
    }
});


// ================= EMPLOYEES =================

// Get all employees
app.get("/api/employees", async(req, res) => {
    try {
        const [rows] = await db.query(
            `SELECT employee_id, employee_name, phone, email, job_title,
                    salary, commission_rate,
                    DATE_FORMAT(hire_date, '%Y-%m-%d') AS hire_date, created_by
             FROM employees
             ORDER BY employee_id DESC`
        );

        res.json(rows);
    } catch (error) {
        sendServerError(res, error);
    }
});

// Add employee
app.post("/api/employees", async(req, res) => {
    try {
        const {
            employee_name,
            phone,
            email,
            job_title,
            salary,
            hire_date,
            commission_rate
        } = req.body;

        if (!employee_name || !employee_name.trim()) {
            return res.status(400).json({
                message: "Employee name is required."
            });
        }

        if (salary !== undefined && salary !== null && salary !== "" &&
            !isNonNegativeNumber(salary)) {
            return res.status(400).json({
                message: "Salary must be a valid non-negative number."
            });
        }

        if (hire_date && !isValidDate(hire_date)) {
            return res.status(400).json({
                message: "Hire date must be a valid date in YYYY-MM-DD format."
            });
        }

        if (req.user.role === "admin" &&
            (!isNonNegativeNumber(commission_rate ?? 0) || Number(commission_rate ?? 0) > 100)) {
            return res.status(400).json({ message: "Commission rate must be between 0 and 100." });
        }

        if (email && !isValidEmail(email)) {
            return res.status(400).json({
                message: "Please enter a valid email address."
            });
        }

        const [result] = await db.query(`
            INSERT INTO employees
            (employee_name, phone, email, job_title, salary, hire_date, commission_rate, created_by)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        `, [
            employee_name.trim(),
            optionalValue(phone),
            optionalValue(email),
            optionalValue(job_title),
            salary === "" || salary === undefined || salary === null ?
                null : Number(salary),
            optionalValue(hire_date),
            req.user.role === "admin" ? Number(commission_rate ?? 0) : 0,
            req.user.id || null
        ]);

        res.status(201).json({
            message: "Employee added successfully!",
            employee_id: result.insertId
        });
    } catch (error) {
        sendDatabaseError(res, error, "Employee");
    }
});

// Update employee
app.put("/api/employees/:id", async(req, res) => {
    try {
        const { id } = req.params;
        const {
            employee_name,
            phone,
            email,
            job_title,
            salary,
            hire_date,
            commission_rate
        } = req.body;

        if (!isPositiveInteger(id)) {
            return res.status(400).json({ message: "Invalid employee ID." });
        }

        if (!employee_name || !employee_name.trim()) {
            return res.status(400).json({
                message: "Employee name is required."
            });
        }

        if (salary !== undefined && salary !== null && salary !== "" &&
            !isNonNegativeNumber(salary)) {
            return res.status(400).json({
                message: "Salary must be a valid non-negative number."
            });
        }

        if (hire_date && !isValidDate(hire_date)) {
            return res.status(400).json({
                message: "Hire date must be a valid date in YYYY-MM-DD format."
            });
        }

        if (req.user.role === "admin" &&
            (!isNonNegativeNumber(commission_rate ?? 0) || Number(commission_rate ?? 0) > 100)) {
            return res.status(400).json({ message: "Commission rate must be between 0 and 100." });
        }

        if (email && !isValidEmail(email)) {
            return res.status(400).json({
                message: "Please enter a valid email address."
            });
        }

        const [result] = await db.query(`
            UPDATE employees
            SET employee_name = ?, phone = ?, email = ?, job_title = ?,
                salary = ?, hire_date = ?,
                commission_rate = CASE WHEN ? = 1 THEN ? ELSE commission_rate END
            WHERE employee_id = ?
        `, [
            employee_name.trim(),
            optionalValue(phone),
            optionalValue(email),
            optionalValue(job_title),
            salary === "" || salary === undefined || salary === null ?
                null : Number(salary),
            optionalValue(hire_date),
            req.user.role === "admin" ? 1 : 0,
            req.user.role === "admin" ? Number(commission_rate ?? 0) : 0,
            id
        ]);

        if (result.affectedRows === 0 &&
            !await recordExists("employees", "employee_id", id)) {
            return res.status(404).json({ message: "Employee not found." });
        }

        res.json({ message: "Employee updated successfully!" });
    } catch (error) {
        sendDatabaseError(res, error, "Employee");
    }
});

// Delete employee
app.delete("/api/employees/:id", async(req, res) => {
    try {
        const { id } = req.params;

        if (!isPositiveInteger(id)) {
            return res.status(400).json({ message: "Invalid employee ID." });
        }

        const [result] = await db.query(
            "DELETE FROM employees WHERE employee_id = ?", [id]
        );

        if (result.affectedRows === 0) {
            return res.status(404).json({ message: "Employee not found." });
        }

        res.json({ message: "Employee deleted successfully!" });
    } catch (error) {
        sendDatabaseError(
            res,
            error,
            "Employee"
        );
    }
});


// ================= DEALS =================

// Get all deals
app.get("/api/deals", async(req, res) => {
    try {
        const [rows] = await db.query(`
            SELECT d.deal_id, d.property_id, d.client_id, d.employee_id,
                   d.deal_type, d.deal_amount,
                   DATE_FORMAT(d.deal_date, '%Y-%m-%d') AS deal_date,
                   d.deal_status, d.created_by, p.property_title, c.client_name,
                   e.employee_name
            FROM deals d
            JOIN properties p ON d.property_id = p.property_id
            JOIN clients c ON d.client_id = c.client_id
            JOIN employees e ON d.employee_id = e.employee_id
            ORDER BY d.deal_id DESC
        `);

        res.json(rows);
    } catch (error) {
        sendServerError(res, error);
    }
});

// Add deal
app.post("/api/deals", async(req, res) => {
    try {
        const {
            property_id,
            client_id,
            employee_id,
            deal_type,
            deal_amount,
            deal_date,
            deal_status
        } = req.body;

        if (!isPositiveInteger(property_id) ||
            !isPositiveInteger(client_id) ||
            !isPositiveInteger(employee_id)) {
            return res.status(400).json({
                message: "Please select a property, client and employee."
            });
        }

        if (!["Sale", "Rent"].includes(deal_type)) {
            return res.status(400).json({
                message: "Deal type must be Sale or Rent."
            });
        }

        if (!isNonNegativeNumber(deal_amount)) {
            return res.status(400).json({
                message: "Deal amount must be a valid non-negative number."
            });
        }

        if (!isValidDate(deal_date)) {
            return res.status(400).json({
                message: "Deal date must be a valid date in YYYY-MM-DD format."
            });
        }

        if (deal_status && !["Pending", "Completed", "Cancelled"].includes(deal_status)) {
            return res.status(400).json({
                message: "Deal status must be Pending, Completed or Cancelled."
            });
        }

        const connection = await db.getConnection();
        let dealId;
        let commissionCreated = false;
        try {
            await connection.beginTransaction();
            const [result] = await connection.query(`
                INSERT INTO deals
                (property_id, client_id, employee_id, deal_type,
                 deal_amount, deal_date, deal_status, created_by)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            `, [
                property_id, client_id, employee_id, deal_type,
                Number(deal_amount), deal_date, deal_status || "Pending",
                req.user.id || null
            ]);
            dealId = result.insertId;

            const [employees] = await connection.query(
                "SELECT commission_rate FROM employees WHERE employee_id = ? FOR UPDATE",
                [employee_id]
            );
            if (!employees.length) throw new Error("Selected employee was not found.");
            const rate = Number(employees[0].commission_rate || 0);
            const amount = Math.round(Number(deal_amount) * rate * 100) / 100;
            if (rate > 0) {
                await connection.query(`
                    INSERT INTO commissions
                    (deal_id, employee_id, commission_rate, commission_amount,
                     commission_date, payment_status, created_by)
                    VALUES (?, ?, ?, ?, ?, 'Pending', ?)
                `, [dealId, employee_id, rate, amount, deal_date, req.user.id || null]);
                commissionCreated = true;
            }
            await connection.commit();
        } catch (error) {
            await connection.rollback();
            throw error;
        } finally {
            connection.release();
        }

        res.status(201).json({
            message: commissionCreated ?
                "Deal added and employee commission calculated automatically!" :
                "Deal added successfully. The selected employee has a 0% commission rate.",
            deal_id: dealId,
            commission_created: commissionCreated
        });
    } catch (error) {
        sendDatabaseError(res, error, "Deal");
    }
});

// Update deal
app.put("/api/deals/:id", async(req, res) => {
    try {
        const { id } = req.params;
        const {
            property_id,
            client_id,
            employee_id,
            deal_type,
            deal_amount,
            deal_date,
            deal_status
        } = req.body;

        if (!isPositiveInteger(id)) {
            return res.status(400).json({ message: "Invalid deal ID." });
        }

        if (!isPositiveInteger(property_id) ||
            !isPositiveInteger(client_id) ||
            !isPositiveInteger(employee_id)) {
            return res.status(400).json({
                message: "Please select a property, client and employee."
            });
        }

        if (!["Sale", "Rent"].includes(deal_type)) {
            return res.status(400).json({
                message: "Deal type must be Sale or Rent."
            });
        }

        if (!isNonNegativeNumber(deal_amount)) {
            return res.status(400).json({
                message: "Deal amount must be a valid non-negative number."
            });
        }

        if (!isValidDate(deal_date)) {
            return res.status(400).json({
                message: "Deal date must be a valid date in YYYY-MM-DD format."
            });
        }

        if (!["Pending", "Completed", "Cancelled"].includes(deal_status)) {
            return res.status(400).json({
                message: "Deal status must be Pending, Completed or Cancelled."
            });
        }

        const [result] = await db.query(`
            UPDATE deals
            SET property_id = ?, client_id = ?, employee_id = ?,
                deal_type = ?, deal_amount = ?, deal_date = ?, deal_status = ?
            WHERE deal_id = ?
        `, [
            property_id,
            client_id,
            employee_id,
            deal_type,
            Number(deal_amount),
            deal_date,
            deal_status,
            id
        ]);

        if (result.affectedRows === 0 &&
            !await recordExists("deals", "deal_id", id)) {
            return res.status(404).json({ message: "Deal not found." });
        }

        res.json({ message: "Deal updated successfully!" });
    } catch (error) {
        sendDatabaseError(res, error, "Deal");
    }
});

// Delete deal
app.delete("/api/deals/:id", async(req, res) => {
    try {
        const { id } = req.params;

        if (!isPositiveInteger(id)) {
            return res.status(400).json({ message: "Invalid deal ID." });
        }

        const [result] = await db.query(
            "DELETE FROM deals WHERE deal_id = ?", [id]
        );

        if (result.affectedRows === 0) {
            return res.status(404).json({ message: "Deal not found." });
        }

        res.json({ message: "Deal deleted successfully!" });
    } catch (error) {
        sendDatabaseError(res, error, "Deal");
    }
});


// ================= INQUIRIES =================

// Get all inquiries
app.get("/api/inquiries", async(req, res) => {
    try {
        const [rows] = await db.query(`
            SELECT i.inquiry_id, i.property_id, i.client_id,
                   DATE_FORMAT(i.inquiry_date, '%Y-%m-%d') AS inquiry_date,
                   i.inquiry_status, i.notes, i.created_by,
                   p.property_title, c.client_name
            FROM propertyinquiries i
            JOIN properties p ON i.property_id = p.property_id
            JOIN clients c ON i.client_id = c.client_id
            ORDER BY i.inquiry_id DESC
        `);

        res.json(rows);
    } catch (error) {
        sendServerError(res, error);
    }
});

// Add inquiry
app.post("/api/inquiries", async(req, res) => {
    try {
        const {
            property_id,
            client_id,
            inquiry_date,
            inquiry_status,
            notes
        } = req.body;

        if (!isPositiveInteger(property_id) ||
            !isPositiveInteger(client_id)) {
            return res.status(400).json({
                message: "Please select a property and client."
            });
        }

        if (!isValidDate(inquiry_date)) {
            return res.status(400).json({
                message: "Inquiry date must be a valid date in YYYY-MM-DD format."
            });
        }

        if (inquiry_status &&
            !["Pending", "Contacted", "Closed"].includes(inquiry_status)) {
            return res.status(400).json({
                message: "Inquiry status must be Pending, Contacted or Closed."
            });
        }

        const [result] = await db.query(`
            INSERT INTO propertyinquiries
            (property_id, client_id, inquiry_date, inquiry_status, notes, created_by)
            VALUES (?, ?, ?, ?, ?, ?)
        `, [
            property_id,
            client_id,
            inquiry_date,
            inquiry_status || "Pending",
            optionalValue(notes),
            req.user.id || null
        ]);

        res.status(201).json({
            message: "Inquiry added successfully!",
            inquiry_id: result.insertId
        });
    } catch (error) {
        sendDatabaseError(res, error, "Inquiry");
    }
});

// Update inquiry
app.put("/api/inquiries/:id", async(req, res) => {
    try {
        const { id } = req.params;
        const {
            property_id,
            client_id,
            inquiry_date,
            inquiry_status,
            notes
        } = req.body;

        if (!isPositiveInteger(id)) {
            return res.status(400).json({ message: "Invalid inquiry ID." });
        }

        if (!isPositiveInteger(property_id) ||
            !isPositiveInteger(client_id)) {
            return res.status(400).json({
                message: "Please select a property and client."
            });
        }

        if (!isValidDate(inquiry_date)) {
            return res.status(400).json({
                message: "Inquiry date must be a valid date in YYYY-MM-DD format."
            });
        }

        if (!["Pending", "Contacted", "Closed"].includes(inquiry_status)) {
            return res.status(400).json({
                message: "Inquiry status must be Pending, Contacted or Closed."
            });
        }

        const [result] = await db.query(`
            UPDATE propertyinquiries
            SET property_id = ?, client_id = ?, inquiry_date = ?,
                inquiry_status = ?, notes = ?
            WHERE inquiry_id = ?
        `, [
            property_id,
            client_id,
            inquiry_date,
            inquiry_status,
            optionalValue(notes),
            id
        ]);

        if (result.affectedRows === 0 &&
            !await recordExists("propertyinquiries", "inquiry_id", id)) {
            return res.status(404).json({ message: "Inquiry not found." });
        }

        res.json({ message: "Inquiry updated successfully!" });
    } catch (error) {
        sendDatabaseError(res, error, "Inquiry");
    }
});

// Delete inquiry
app.delete("/api/inquiries/:id", async(req, res) => {
    try {
        const { id } = req.params;

        if (!isPositiveInteger(id)) {
            return res.status(400).json({ message: "Invalid inquiry ID." });
        }

        const [result] = await db.query(
            "DELETE FROM propertyinquiries WHERE inquiry_id = ?", [id]
        );

        if (result.affectedRows === 0) {
            return res.status(404).json({ message: "Inquiry not found." });
        }

        res.json({ message: "Inquiry deleted successfully!" });
    } catch (error) {
        sendDatabaseError(res, error, "Inquiry");
    }
});


// ================= PAYMENTS =================

// Get all payments
app.get("/api/payments", async(req, res) => {
    try {
        const [rows] = await db.query(`
            SELECT pay.payment_id, pay.deal_id, pay.amount,
                   DATE_FORMAT(pay.payment_date, '%Y-%m-%d') AS payment_date,
                   pay.payment_method, pay.payment_status, pay.description, pay.created_by,
                   d.deal_type, d.deal_amount
            FROM payments pay
            JOIN deals d ON pay.deal_id = d.deal_id
            ORDER BY pay.payment_id DESC
        `);

        res.json(rows);
    } catch (error) {
        sendServerError(res, error);
    }
});

// Add payment
app.post("/api/payments", async(req, res) => {
    try {
        const {
            deal_id,
            amount,
            payment_date,
            payment_method,
            payment_status,
            description
        } = req.body;

        if (!isPositiveInteger(deal_id)) {
            return res.status(400).json({
                message: "Please select a deal."
            });
        }

        if (!isNonNegativeNumber(amount)) {
            return res.status(400).json({
                message: "Payment amount must be a valid non-negative number."
            });
        }

        if (!isValidDate(payment_date)) {
            return res.status(400).json({
                message: "Payment date must be a valid date in YYYY-MM-DD format."
            });
        }

        if (payment_method &&
            !["Cash", "Bank Transfer", "Cheque", "Online"].includes(payment_method)) {
            return res.status(400).json({
                message: "Payment method is not valid."
            });
        }

        if (payment_status && !["Paid", "Pending"].includes(payment_status)) {
            return res.status(400).json({
                message: "Payment status must be Paid or Pending."
            });
        }

        const [result] = await db.query(`
            INSERT INTO payments
            (deal_id, amount, payment_date, payment_method,
             payment_status, description, created_by)
            VALUES (?, ?, ?, ?, ?, ?, ?)
        `, [
            deal_id,
            Number(amount),
            payment_date,
            payment_method || "Cash",
            payment_status || "Paid",
            optionalValue(description),
            req.user.id || null
        ]);

        res.status(201).json({
            message: "Payment added successfully!",
            payment_id: result.insertId
        });
    } catch (error) {
        sendDatabaseError(res, error, "Payment");
    }
});

// Update payment
app.put("/api/payments/:id", async(req, res) => {
    try {
        const { id } = req.params;
        const {
            deal_id,
            amount,
            payment_date,
            payment_method,
            payment_status,
            description
        } = req.body;

        if (!isPositiveInteger(id)) {
            return res.status(400).json({ message: "Invalid payment ID." });
        }

        if (!isPositiveInteger(deal_id)) {
            return res.status(400).json({ message: "Please select a deal." });
        }

        if (!isNonNegativeNumber(amount)) {
            return res.status(400).json({
                message: "Payment amount must be a valid non-negative number."
            });
        }

        if (!isValidDate(payment_date)) {
            return res.status(400).json({
                message: "Payment date must be a valid date in YYYY-MM-DD format."
            });
        }

        if (!["Cash", "Bank Transfer", "Cheque", "Online"].includes(payment_method)) {
            return res.status(400).json({ message: "Payment method is not valid." });
        }

        if (!["Paid", "Pending"].includes(payment_status)) {
            return res.status(400).json({
                message: "Payment status must be Paid or Pending."
            });
        }

        const [result] = await db.query(`
            UPDATE payments
            SET deal_id = ?, amount = ?, payment_date = ?,
                payment_method = ?, payment_status = ?, description = ?
            WHERE payment_id = ?
        `, [
            deal_id,
            Number(amount),
            payment_date,
            payment_method,
            payment_status,
            optionalValue(description),
            id
        ]);

        if (result.affectedRows === 0 &&
            !await recordExists("payments", "payment_id", id)) {
            return res.status(404).json({ message: "Payment not found." });
        }

        res.json({ message: "Payment updated successfully!" });
    } catch (error) {
        sendDatabaseError(res, error, "Payment");
    }
});

// Delete payment
app.delete("/api/payments/:id", async(req, res) => {
    try {
        const { id } = req.params;

        if (!isPositiveInteger(id)) {
            return res.status(400).json({ message: "Invalid payment ID." });
        }

        const [result] = await db.query(
            "DELETE FROM payments WHERE payment_id = ?", [id]
        );

        if (result.affectedRows === 0) {
            return res.status(404).json({ message: "Payment not found." });
        }

        res.json({ message: "Payment deleted successfully!" });
    } catch (error) {
        sendDatabaseError(res, error, "Payment");
    }
});


// ================= COMMISSIONS =================

// Get all commissions
app.get("/api/commissions", async(req, res) => {
    try {
        const [rows] = await db.query(`
            SELECT com.commission_id, com.deal_id, com.employee_id,
                   com.commission_rate, com.commission_amount,
                   DATE_FORMAT(com.commission_date, '%Y-%m-%d') AS commission_date,
                   com.payment_status, com.created_by, e.employee_name, d.deal_type
            FROM commissions com
            JOIN employees e ON com.employee_id = e.employee_id
            JOIN deals d ON com.deal_id = d.deal_id
            ORDER BY com.commission_id DESC
        `);

        res.json(rows);
    } catch (error) {
        sendServerError(res, error);
    }
});

// Add commission
app.post("/api/commissions", async(req, res) => {
    try {
        const { deal_id, employee_id, commission_date, payment_status } = req.body;

        if (!isPositiveInteger(deal_id) || !isPositiveInteger(employee_id)) {
            return res.status(400).json({ message: "Please select a deal and employee." });
        }

        const [deals] = await db.query(
            "SELECT deal_amount, deal_date FROM deals WHERE deal_id = ?", [deal_id]
        );
        const [employees] = await db.query(
            "SELECT commission_rate FROM employees WHERE employee_id = ?", [employee_id]
        );
        if (!deals.length || !employees.length) {
            return res.status(400).json({ message: "Selected deal or employee was not found." });
        }
        const rate = Number(employees[0].commission_rate || 0);
        const amount = Math.round(Number(deals[0].deal_amount) * rate * 100) / 100;
        if (rate <= 0) {
            return res.status(400).json({ message: "Set a commission rate for this employee first." });
        }
        const [existing] = await db.query(
            "SELECT commission_id FROM commissions WHERE deal_id = ? LIMIT 1", [deal_id]
        );
        if (existing.length) {
            return res.status(409).json({ message: "A commission already exists for this deal." });
        }

        if (commission_date && !isValidDate(commission_date)) {
            return res.status(400).json({
                message: "Commission date must be a valid date in YYYY-MM-DD format."
            });
        }

        if (payment_status && !["Pending", "Paid"].includes(payment_status)) {
            return res.status(400).json({
                message: "Commission payment status must be Pending or Paid."
            });
        }

        const [result] = await db.query(`
            INSERT INTO commissions
            (deal_id, employee_id, commission_rate, commission_amount,
             commission_date, payment_status, created_by)
            VALUES (?, ?, ?, ?, ?, ?, ?)
        `, [
            deal_id,
            employee_id,
            rate,
            amount,
            optionalValue(commission_date) || deals[0].deal_date,
            payment_status || "Pending",
            req.user.id || null
        ]);

        res.status(201).json({
            message: "Commission calculated and added successfully!",
            commission_id: result.insertId,
            commission_rate: rate,
            commission_amount: amount
        });
    } catch (error) {
        sendDatabaseError(res, error, "Commission");
    }
});

// Update commission
app.put("/api/commissions/:id", async(req, res) => {
    try {
        const { id } = req.params;
        const {
            deal_id,
            employee_id,
            commission_date,
            payment_status
        } = req.body;

        if (!isPositiveInteger(id)) {
            return res.status(400).json({ message: "Invalid commission ID." });
        }

        if (!isPositiveInteger(deal_id) ||
            !isPositiveInteger(employee_id)) {
            return res.status(400).json({
                message: "Please select a deal and employee."
            });
        }

        const [deals] = await db.query(
            "SELECT deal_amount, deal_date FROM deals WHERE deal_id = ?", [deal_id]
        );
        const [employees] = await db.query(
            "SELECT commission_rate FROM employees WHERE employee_id = ?", [employee_id]
        );
        if (!deals.length || !employees.length) {
            return res.status(400).json({ message: "Selected deal or employee was not found." });
        }
        const rate = Number(employees[0].commission_rate || 0);
        const amount = Math.round(Number(deals[0].deal_amount) * rate * 100) / 100;

        if (commission_date && !isValidDate(commission_date)) {
            return res.status(400).json({
                message: "Commission date must be a valid date in YYYY-MM-DD format."
            });
        }

        if (!["Pending", "Paid"].includes(payment_status)) {
            return res.status(400).json({
                message: "Commission payment status must be Pending or Paid."
            });
        }

        const [result] = await db.query(`
            UPDATE commissions
            SET deal_id = ?, employee_id = ?, commission_rate = ?,
                commission_amount = ?, commission_date = ?, payment_status = ?
            WHERE commission_id = ?
        `, [
            deal_id,
            employee_id,
            rate,
            amount,
            optionalValue(commission_date) || deals[0].deal_date,
            payment_status,
            id
        ]);

        if (result.affectedRows === 0 &&
            !await recordExists("commissions", "commission_id", id)) {
            return res.status(404).json({ message: "Commission not found." });
        }

        res.json({ message: "Commission updated successfully!" });
    } catch (error) {
        sendDatabaseError(res, error, "Commission");
    }
});

// Delete commission
app.delete("/api/commissions/:id", async(req, res) => {
    try {
        const { id } = req.params;

        if (!isPositiveInteger(id)) {
            return res.status(400).json({ message: "Invalid commission ID." });
        }

        const [result] = await db.query(
            "DELETE FROM commissions WHERE commission_id = ?", [id]
        );

        if (result.affectedRows === 0) {
            return res.status(404).json({ message: "Commission not found." });
        }

        res.json({ message: "Commission deleted successfully!" });
    } catch (error) {
        sendDatabaseError(res, error, "Commission");
    }
});


// Anything unexpected: log it, tell the browser nothing internal.
app.use((error, req, res, next) => {
    if (res.headersSent) return next(error);

    if (error.type === "entity.parse.failed" ||
        error.type === "entity.too.large") {
        return res.status(400).json({ message: "The submitted data is not valid." });
    }
    sendServerError(res, error);
});


// Start server
const PORT = process.env.PORT || 5000;

// Log at startup whether every table the app uses can be read.
const TABLES = ["employees", "clients", "properties", "propertytypes",
    "locations", "deals", "propertyinquiries", "payments", "commissions", "app_users"];

async function checkDatabase() {
    try {
        await auth.ensureSchema();
        const counts = [];

        for (const table of TABLES) {
            const [rows] = await db.query(
                `SELECT COUNT(*) AS total FROM ${table}`
            );
            counts.push(`${table}=${rows[0].total}`);
        }

        console.log(`Database check passed: ${counts.join(", ")}`);
    } catch (error) {
        console.error(`Database check failed: ${error.code} ${error.message}`);
    }
}

app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on port ${PORT}`);
    checkDatabase();
});
