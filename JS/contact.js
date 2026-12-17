(function () {
    const form = document.getElementById("contact-form");
    const status = document.getElementById("contact-status");
    const gmailFallback = document.getElementById("contact-gmail-fallback");
    if (!form || !status || !gmailFallback) {
        return;
    }

    form.addEventListener("submit", async function (event) {
        event.preventDefault();
        const button = form.querySelector('button[type="submit"]');
        const formData = new FormData(form);
        const gmailUrl = createGmailDraftUrl(formData);
        gmailFallback.href = gmailUrl.href;
        gmailFallback.hidden = true;
        button.disabled = true;
        status.textContent = "Saving your message...";

        try {
            const client = window.getPureAcademySupabase();
            const { error } = await client.from("contact_messages").insert({
                name: formData.get("name").trim(),
                email: formData.get("email").trim(),
                mobile: formData.get("mobile").trim(),
                subject: formData.get("subject").trim(),
                message: formData.get("message").trim()
            });

            if (error) {
                throw error;
            }

            status.textContent = "Your message is saved. Opening a Gmail draft so you can send it.";
            window.location.assign(gmailUrl.href);
        } catch (error) {
            status.textContent = `Your message could not be saved to the website: ${error.message}. You can still open a Gmail draft below.`;
            gmailFallback.hidden = false;
        } finally {
            button.disabled = false;
        }
    });

    function createGmailDraftUrl(formData) {
        const body = [
            `Name: ${formData.get("name")}`,
            `Email: ${formData.get("email")}`,
            `Mobile: ${formData.get("mobile")}`,
            "",
            formData.get("message")
        ].join("\n");
        const url = new URL("https://mail.google.com/mail/u/0/");
        url.searchParams.set("view", "cm");
        url.searchParams.set("fs", "1");
        url.searchParams.set("to", "pureacademy0@gmail.com");
        url.searchParams.set("su", formData.get("subject"));
        url.searchParams.set("body", body);
        return url;
    }
})();
