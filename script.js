// The website and API are served by the same server.
const API_URL = "";

const MODULES = {
    dashboard: {
        label: "Dashboard",
        subtitle: "Overview of your dealership",
        path: "/api/deals",
        title: "Recent Deals"
    },
    properties: {
        label: "Properties",
        subtitle: "Manage property listings",
        path: "/api/properties",
        title: "All Properties"
    },
    clients: {
        label: "Clients",
        subtitle: "Buyers, sellers and tenants",
        path: "/api/clients",
        title: "All Clients"
    },
    employees: {
        label: "Employees",
        subtitle: "Your dealership team",
        path: "/api/employees",
        title: "All Employees"
    },
    deals: {
        label: "Deals",
        subtitle: "Sales and rental agreements",
        path: "/api/deals",
        title: "All Property Deals"
    },
    inquiries: {
        label: "Inquiries",
        subtitle: "Client property inquiries",
        path: "/api/inquiries",
        title: "Property Inquiries"
    },
    payments: {
        label: "Payments",
        subtitle: "Payments received against deals",
        path: "/api/payments",
        title: "All Payments"
    },
    commissions: {
        label: "Commissions",
        subtitle: "Employee commission records",
        path: "/api/commissions",
        title: "All Commissions"
    }
};

const DEAL_COLUMNS = [
    ["deal_id", "ID"],
    ["property_title", "Property"],
    ["client_name", "Client"],
    ["employee_name", "Employee"],
    ["deal_type", "Type"],
    ["deal_amount", "Amount"],
    ["deal_date", "Date"],
    ["deal_status", "Status"]
];

const PROPERTY_FIELDS = [
    { name: "property_title", label: "Property Title", type: "text", required: true },
    { name: "type_id", label: "Property Type ID", type: "number", required: true },
    { name: "location_id", label: "Location ID", type: "number", required: true },
    { name: "owner_id", label: "Owner Client ID", type: "number", required: true },
    { name: "area_size", label: "Area Size", type: "number", required: true },
    {
        name: "area_unit",
        label: "Area Unit",
        type: "select",
        options: ["Marla", "Kanal", "Sq Ft"],
        required: true,
        defaultValue: "Marla"
    },
    { name: "price", label: "Price", type: "number", required: true },
    {
        name: "purpose",
        label: "Purpose",
        type: "select",
        options: ["Sale", "Rent"],
        required: true,
        defaultValue: "Sale"
    },
    {
        name: "status",
        label: "Status",
        type: "select",
        options: ["Available", "Sold", "Rented", "Inactive"],
        required: true,
        defaultValue: "Available"
    },
    { name: "description", label: "Description", type: "text", required: false }
];

const CLIENT_FIELDS = [
    { name: "client_name", label: "Client Name", type: "text", required: true },
    { name: "phone", label: "Phone Number", type: "tel", required: true },
    { name: "email", label: "Email", type: "email", required: false },
    { name: "address", label: "Address", type: "text", required: false },
    {
        name: "client_type",
        label: "Client Type",
        type: "select",
        options: ["Buyer", "Seller", "Tenant", "Other"],
        required: true,
        defaultValue: "Buyer"
    }
];

const EMPLOYEE_FIELDS = [
    { name: "employee_name", label: "Employee Name", type: "text", required: true },
    { name: "phone", label: "Phone Number", type: "tel", required: false },
    { name: "email", label: "Email", type: "email", required: false },
    { name: "job_title", label: "Job Title", type: "text", required: false },
    {
        name: "salary",
        label: "Salary",
        type: "number",
        required: false,
        min: 0,
        step: "0.01"
    },
    { name: "hire_date", label: "Hire Date", type: "date", required: false }
];

