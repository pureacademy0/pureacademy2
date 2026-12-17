(function (window, document) {
    const layout = document.getElementById("dashboard-layout");
    const status = document.getElementById("dashboard-status");
    const sidebar = document.getElementById("dashboard-sidebar");
    const sidebarToggle = document.getElementById("sidebar-toggle");
    const mobileMenuToggle = document.getElementById("mobile-menu-toggle");
    const signOutButton = document.getElementById("dashboard-sign-out");
    const fileInput = document.getElementById("avatar-file-input");
    const uploadButton = document.getElementById("upload-avatar-button");
    const removeButton = document.getElementById("remove-avatar-button");
    let client;
    let user;
    let profile;
    let enrollments = [];
    let courses = [];
    let hasAvatarColumn = true;

    sidebarToggle.addEventListener("click", toggleSidebar);
    mobileMenuToggle.addEventListener("click", function () {
        layout.classList.toggle("is-mobile-open");
        sidebar.classList.toggle("is-mobile-open");
    });
    document.querySelectorAll("[data-dashboard-target]").forEach(function (link) {
        link.addEventListener("click", function () {
            document.querySelectorAll("[data-dashboard-target]").forEach(function (item) {
                item.classList.toggle("is-active", item === link);
            });
            if (window.innerWidth <= 650) {
                layout.classList.remove("is-mobile-open");
                sidebar.classList.remove("is-mobile-open");
            }
        });
    });
    uploadButton.addEventListener("click", function () { fileInput.click(); });
    fileInput.addEventListener("change", uploadAvatar);
    removeButton.addEventListener("click", removeAvatar);
    signOutButton.addEventListener("click", signOut);

    initialize();

    async function initialize() {
        try {
            client = window.getPureAcademySupabase();
            const { data: sessionData, error: sessionError } = await client.auth.getSession();
            if (sessionError) {
                throw sessionError;
            }
            user = sessionData.session && sessionData.session.user;
            if (!user) {
                const loginUrl = new URL("Login.html", window.location.href);
                loginUrl.searchParams.set("next", "Student-Dashboard.html");
                window.location.replace(loginUrl.href);
                return;
            }

            const [profileResult, enrollmentResult, courseResult] = await Promise.all([
                loadProfile(),
                client.from("enrollments")
                    .select("id, course_id, payment_method, transaction_id, status, admin_note, created_at")
                    .eq("user_id", user.id)
                    .order("created_at", { ascending: false }),
                client.from("courses").select("id, title, price_bdt").order("sort_order")
            ]);
            if (profileResult.error) {
                throw new Error(`Your profile could not be loaded: ${profileResult.error.message}`);
            }
            if (enrollmentResult.error) {
                throw new Error(`Your enrollments could not be loaded: ${enrollmentResult.error.message}`);
            }
            if (courseResult.error) {
                throw new Error(`Course details could not be loaded: ${courseResult.error.message}`);
            }

            profile = profileResult.data;
            enrollments = enrollmentResult.data || [];
            courses = courseResult.data || [];
            renderDashboard();
            if (!profile) {
                setStatus("Complete and save your student information before using all dashboard features.", "warning");
            } else if (!hasAvatarColumn) {
                setStatus("Dashboard loaded. Run the latest supabase/admin-panel.sql to enable profile pictures.", "warning");
            } else {
                setStatus("Your dashboard is up to date.", "success");
            }
        } catch (error) {
            setStatus(`Dashboard could not be loaded: ${error.message}`, "error");
        }
    }

    function renderDashboard() {
        const name = displayName();
        document.getElementById("welcome-name").textContent = firstName(name);
        document.getElementById("sidebar-name").textContent = name;
        document.getElementById("sidebar-email").textContent = user.email || "";
        document.getElementById("approved-count").textContent = String(
            enrollments.filter(function (item) { return item.status === "approved"; }).length
        );
        document.getElementById("pending-count").textContent = String(
            enrollments.filter(function (item) { return item.status === "pending"; }).length
        );
        document.getElementById("payment-count").textContent = String(enrollments.length);

        const details = profile || {};
        document.querySelectorAll("[data-profile-field]").forEach(function (element) {
            const key = element.dataset.profileField;
            element.textContent = key === "email"
                ? (details.email || user.email || "—")
                : (details[key] || "—");
        });
        setAvatarInitials(name);
        renderCourses();
        renderPayments();
        if (profile && profile.avatar_path) {
            showAvatar(profile.avatar_path).catch(function (error) {
                setStatus(`Profile picture could not be loaded: ${error.message}`, "error");
            });
        }
        removeButton.hidden = !profile || !profile.avatar_path;
        uploadButton.disabled = !profile || !hasAvatarColumn;
        if (!hasAvatarColumn) {
            uploadButton.title = "Run the latest supabase/admin-panel.sql to enable profile pictures.";
        }
    }

    function renderCourses() {
        const list = document.getElementById("course-list");
        list.replaceChildren();
        const visibleEnrollments = enrollments.filter(function (enrollment) {
            return enrollment.status === "approved" || enrollment.status === "pending";
        });
        if (!visibleEnrollments.length) {
            appendEmptyState(list, "No courses yet. Browse courses and submit a payment request to get started.");
            return;
        }
        visibleEnrollments.forEach(function (enrollment) {
            const course = courses.find(function (item) { return item.id === enrollment.course_id; });
            const article = document.createElement("article");
            article.className = "course-card";
            const copy = document.createElement("div");
            copy.className = "course-card-copy";
            const title = document.createElement("strong");
            title.textContent = course ? course.title : enrollment.course_id;
            const description = document.createElement("span");
            description.textContent = enrollment.status === "approved"
                ? `Enrolled · ৳ ${formatPrice(course && course.price_bdt)}`
                : `Payment submitted · ${formatDate(enrollment.created_at)}`;
            copy.append(title, description);
            article.appendChild(copy);
            if (enrollment.status === "approved") {
                const link = document.createElement("a");
                link.className = "course-card-link";
                link.href = `Lessons.html?course=${encodeURIComponent(enrollment.course_id)}`;
                link.textContent = "Start class";
                article.appendChild(link);
            } else {
                article.appendChild(makeStatusPill(enrollment.status));
            }
            list.appendChild(article);
        });
    }

    function renderPayments() {
        const list = document.getElementById("payment-list");
        list.replaceChildren();
        if (!enrollments.length) {
            appendEmptyState(list, "Payment requests will appear here after you submit one.");
            return;
        }
        enrollments.forEach(function (enrollment) {
            const course = courses.find(function (item) { return item.id === enrollment.course_id; });
            const article = document.createElement("article");
            article.className = "payment-card";
            const copy = document.createElement("div");
            copy.className = "payment-card-copy";
            const title = document.createElement("strong");
            title.textContent = course ? course.title : enrollment.course_id;
            const details = document.createElement("span");
            details.textContent = `${enrollment.payment_method} · Transaction: ${enrollment.transaction_id} · ${formatDate(enrollment.created_at)}`;
            copy.append(title, details);
            if (enrollment.admin_note) {
                const note = document.createElement("span");
                note.textContent = `Admin note: ${enrollment.admin_note}`;
                copy.appendChild(note);
            }
            article.append(copy, makeStatusPill(enrollment.status));
            list.appendChild(article);
        });
    }

    async function loadProfile() {
        let result = await client.from("student_profiles")
            .select("user_id, email, student_name, father_name, mother_name, parent_phone, address, course_interest, education_level, avatar_path, created_at")
            .eq("user_id", user.id)
            .maybeSingle();
        if (result.error && isMissingAvatarColumn(result.error)) {
            hasAvatarColumn = false;
            result = await client.from("student_profiles")
                .select("user_id, email, student_name, father_name, mother_name, parent_phone, address, course_interest, education_level, created_at")
                .eq("user_id", user.id)
                .maybeSingle();
        }
        return result;
    }

    function isMissingAvatarColumn(error) {
        return error.code === "42703" ||
            /student_profiles\.avatar_path.*does not exist/i.test(error.message || "");
    }

    async function uploadAvatar() {
        const file = fileInput.files && fileInput.files[0];
        fileInput.value = "";
        if (!file) {
            return;
        }
        if (!profile) {
            setStatus("Save your student information before adding a profile picture.", "warning");
            return;
        }
        if (file.size > 5 * 1024 * 1024) {
            setStatus("Choose an image smaller than 5 MB.", "error");
            return;
        }
        const extensions = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };
        const extension = extensions[file.type];
        if (!extension) {
            setStatus("Choose a JPG, PNG or WebP image.", "error");
            return;
        }

        uploadButton.disabled = true;
        setStatus("Uploading your profile picture...", "");
        const oldPath = profile.avatar_path;
        const newPath = `${user.id}/${Date.now()}.${extension}`;
        try {
            const { error: uploadError } = await client.storage
                .from("student-avatars")
                .upload(newPath, file, { contentType: file.type, upsert: false });
            if (uploadError) {
                throw uploadError;
            }

            const { error: profileError } = await client.from("student_profiles")
                .update({ avatar_path: newPath, updated_at: new Date().toISOString() })
                .eq("user_id", user.id);
            if (profileError) {
                const { error: cleanupError } = await client.storage.from("student-avatars").remove([newPath]);
                if (cleanupError) {
                    throw new Error(`${profileError.message}; uploaded file cleanup failed: ${cleanupError.message}`);
                }
                throw profileError;
            }

            profile.avatar_path = newPath;
            await showAvatar(newPath);
            removeButton.hidden = false;
            notifyAccountNavigation();
            if (oldPath) {
                const { error: removeOldError } = await client.storage.from("student-avatars").remove([oldPath]);
                if (removeOldError) {
                    setStatus(`Picture updated, but the previous file could not be removed: ${removeOldError.message}`, "warning");
                    return;
                }
            }
            setStatus("Profile picture updated.", "success");
        } catch (error) {
            setStatus(`Profile picture could not be updated: ${error.message}`, "error");
        } finally {
            uploadButton.disabled = false;
        }
    }

    async function removeAvatar() {
        if (!profile || !profile.avatar_path) {
            return;
        }
        const oldPath = profile.avatar_path;
        removeButton.disabled = true;
        setStatus("Removing your profile picture...", "");
        try {
            const { error: profileError } = await client.from("student_profiles")
                .update({ avatar_path: null, updated_at: new Date().toISOString() })
                .eq("user_id", user.id);
            if (profileError) {
                throw profileError;
            }
            profile.avatar_path = null;
            showInitials();
            removeButton.hidden = true;
            notifyAccountNavigation();
            const { error: removeError } = await client.storage.from("student-avatars").remove([oldPath]);
            if (removeError) {
                setStatus(`Picture removed from your profile, but its file could not be deleted: ${removeError.message}`, "warning");
                return;
            }
            setStatus("Profile picture removed. Your initials are now shown.", "success");
        } catch (error) {
            setStatus(`Profile picture could not be removed: ${error.message}`, "error");
        } finally {
            removeButton.disabled = false;
        }
    }

    async function showAvatar(path) {
        const { data, error } = await client.storage.from("student-avatars").createSignedUrl(path, 3600);
        if (error) {
            throw error;
        }
        if (!data || !data.signedUrl) {
            throw new Error("Supabase did not return a picture link.");
        }
        document.querySelectorAll(".avatar").forEach(function (container) {
            const image = container.querySelector("img");
            const initials = container.querySelector(".avatar-initials");
            image.src = data.signedUrl;
            image.hidden = false;
            initials.hidden = true;
        });
    }

    function setAvatarInitials(name) {
        const initial = firstName(name).slice(0, 1).toUpperCase() || "S";
        document.querySelectorAll(".avatar").forEach(function (container) {
            const initials = container.querySelector(".avatar-initials");
            initials.textContent = initial;
        });
    }

    function showInitials() {
        document.querySelectorAll(".avatar").forEach(function (container) {
            const image = container.querySelector("img");
            image.removeAttribute("src");
            image.hidden = true;
            container.querySelector(".avatar-initials").hidden = false;
        });
        setAvatarInitials(displayName());
    }

    function notifyAccountNavigation() {
        document.dispatchEvent(new CustomEvent("pure-academy:profile-updated", {
            detail: {
                name: displayName(),
                avatarPath: profile.avatar_path
            }
        }));
    }

    async function signOut() {
        signOutButton.disabled = true;
        try {
            const { error } = await client.auth.signOut();
            if (error) {
                throw error;
            }
            window.location.assign("Login.html");
        } catch (error) {
            setStatus(`Could not sign out: ${error.message}`, "error");
        } finally {
            signOutButton.disabled = false;
        }
    }

    function toggleSidebar() {
        const collapsed = layout.classList.toggle("is-collapsed");
        sidebarToggle.setAttribute("aria-expanded", String(!collapsed));
        sidebarToggle.setAttribute("aria-label", collapsed ? "Expand sidebar" : "Collapse sidebar");
        try {
            localStorage.setItem("pureAcademy.dashboardSidebarCollapsed", String(collapsed));
        } catch (error) {
            setStatus(`Sidebar preference could not be saved: ${error.message}`, "warning");
        }
    }

    function displayName() {
        return (profile && profile.student_name) ||
            (user.user_metadata && user.user_metadata.full_name) ||
            (user.email && user.email.split("@")[0]) ||
            "Student";
    }

    function firstName(name) {
        return String(name || "").trim().split(/\s+/)[0] || "Student";
    }

    function makeStatusPill(value) {
        const pill = document.createElement("span");
        pill.className = `status-pill is-${value}`;
        pill.textContent = value;
        return pill;
    }

    function makeEmptyState(message) {
        const element = document.createElement("p");
        element.className = "empty-state";
        element.textContent = message;
        return element;
    }

    function appendEmptyState(container, message) {
        container.appendChild(makeEmptyState(message));
    }

    function formatPrice(value) {
        return value == null ? "—" : new Intl.NumberFormat("en-US").format(value);
    }

    function formatDate(value) {
        return value ? new Date(value).toLocaleDateString() : "—";
    }

    function setStatus(message, state) {
        status.textContent = message;
        status.className = `dashboard-status${state ? ` is-${state}` : ""}`;
    }

    try {
        if (localStorage.getItem("pureAcademy.dashboardSidebarCollapsed") === "true") {
            layout.classList.add("is-collapsed");
            sidebarToggle.setAttribute("aria-expanded", "false");
            sidebarToggle.setAttribute("aria-label", "Expand sidebar");
        }
    } catch (error) {
        setStatus(`Sidebar preference could not be loaded: ${error.message}`, "warning");
    }
})(window, document);
