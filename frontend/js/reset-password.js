(() => {
  let token = new URLSearchParams(window.location.hash.slice(1)).get("token") || "";
  window.history.replaceState(null, "", window.location.pathname);

  const form = document.getElementById("resetForm");
  const status = document.getElementById("resetStatus");
  const button = form.querySelector('button[type="submit"]');
  if (!/^[a-f0-9]{64}$/.test(token)) {
    status.textContent = "This reset link is invalid or expired. Request a new one.";
    button.disabled = true;
    return;
  }

  form.addEventListener("submit", async event => {
    event.preventDefault();
    const password = document.getElementById("newPassword").value;
    const confirmation = document.getElementById("confirmPassword").value;
    if (password !== confirmation) {
      status.textContent = "The passwords do not match.";
      return;
    }
    if (password.length < 8 || new TextEncoder().encode(password).length > 72) {
      status.textContent = "Choose a password with at least 8 characters and at most 72 UTF-8 bytes.";
      return;
    }
    button.disabled = true;
    status.textContent = "Updating password...";
    try {
      const response = await fetch("/api/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, password })
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Password could not be updated.");
      token = "";
      form.reset();
      form.hidden = true;
      status.textContent = result.message;
    } catch (error) {
      status.textContent = error.message || "Password could not be updated. Please try again.";
      button.disabled = false;
    }
  });
})();