const DEAL_FIELDS = [
    {
        name: "property_id",
        label: "Property",
        type: "select",
        required: true,
        optionsEndpoint: "/api/properties",
        optionValue: "property_id",
        optionLabel: row => `${row.property_title} (#${row.property_id})`
    },
    {
        name: "client_id",
        label: "Client",
        type: "select",
        required: true,
        optionsEndpoint: "/api/clients",
        optionValue: "client_id",
        optionLabel: row => `${row.client_name} (#${row.client_id})`
    },
    {
        name: "employee_id",
        label: "Employee",
        type: "select",
        required: true,
        optionsEndpoint: "/api/employees",
        optionValue: "employee_id",
        optionLabel: row => `${row.employee_name} (#${row.employee_id})`
    },
    {
        name: "deal_type",
        label: "Deal Type",
        type: "select",
        options: ["Sale", "Rent"],
        required: true
    },
    {
        name: "deal_amount",
        label: "Deal Amount",
        type: "number",
        required: true,
        min: 0,
        step: "0.01"
    },
    {
        name: "deal_date",
        label: "Deal Date",
        type: "date",
        required: true,
        defaultToday: true
    },
    {
        name: "deal_status",
        label: "Deal Status",
        type: "select",
        options: ["Pending", "Completed", "Cancelled"],
        required: true,
        defaultValue: "Pending"
    }
];

const INQUIRY_FIELDS = [
    {
        name: "property_id",
        label: "Property",
        type: "select",
        required: true,
        optionsEndpoint: "/api/properties",
        optionValue: "property_id",
        optionLabel: row => `${row.property_title} (#${row.property_id})`
    },
    {
        name: "client_id",
        label: "Client",
        type: "select",
        required: true,
        optionsEndpoint: "/api/clients",
        optionValue: "client_id",
        optionLabel: row => `${row.client_name} (#${row.client_id})`
    },
    {
        name: "inquiry_date",
        label: "Inquiry Date",
        type: "date",
        required: true,
        defaultToday: true
    },
    {
        name: "inquiry_status",
        label: "Inquiry Status",
        type: "select",
        options: ["Pending", "Contacted", "Closed"],
        required: true,
        defaultValue: "Pending"
    },
    { name: "notes", label: "Notes", type: "text", required: false }
];

const PAYMENT_FIELDS = [
    {
        name: "deal_id",
        label: "Deal",
        type: "select",
        required: true,
        optionsEndpoint: "/api/deals",
        optionValue: "deal_id",
        optionLabel: row =>
            `${row.deal_type} deal #${row.deal_id} - ${row.property_title}`
    },
    {
        name: "amount",
        label: "Payment Amount",
        type: "number",
        required: true,
        min: 0,
        step: "0.01"
    },
    {
        name: "payment_date",
        label: "Payment Date",
        type: "date",
        required: true,
        defaultToday: true
    },
    {
        name: "payment_method",
        label: "Payment Method",
        type: "select",
        options: ["Cash", "Bank Transfer", "Cheque", "Online"],
        required: true,
        defaultValue: "Cash"
    },
    {
        name: "payment_status",
        label: "Payment Status",
        type: "select",
        options: ["Paid", "Pending"],
        required: true,
        defaultValue: "Paid"
    },
    { name: "description", label: "Description", type: "text", required: false }
];

const COMMISSION_FIELDS = [
    {
        name: "deal_id",
        label: "Deal",
        type: "select",
        required: true,
        optionsEndpoint: "/api/deals",
        optionValue: "deal_id",
        optionLabel: row =>
            `${row.deal_type} deal #${row.deal_id} - ${row.property_title}`
    },
    {
        name: "employee_id",
        label: "Employee",
        type: "select",
        required: true,
        optionsEndpoint: "/api/employees",
        optionValue: "employee_id",
        optionLabel: row => `${row.employee_name} (#${row.employee_id})`
    },
    {
        name: "commission_rate",
        label: "Commission Rate (%)",
        type: "number",
        required: true,
        min: 0,
        max: 100,
        step: "0.01"
    },
    {
        name: "commission_amount",
        label: "Commission Amount",
        type: "number",
        required: true,
        min: 0,
        step: "0.01"
    },
    {
        name: "commission_date",
        label: "Commission Date",
        type: "date",
        required: false
    },
    {
        name: "payment_status",
        label: "Payment Status",
        type: "select",
        options: ["Pending", "Paid"],
        required: true,
        defaultValue: "Pending"
    }
];

