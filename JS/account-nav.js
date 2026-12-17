(function (window, document) {
    const accountLink = document.querySelector('.nav-cta[href*="Login.html"]');
    if (!accountLink) {
        return;
    }

    initializeAccountLink();

    document.addEventListener("pure-academy:profile-updated", function (event) {
        if (event.detail) {
            renderAccountLink(event.detail.name, event.detail.avatarPath).catch(function (error) {
                accountLink.title = `Account details could not load: ${error.message}`;
                console.error("Pure Academy account navigation could not load.", error);
            });
        }
    });

    async function initializeAccountLink() {
        try {
            const client = window.getPureAcademySupabase();
            const { data: sessionData, error: sessionError } = await client.auth.getSession();
            if (sessionError) {
                throw sessionError;
            }
            const user = sessionData.session && sessionData.session.user;
            if (!user) {
                return;
            }

            let profileResult = await client
                .from("student_profiles")
                .select("student_name, avatar_path")
                .eq("user_id", user.id)
                .maybeSingle();
            if (profileResult.error && isMissingAvatarColumn(profileResult.error)) {
                profileResult = await client.from("student_profiles")
                    .select("student_name")
                    .eq("user_id", user.id)
                    .maybeSingle();
            }
            if (profileResult.error) {
                throw profileResult.error;
            }
            const profile = profileResult.data;

            const name = profile && profile.student_name ||
                user.user_metadata && user.user_metadata.full_name ||
                user.email && user.email.split("@")[0] ||
                "Student";
            await renderAccountLink(name, profile && profile.avatar_path, client);
        } catch (error) {
            accountLink.title = `Account details could not load: ${error.message}`;
            console.error("Pure Academy account navigation could not load.", error);
        }
    }

    async function renderAccountLink(name, avatarPath, suppliedClient) {
        const client = suppliedClient || window.getPureAcademySupabase();
        const dashboardPath = window.location.pathname.toLowerCase().includes("/html/")
            ? "Student-Dashboard.html"
            : "HTML/Student-Dashboard.html";
        document.querySelectorAll('a[href*="Login.html"]').forEach(function (link) {
            if (link === accountLink) {
                return;
            }
            link.href = dashboardPath;
            link.removeAttribute("data-cms-key");
            link.textContent = "Open student dashboard";
            link.setAttribute("aria-label", "Open student dashboard");
        });
        const avatar = document.createElement("span");
        avatar.className = "account-nav-avatar";
        avatar.setAttribute("aria-hidden", "true");

        const initial = document.createElement("span");
        initial.textContent = String(name).trim().charAt(0).toUpperCase() || "S";
        avatar.appendChild(initial);

        if (avatarPath) {
            const { data, error } = await client.storage
                .from("student-avatars")
                .createSignedUrl(avatarPath, 3600);
            if (error) {
                throw error;
            }
            if (!data || !data.signedUrl) {
                throw new Error("Supabase did not return a profile picture link.");
            }
            const image = document.createElement("img");
            image.src = data.signedUrl;
            image.alt = "";
            avatar.replaceChildren(image);
        }

        accountLink.href = dashboardPath;
        accountLink.classList.add("account-nav-link");
        accountLink.removeAttribute("data-cms-key");
        accountLink.setAttribute("aria-label", `Student dashboard for ${name}`);
        accountLink.title = "Open student dashboard";
        accountLink.replaceChildren(avatar);
    }

    function isMissingAvatarColumn(error) {
        return error.code === "42703" ||
            /student_profiles\.avatar_path.*does not exist/i.test(error.message || "");
    }
})(window, document);
