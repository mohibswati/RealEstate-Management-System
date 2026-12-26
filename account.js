// Login and sign-up forms.
const form = document.getElementById("authForm");
const errorBox = document.getElementById("formError");
const mode = form.dataset.mode;

if (mode === "login" && location.search === "?registered") {
    errorBox.textContent = "Account created. Log in with your new details.";
    errorBox.classList.add("ok");
}

form.addEventListener("submit", async event => {
    event.preventDefault();

    const button = form.querySelector("button");
    button.disabled = true;
    errorBox.classList.remove("ok");
    errorBox.textContent = "";

    try {
        const response = await fetch(`/api/auth/${mode}`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(Object.fromEntries(new FormData(form)))
        });
        const data = await response.json().catch(() => ({}));

        if (!response.ok) {
            throw new Error(data.message || "Something went wrong. Please try again.");
        }

        location.href = mode === "login" ? "/" : "/login?registered";
    } catch (error) {
        errorBox.textContent = error.message;
        button.disabled = false;
    }
});