let currentModule = "dashboard";
let allRows = [];
let editingRecordId = null;
let referenceOptions = {};

const $ = (id) => document.getElementById(id);


// API REQUEST
async function apiRequest(path, options = {}) {
    const response = await fetch(`${API_URL}${path}`, {
        ...options,
        cache: "no-store",
        headers: {
            "Content-Type": "application/json",
            ...(options.headers || {})
        }
    });

    const text = await response.text();

    let data = {};

    try {
        data = text ? JSON.parse(text) : {};
    } catch {
        data = { message: text };
    }

    // The session ended: go back to the login page.
    if (response.status === 401) {
        location.href = "/login";
    }

    if (!response.ok) {
        throw new Error(
            data.message ||
            data.error ||
            `Server error: ${response.status}`
        );
    }

    return data;
}


// SHOW MESSAGE
function showMessage(message, isError = false) {
    const box = $("message");

    if (!box) return;

    box.textContent = message;
    box.style.color = isError ? "#dc2626" : "#64748b";
}


// FORMAT VALUES
function formatValue(key, value) {
    if (value === null || value === undefined || value === "") {
        return "—";
    }

    if (key.includes("date")) {
        return String(value).split("T")[0];
    }

    if (
        key.includes("price") ||
        key.includes("amount") ||
        key === "salary"
    ) {
        return Number(value).toLocaleString("en-PK");
    }

    return String(value);
}


// DASHBOARD STATISTICS
function renderStats(data) {
    $("properties").textContent =
        data.properties === null || data.properties === undefined ? 0 : data.properties;
    $("clients").textContent =
        data.clients === null || data.clients === undefined ? 0 : data.clients;
    $("employees").textContent =
        data.employees === null || data.employees === undefined ? 0 : data.employees;
    $("deals").textContent =
        data.deals === null || data.deals === undefined ? 0 : data.deals;
}

async function loadStats() {
    try {
        const data = await apiRequest("/api/dashboard");
        renderStats(data);
    } catch (error) {
        console.error("Dashboard error:", error);
        showMessage("Dashboard statistics could not load.", true);
    }
}


// GET FORM CONFIGURATION
function getFormConfig() {
    if (currentModule === "properties") {
        return {
            fields: PROPERTY_FIELDS,
            idField: "property_id",
            title: "Property",
            endpoint: "/api/properties"
        };
    }

    if (currentModule === "clients") {
        return {
            fields: CLIENT_FIELDS,
            idField: "client_id",
            title: "Client",
            endpoint: "/api/clients"
        };
    }

    if (currentModule === "employees") {
        return {
            fields: EMPLOYEE_FIELDS,
            idField: "employee_id",
            title: "Employee",
            endpoint: "/api/employees"
        };
    }

    if (currentModule === "deals") {
        return {
            fields: DEAL_FIELDS,
            idField: "deal_id",
            title: "Deal",
            endpoint: "/api/deals"
        };
    }

    if (currentModule === "inquiries") {
        return {
            fields: INQUIRY_FIELDS,
            idField: "inquiry_id",
            title: "Inquiry",
            endpoint: "/api/inquiries"
        };
    }

    if (currentModule === "payments") {
        return {
            fields: PAYMENT_FIELDS,
            idField: "payment_id",
            title: "Payment",
            endpoint: "/api/payments"
        };
    }

    if (currentModule === "commissions") {
        return {
            fields: COMMISSION_FIELDS,
            idField: "commission_id",
            title: "Commission",
            endpoint: "/api/commissions"
        };
    }

    return null;
}


