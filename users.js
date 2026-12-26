// Admin page: manage registered accounts.
const $ = id => document.getElementById(id);
let selected = null;
let resettingPassword = false;
let myId = null;

async function api(path, method = "GET", body) {
    const response = await fetch(path, {
        method,
        cache: "no-store",
        headers: { "Content-Type": "application/json" },
        body: method === "GET" ? undefined : JSON.stringify(body || {})
    });
    const data = await response.json().catch(() => ({}));

    if (response.status === 401) location.href = "/login";
    if (!response.ok) {
        throw new Error(data.message || data.error || "Something went wrong.");
    }
    return data;
}

function showMessage(text, isError = false) {
    $("message").textContent = text;
    $("message").style.color = isError ? "#dc2626" : "#64748b";
}

function actionButton(label, style, onClick) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = `btn ${style}`;
    button.textContent = label;
    button.addEventListener("click", onClick);
    return button;
}

function openDialog(user, password) {
    selected = user;
    resettingPassword = password;
    $("dialogTitle").textContent =
        `${password ? "Reset password" : "Edit user"}: ${user.username}`;
    $("profileFields").hidden = password;
    $("passwordFields").hidden = !password;
    $("name").value = user.full_name;
    $("email").value = user.email;
    $("role").value = user.role;
    $("active").value = String(Boolean(user.is_active));
    $("password").value = "";
    $("dialogError").textContent = "";
    $("userDialog").showModal();
}

async function removeUser(user) {
    if (!confirm(`Delete the account "${user.username}"? Records stay in the system.`)) {
        return;
    }
    try {
        await api(`/api/users/${user.user_id}`, "DELETE");
        await load();
    } catch (error) {
        showMessage(error.message, true);
    }
}

async function load() {
    try {
        const users = await api("/api/users");
        $("userRows").replaceChildren(...users.map(user => {
            const row = document.createElement("tr");

            [user.full_name, user.username, user.email, user.role,
                user.is_active ? "Active" : "Disabled", user.created_at
            ].forEach(value => {
                row.insertCell().textContent = value;
            });

            const actions = row.insertCell();
            if (user.user_id === myId) {
                actions.textContent = "You";
            } else {
                actions.className = "row-actions";
                actions.append(
                    actionButton("Edit", "ghost", () => openDialog(user, false)),
                    actionButton("Password", "ghost", () => openDialog(user, true)),
                    actionButton("Delete", "danger", () => removeUser(user))
                );
            }
            return row;
        }));
        showMessage(`${users.length} registered users.`);
    } catch (error) {
        showMessage(error.message, true);
    }
}

$("cancelBtn").addEventListener("click", () => $("userDialog").close());

$("userForm").addEventListener("submit", async event => {
    event.preventDefault();
    try {
        const path = `/api/users/${selected.user_id}`;
        if (resettingPassword) {
            await api(`${path}/password`, "PUT", { password: $("password").value });
        } else {
            await api(path, "PUT", {
                name: $("name").value,
                email: $("email").value,
                role: $("role").value,
                is_active: $("active").value === "true"
            });
        }
        $("userDialog").close();
        await load();
    } catch (error) {
        $("dialogError").textContent = error.message;
    }
});

api("/api/auth/me").then(data => {
    myId = data.user.id;
    load();
});