// RENDER TABLE
function renderTable(rows) {
    const head = $("tableHead");
    const body = $("tableBody");

    head.innerHTML = "";
    body.innerHTML = "";

    let columns = [];

    if (currentModule === "dashboard") {
        columns = DEAL_COLUMNS;
    } else if (rows.length > 0) {
        columns = Object.keys(rows[0]).map(key => [
            key,
            key.replaceAll("_", " ").toUpperCase()
        ]);
    }

    const headerRow = document.createElement("tr");

    columns.forEach(([, label]) => {
        const th = document.createElement("th");
        th.textContent = label;
        headerRow.appendChild(th);
    });

    const config = getFormConfig();

    if (config) {
        const th = document.createElement("th");
        th.textContent = "Actions";
        headerRow.appendChild(th);
    }

    head.appendChild(headerRow);

    if (!rows.length) {
        const tr = document.createElement("tr");
        const td = document.createElement("td");

        td.colSpan = columns.length + (config ? 1 : 0) || 1;
        td.textContent = "No records found.";

        tr.appendChild(td);
        body.appendChild(tr);
        return;
    }

    rows.forEach(row => {
        const tr = document.createElement("tr");

        columns.forEach(([key]) => {
            const td = document.createElement("td");
            td.textContent = formatValue(key, row[key]);
            tr.appendChild(td);
        });

        if (config) {
            const actionCell = document.createElement("td");

            const editButton = document.createElement("button");
            editButton.type = "button";
            editButton.textContent = "Edit";
            editButton.className = "btn ghost";

            editButton.addEventListener("click", () => {
                openRecordForm(row);
            });

            const deleteButton = document.createElement("button");
            deleteButton.type = "button";
            deleteButton.textContent = "Delete";
            deleteButton.className = "btn danger";
            deleteButton.style.marginLeft = "6px";

            deleteButton.addEventListener("click", () => {
                deleteRecord(row[config.idField]);
            });

            actionCell.appendChild(editButton);
            actionCell.appendChild(deleteButton);
            tr.appendChild(actionCell);
        }

        body.appendChild(tr);
    });
}


// LOAD TABLE
async function loadTable() {
    const module = MODULES[currentModule];

    $("tableTitle").textContent = module.title;
    $("pageTitle").textContent = module.label;
    $("pageSubtitle").textContent = module.subtitle;

    const addButton = $("addBtn");
    const config = getFormConfig();

    if (config) {
        addButton.hidden = false;
        addButton.disabled = false;
        addButton.style.display = "inline-flex";
        addButton.textContent = `Add ${config.title}`;
    } else {
        addButton.hidden = true;
        addButton.style.display = "none";
    }

    try {
        showMessage("Loading data...");

        const rows = await apiRequest(module.path);

        allRows = Array.isArray(rows) ? rows : [];

        renderTable(allRows);

        showMessage(`${allRows.length} records loaded successfully.`);
    } catch (error) {
        console.error("Table error:", error);

        allRows = [];
        renderTable([]);

        showMessage("Could not load records: " + error.message, true);
    }
}


// SEARCH RECORDS
function searchRecords() {
    const query = $("search").value.toLowerCase().trim();

    const filtered = allRows.filter(row =>
        Object.values(row).some(value =>
            String(
                value === null || value === undefined ? "" : value
            ).toLowerCase().includes(query)
        )
    );

    renderTable(filtered);
}


// BUILD FORM
async function loadReferenceOptions(fields) {
    const endpoints = [...new Set(
        fields
            .filter(field => field.optionsEndpoint)
            .map(field => field.optionsEndpoint)
    )];

    await Promise.all(endpoints.map(async endpoint => {
        if (!referenceOptions[endpoint]) {
            referenceOptions[endpoint] = await apiRequest(endpoint);
        }
    }));

    return referenceOptions;
}

function buildForm(fields, optionsByEndpoint = {}) {
    const fieldsContainer = $("formFields");

    fieldsContainer.innerHTML = "";

    fields.forEach(field => {
        const wrapper = document.createElement("div");

        wrapper.style.marginBottom = "12px";

        const label = document.createElement("label");
        label.textContent = field.label;
        label.htmlFor = "record_" + field.name;
        label.style.display = "block";
        label.style.marginBottom = "5px";

        let input;

        if (field.type === "select") {
            input = document.createElement("select");

            const placeholder = document.createElement("option");
            placeholder.value = "";
            placeholder.textContent = `Select ${field.label}`;
            placeholder.disabled = true;
            input.appendChild(placeholder);

            const options = field.optionsEndpoint ?
                optionsByEndpoint[field.optionsEndpoint] || [] :
                field.options;

            options.forEach(option => {
                const optionElement = document.createElement("option");

                if (field.optionsEndpoint) {
                    optionElement.value = String(option[field.optionValue]);
                    optionElement.textContent = field.optionLabel(option);
                } else {
                    optionElement.value = option;
                    optionElement.textContent = option;
                }

                input.appendChild(optionElement);
            });
        } else {
            input = document.createElement("input");
            input.type = field.type;

            if (field.type === "number") {
                input.step = field.step || "1";
                input.min = field.min !== undefined ? String(field.min) : "0";

                if (field.max !== undefined) {
                    input.max = String(field.max);
                }
            }
        }

        input.id = "record_" + field.name;
        input.name = field.name;
        input.required = field.required;

        input.style.width = "100%";
        input.style.padding = "9px";
        input.style.boxSizing = "border-box";

        wrapper.appendChild(label);
        wrapper.appendChild(input);

        fieldsContainer.appendChild(wrapper);
    });
}


// OPEN ADD / EDIT FORM
async function openRecordForm(record = null) {
    const config = getFormConfig();

    if (!config) return;

    editingRecordId = record ? record[config.idField] : null;

    try {
        const optionsByEndpoint = await loadReferenceOptions(config.fields);
        buildForm(config.fields, optionsByEndpoint);
    } catch (error) {
        editingRecordId = null;
        alert("Could not load selection data: " + error.message);
        return;
    }

    $("formTitle").textContent = record ?
        `Edit ${config.title}` :
        `Add New ${config.title}`;

    config.fields.forEach(field => {
        const input = $("record_" + field.name);

        if (record && record[field.name] !== undefined && record[field.name] !== null) {
            input.value = record[field.name];
        } else if (field.defaultValue) {
            input.value = field.defaultValue;
        } else if (field.defaultToday) {
            input.value = new Date().toLocaleDateString("en-CA");
        } else {
            input.value = "";
        }
    });

    $("formError").textContent = "";
    $("formDialog").showModal();
}


// CLOSE FORM
function closeRecordForm() {
    if ($("formDialog").open) {
        $("formDialog").close();
    }

    $("recordForm").reset();
    $("formError").textContent = "";
    editingRecordId = null;
}


// SAVE RECORD
async function saveRecord(event) {
    event.preventDefault();

    const config = getFormConfig();

    if (!config) return;

    const wasEditing = editingRecordId !== null;
    const recordId = editingRecordId;

    const recordData = {};

    config.fields.forEach(field => {
        const input = $("record_" + field.name);
        const rawValue = input.value.trim();

        recordData[field.name] = field.type === "number" && rawValue !== "" ?
            Number(rawValue) :
            rawValue;
    });

    const invalidField = config.fields.find(field => {
        const value = recordData[field.name];

        if (field.required && (value === "" || value === null)) {
            return true;
        }

        if (field.type === "number" && value !== "" && value !== null &&
            !Number.isFinite(value)) {
            return true;
        }

        if (field.type === "number" && value !== "" && value !== null &&
            field.min !== undefined && value < field.min) {
            return true;
        }

        if (field.type === "number" && value !== "" && value !== null &&
            field.max !== undefined && value > field.max) {
            return true;
        }

        if (field.type === "email" && value !== "" &&
            !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
            return true;
        }

        return false;
    });

    if (invalidField) {
        $("formError").textContent =
            `Please enter a valid ${invalidField.label.toLowerCase()}.`;
        return;
    }

    const saveButton = $("saveBtn");
    saveButton.disabled = true;

    try {
        if (wasEditing) {
            await apiRequest(`${config.endpoint}/${recordId}`, {
                method: "PUT",
                body: JSON.stringify(recordData)
            });
        } else {
            await apiRequest(config.endpoint, {
                method: "POST",
                body: JSON.stringify(recordData)
            });
        }

        closeRecordForm();

        referenceOptions = {};
        await loadTable();
        await loadStats();

        showMessage(
            `${config.title} ${wasEditing ? "updated" : "added"} successfully!`
        );

    } catch (error) {
        $("formError").textContent = error.message;
    } finally {
        saveButton.disabled = false;
    }
}


// DELETE RECORD
async function deleteRecord(id) {
    const config = getFormConfig();

    if (!config) return;

    const confirmed = confirm(
        `Are you sure you want to delete this ${config.title.toLowerCase()}?`
    );

    if (!confirmed) return;

    try {
        await apiRequest(`${config.endpoint}/${id}`, {
            method: "DELETE"
        });

        referenceOptions = {};
        await loadTable();
        await loadStats();

        showMessage(`${config.title} deleted successfully!`);

    } catch (error) {
        alert(
            `Could not delete ${config.title.toLowerCase()}: ${error.message}`
        );
    }
}


// NAVIGATION
function setupNavigation() {
    const nav = $("nav");

    nav.innerHTML = "";

    Object.entries(MODULES).forEach(([key, module]) => {
        const link = document.createElement("a");

        link.href = "#";
        link.textContent = module.label;
        link.dataset.module = key;

        if (key === currentModule) {
            link.classList.add("active");
        }

        link.addEventListener("click", event => {
            event.preventDefault();

            currentModule = key;

            document.querySelectorAll("#nav a").forEach(item => {
                item.classList.toggle(
                    "active",
                    item.dataset.module === key
                );
            });

            $("search").value = "";

            loadTable();

            $("overlay").classList.remove("show");
            $("sidebar").classList.remove("open");
        });

        nav.appendChild(link);
    });
}


// BUTTON EVENTS
function setupButtons() {

    // ADD PROPERTY / CLIENT
    $("addBtn").addEventListener("click", () => {
        if (getFormConfig()) {
            openRecordForm();
        }
    });

    // SAVE FORM
    $("recordForm").addEventListener("submit", saveRecord);

    // CANCEL BUTTON
    document.querySelectorAll("[data-close]").forEach(button => {
        button.addEventListener("click", closeRecordForm);
    });

    // DIALOG CLOSE
    $("formDialog").addEventListener("close", () => {
        $("recordForm").reset();
        $("formError").textContent = "";
        editingRecordId = null;
    });

    // SEARCH
    $("search").addEventListener("input", searchRecords);

    // REFRESH
    $("refreshBtn").addEventListener("click", async() => {
        await loadStats();
        await loadTable();
    });

    // MOBILE MENU
    $("menuBtn").addEventListener("click", () => {
        $("sidebar").classList.toggle("open");
        $("overlay").classList.toggle("show");
    });

    $("overlay").addEventListener("click", () => {
        $("sidebar").classList.remove("open");
        $("overlay").classList.remove("show");
    });
}


// SIGNED-IN ACCOUNT
async function setupAccount() {
    const { user } = await apiRequest("/api/auth/me");

    $("accountName").textContent = user.name;
    $("accountRole").textContent = user.role === "admin" ? "Admin" : "User";

    if (user.role === "admin") {
        const link = document.createElement("a");
        link.href = "/users";
        link.textContent = "User accounts";
        $("nav").appendChild(link);
    }

    $("logoutBtn").addEventListener("click", async() => {
        try {
            await apiRequest("/api/auth/logout", { method: "POST", body: "{}" });
            location.href = "/login";
        } catch (error) {
            showMessage("Could not log out: " + error.message, true);
        }
    });
}


// INITIALIZE APPLICATION
async function initializeApp() {
    setupNavigation();
    setupButtons();
    await setupAccount();

    await loadStats();
    await loadTable();
}

document.addEventListener("DOMContentLoaded", initializeApp);