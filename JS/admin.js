(function (window, document) {
    const status = document.getElementById("admin-status");
    const app = document.getElementById("admin-app");
    const login = document.getElementById("admin-login");
    const signOutButton = document.getElementById("sign-out-button");
    const courseForm = document.getElementById("course-form");
    const lessonForm = document.getElementById("lesson-form");
    const data = {
        courses: [],
        lessons: [],
        enrollments: [],
        paymentMethods: [],
        profiles: [],
        messages: [],
        content: []
    };
    let client;

    document.getElementById("refresh-button").addEventListener("click", loadDashboard);
    document.getElementById("cancel-course-edit").addEventListener("click", resetCourseForm);
    document.getElementById("cancel-lesson-edit").addEventListener("click", resetLessonForm);
    courseForm.addEventListener("submit", saveCourse);
    lessonForm.addEventListener("submit", saveLesson);
    document.querySelector('[name="course_id"]', lessonForm).addEventListener("change", updateLessonOrder);
    signOutButton.addEventListener("click", signOut);

    initialize();

    async function initialize() {
        try {
            client = window.getPureAcademySupabase();
            const { data: sessionData, error: sessionError } = await client.auth.getSession();
            if (sessionError) {
                throw sessionError;
            }
            if (!sessionData.session) {
                showLogin("Sign in with the Supabase account that has admin access.");
                return;
            }

            const { data: adminRecord, error: adminError } = await client
                .from("admin_users")
                .select("user_id")
                .eq("user_id", sessionData.session.user.id)
                .maybeSingle();
            if (adminError) {
                throw new Error(`Admin access check failed. Run supabase/admin-panel.sql and authorize your account. ${adminError.message}`);
            }
            if (!adminRecord) {
                showLogin("This account is not authorized as an admin. Ask the project owner to grant access in Supabase.");
                return;
            }

            app.hidden = false;
            signOutButton.hidden = false;
            setNotice("Admin access verified.", "success");
            await loadDashboard();
        } catch (error) {
            setNotice(`Admin panel could not be loaded: ${error.message}`, "error");
        }
    }

    async function loadDashboard() {
        setNotice("Loading admin data...", "");
        try {
            const results = await Promise.all([
                client.from("courses").select("*").order("sort_order").order("title"),
                client.from("course_lessons").select("*").order("course_id").order("lesson_order"),
                client.from("enrollments")
                    .select("id, user_id, course_id, payment_method, transaction_id, sender_phone, status, admin_note, created_at, reviewed_at")
                    .order("created_at", { ascending: false }),
                client.from("payment_methods").select("*").order("provider"),
                client.from("student_profiles")
                    .select("user_id, email, student_name, father_name, mother_name, parent_phone, address, course_interest, education_level, consent_at, created_at")
                    .order("created_at", { ascending: false }),
                client.from("contact_messages")
                    .select("id, name, email, mobile, subject, message, status, created_at")
                    .order("created_at", { ascending: false }),
                client.from("site_content")
                    .select("page_slug, content_key, content_value, content_type")
                    .order("page_slug").order("content_key")
            ]);
            const labels = ["courses", "lessons", "enrollments", "payment methods", "student profiles", "contact messages", "website content"];
            results.forEach(function (result, index) {
                if (result.error) {
                    throw new Error(`Could not load ${labels[index]}: ${result.error.message}`);
                }
            });

            data.courses = results[0].data || [];
            data.lessons = results[1].data || [];
            data.enrollments = results[2].data || [];
            data.paymentMethods = results[3].data || [];
            data.profiles = results[4].data || [];
            data.messages = results[5].data || [];
            data.content = results[6].data || [];
            renderDashboard();
            setNotice("Admin data is up to date.", "success");
        } catch (error) {
            setNotice(`Admin data could not be loaded: ${error.message}`, "error");
        }
    }

    function renderDashboard() {
        renderStats();
        renderCourses();
        renderCourseOptions();
        renderLessons();
        renderPayments();
        renderPaymentMethods();
        renderStudents();
        renderMessages();
        renderContent();
    }

    function renderStats() {
        const stats = [
            ["Courses", data.courses.length],
            ["Published lessons", data.lessons.filter(function (lesson) { return lesson.published; }).length],
            ["Pending payments", data.enrollments.filter(function (item) { return item.status === "pending"; }).length],
            ["Student profiles", data.profiles.length],
            ["New messages", data.messages.filter(function (item) { return item.status === "new"; }).length]
        ];
        const container = document.getElementById("overview-stats");
        container.replaceChildren();
        stats.forEach(function (item) {
            const card = document.createElement("div");
            card.className = "stat-card";
            const count = document.createElement("strong");
            count.textContent = String(item[1]);
            const label = document.createElement("span");
            label.textContent = item[0];
            card.append(count, label);
            container.appendChild(card);
        });
    }

    function renderCourses() {
        const body = document.getElementById("courses-table");
        body.replaceChildren();
        data.courses.forEach(function (course) {
            const row = document.createElement("tr");
            const title = document.createElement("td");
            const strong = document.createElement("strong");
            strong.textContent = course.title;
            const id = document.createElement("small");
            id.textContent = course.id;
            title.append(strong, id);
            row.appendChild(title);
            row.appendChild(cell(`৳ ${formatNumber(course.price_bdt)}`));
            row.appendChild(cell(String(data.lessons.filter(function (lesson) { return lesson.course_id === course.id; }).length)));
            row.appendChild(cell(course.active ? "Active" : "Hidden"));
            const actions = document.createElement("td");
            const button = makeButton("Edit", "button small secondary", function () { editCourse(course); });
            actions.appendChild(button);
            row.appendChild(actions);
            body.appendChild(row);
        });
        if (!data.courses.length) {
            addEmptyRow(body, 5, "No courses found.");
        }
    }

    function saveCourse(event) {
        event.preventDefault();
        submitForm(courseForm, "course-status", async function (formData) {
            const originalId = formData.get("original_id");
            const course = {
                id: formData.get("id").trim(),
                title: formData.get("title").trim(),
                description: formData.get("description").trim(),
                price_bdt: Number(formData.get("price_bdt")),
                image_path: formData.get("image_path").trim() || null,
                active: formData.has("active"),
                sort_order: Number(formData.get("sort_order"))
            };
            const result = originalId
                ? await client.from("courses").update(course).eq("id", originalId)
                : await client.from("courses").insert(course);
            if (result.error) {
                throw result.error;
            }
            resetCourseForm();
            await loadDashboard();
            return "Course saved.";
        });
    }

    function editCourse(course) {
        const form = courseForm.elements;
        form.namedItem("original_id").value = course.id;
        form.namedItem("id").value = course.id;
        form.namedItem("id").readOnly = true;
        form.namedItem("title").value = course.title;
        form.namedItem("description").value = course.description || "";
        form.namedItem("price_bdt").value = course.price_bdt;
        form.namedItem("image_path").value = course.image_path || "";
        form.namedItem("sort_order").value = course.sort_order;
        form.namedItem("active").checked = course.active;
        document.getElementById("course-form-title").textContent = `Edit: ${course.title}`;
        document.getElementById("cancel-course-edit").hidden = false;
        courseForm.scrollIntoView({ behavior: "smooth", block: "start" });
    }

    function resetCourseForm() {
        courseForm.reset();
        courseForm.elements.namedItem("original_id").value = "";
        courseForm.elements.namedItem("id").readOnly = false;
        courseForm.elements.namedItem("active").checked = true;
        courseForm.elements.namedItem("sort_order").value = "0";
        document.getElementById("course-form-title").textContent = "Add a course";
        document.getElementById("cancel-course-edit").hidden = true;
        setFormStatus("course-status", "", "");
    }

    function renderCourseOptions() {
        const select = lessonForm.elements.namedItem("course_id");
        const current = select.value;
        select.replaceChildren();
        data.courses.forEach(function (course) {
            const option = document.createElement("option");
            option.value = course.id;
            option.textContent = course.title;
            select.appendChild(option);
        });
        if (data.courses.some(function (course) { return course.id === current; })) {
            select.value = current;
        }
        updateLessonOrder();
    }

    function renderLessons() {
        const body = document.getElementById("lessons-table");
        body.replaceChildren();
        data.lessons.forEach(function (lesson) {
            const row = document.createElement("tr");
            row.appendChild(cell(courseTitle(lesson.course_id)));
            row.appendChild(cell(lesson.subject || "General"));
            row.appendChild(cell(`${lesson.lesson_order}. ${lesson.title}`));
            row.appendChild(cell(lesson.storage_path ? lesson.storage_path.split("/").pop() : "No video"));
            row.appendChild(cell(lesson.published ? "Published" : "Draft"));
            const actions = document.createElement("td");
            actions.appendChild(makeButton("Edit", "button small secondary", function () { editLesson(lesson); }));
            actions.appendChild(makeButton("Delete", "button small danger", function () { deleteLesson(lesson); }));
            row.appendChild(actions);
            body.appendChild(row);
        });
        if (!data.lessons.length) {
            addEmptyRow(body, 6, "No lessons yet. Add one above.");
        }
    }

    async function saveLesson(event) {
        event.preventDefault();
        const submitButton = lessonForm.querySelector('button[type="submit"]');
        submitButton.disabled = true;
        setFormStatus("lesson-status", "Saving lesson...", "");
        let uploadedPath = null;
        let savePhase = "lesson record save";
        try {
            const formData = new FormData(lessonForm);
            const courseId = formData.get("course_id");
            const lessonId = formData.get("lesson_id");
            const currentLesson = data.lessons.find(function (item) { return item.id === lessonId; });
            const file = formData.get("video");
            let storagePath = currentLesson ? currentLesson.storage_path : null;

            if (file && file.size) {
                savePhase = "video upload";
                if (file.size > 50 * 1024 * 1024) {
                    throw new Error("Video is larger than 50 MB. Compress it or use a shorter lesson clip.");
                }
                if (!/\.(mp4|webm|ogg)$/i.test(file.name)) {
                    throw new Error("Choose an MP4, WebM or OGG video file.");
                }
                const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "-");
                uploadedPath = `${courseId}/${Date.now()}-${safeName}`;
                const { error: uploadError } = await client.storage.from("course-content").upload(uploadedPath, file, {
                    contentType: file.type || "application/octet-stream",
                    upsert: false
                });
                if (uploadError) {
                    throw uploadError;
                }
                storagePath = uploadedPath;
            }

            savePhase = "lesson record save";
            const lesson = {
                course_id: courseId,
                subject: formData.get("subject").trim(),
                title: formData.get("title").trim(),
                lesson_order: Number(formData.get("lesson_order")),
                body: formData.get("body").trim(),
                storage_path: storagePath,
                published: formData.has("published")
            };
            const result = lessonId
                ? await client.from("course_lessons").update(lesson).eq("id", lessonId)
                : await client.from("course_lessons").insert(lesson);
            if (result.error) {
                if (uploadedPath) {
                    const { error: cleanupError } = await client.storage.from("course-content").remove([uploadedPath]);
                    if (cleanupError) {
                        throw new Error(`${result.error.message}; uploaded video cleanup also failed: ${cleanupError.message}`);
                    }
                }
                throw result.error;
            }
            resetLessonForm();
            await loadDashboard();
            setFormStatus("lesson-status", "Lesson saved.", "success");
        } catch (error) {
            const message = error.message || String(error);
            const rlsHelp = /row-level security policy/i.test(message)
                ? " Check that this signed-in account is in public.admin_users and run the latest supabase/admin-panel.sql in Supabase SQL Editor."
                : "";
            setFormStatus("lesson-status", `${savePhase} failed: ${message}.${rlsHelp}`, "error");
        } finally {
            submitButton.disabled = false;
        }
    }

    function editLesson(lesson) {
        const form = lessonForm.elements;
        form.namedItem("lesson_id").value = lesson.id;
        form.namedItem("course_id").value = lesson.course_id;
        form.namedItem("subject").value = lesson.subject || "General";
        form.namedItem("title").value = lesson.title;
        form.namedItem("lesson_order").value = lesson.lesson_order;
        form.namedItem("body").value = lesson.body || "";
        form.namedItem("published").checked = lesson.published;
        document.getElementById("lesson-form-title").textContent = `Edit: ${lesson.title}`;
        document.getElementById("cancel-lesson-edit").hidden = false;
        const currentVideo = document.getElementById("current-video");
        currentVideo.hidden = !lesson.storage_path;
        currentVideo.textContent = lesson.storage_path ? `Current video: ${lesson.storage_path}` : "";
        lessonForm.scrollIntoView({ behavior: "smooth", block: "start" });
    }

    async function deleteLesson(lesson) {
        if (!window.confirm(`Delete "${lesson.title}"? This cannot be undone.`)) {
            return;
        }
        const { error } = await client.from("course_lessons").delete().eq("id", lesson.id);
        if (error) {
            setNotice(`Lesson could not be deleted: ${error.message}`, "error");
            return;
        }
        if (lesson.storage_path) {
            const { error: storageError } = await client.storage.from("course-content").remove([lesson.storage_path]);
            if (storageError) {
                setNotice(`Lesson was deleted, but its video file could not be removed: ${storageError.message}`, "error");
                await loadDashboard();
                return;
            }
        }
        if (lessonForm.elements.namedItem("lesson_id").value === lesson.id) {
            resetLessonForm();
        }
        await loadDashboard();
    }

    function resetLessonForm() {
        lessonForm.reset();
        lessonForm.elements.namedItem("lesson_id").value = "";
        lessonForm.elements.namedItem("subject").value = "General";
        lessonForm.elements.namedItem("lesson_order").value = String(nextLessonOrder(lessonForm.elements.namedItem("course_id").value));
        document.getElementById("lesson-form-title").textContent = "Add a lesson";
        document.getElementById("cancel-lesson-edit").hidden = true;
        document.getElementById("current-video").hidden = true;
        document.getElementById("current-video").textContent = "";
        setFormStatus("lesson-status", "", "");
    }

    function updateLessonOrder() {
        if (!lessonForm.elements.namedItem("lesson_id").value) {
            lessonForm.elements.namedItem("lesson_order").value = String(nextLessonOrder(lessonForm.elements.namedItem("course_id").value));
        }
    }

    function nextLessonOrder(courseId) {
        return data.lessons.filter(function (lesson) { return lesson.course_id === courseId; })
            .reduce(function (max, lesson) { return Math.max(max, lesson.lesson_order); }, 0) + 1;
    }

    function renderPayments() {
        const body = document.getElementById("payments-table");
        body.replaceChildren();
        data.enrollments.forEach(function (enrollment) {
            const profile = data.profiles.find(function (item) { return item.user_id === enrollment.user_id; });
            const row = document.createElement("tr");
            const student = document.createElement("td");
            const name = document.createElement("strong");
            name.textContent = profile ? profile.student_name : "Student profile unavailable";
            const email = document.createElement("small");
            email.textContent = profile ? profile.email || enrollment.user_id : enrollment.user_id;
            student.append(name, email);
            row.appendChild(student);
            row.appendChild(cell(courseTitle(enrollment.course_id)));
            const payment = document.createElement("td");
            payment.textContent = `${enrollment.payment_method} · Txn: ${enrollment.transaction_id} · ${enrollment.sender_phone}`;
            row.appendChild(payment);
            const review = document.createElement("td");
            const note = document.createElement("textarea");
            note.rows = 2;
            note.maxLength = 1000;
            note.placeholder = "Optional note to student";
            note.value = enrollment.admin_note || "";
            review.append(document.createTextNode(enrollment.status), document.createElement("br"), note);
            row.appendChild(review);
            const actions = document.createElement("td");
            if (enrollment.status === "pending") {
                actions.appendChild(makeButton("Approve", "button small", function () {
                    reviewEnrollment(enrollment, "approved", note.value);
                }));
                actions.appendChild(makeButton("Reject", "button small danger", function () {
                    reviewEnrollment(enrollment, "rejected", note.value);
                }));
            } else {
                actions.appendChild(makeButton("Save note", "button small secondary", function () {
                    reviewEnrollment(enrollment, enrollment.status, note.value);
                }));
            }
            row.appendChild(actions);
            body.appendChild(row);
        });
        if (!data.enrollments.length) {
            addEmptyRow(body, 5, "No payment submissions yet.");
        }
    }

    async function reviewEnrollment(enrollment, newStatus, note) {
        const { error } = await client.from("enrollments").update({
            status: newStatus,
            admin_note: note.trim() || null,
            reviewed_at: new Date().toISOString()
        }).eq("id", enrollment.id);
        if (error) {
            setNotice(`Payment review could not be saved: ${error.message}`, "error");
            return;
        }
        await loadDashboard();
    }

    function renderPaymentMethods() {
        const body = document.getElementById("payment-methods-table");
        body.replaceChildren();
        data.paymentMethods.forEach(function (method) {
            const row = document.createElement("tr");
            row.appendChild(cell(method.provider));
            const numberCell = document.createElement("td");
            const number = document.createElement("input");
            number.value = method.receiver_number;
            number.maxLength = 32;
            number.setAttribute("aria-label", `${method.provider} receiver number`);
            numberCell.appendChild(number);
            row.appendChild(numberCell);
            const typeCell = document.createElement("td");
            const type = document.createElement("select");
            ["personal", "merchant"].forEach(function (value) {
                const option = document.createElement("option");
                option.value = value;
                option.textContent = value;
                type.appendChild(option);
            });
            type.value = method.account_type;
            typeCell.appendChild(type);
            row.appendChild(typeCell);
            const enabledCell = document.createElement("td");
            const enabled = document.createElement("input");
            enabled.type = "checkbox";
            enabled.checked = method.enabled;
            enabledCell.appendChild(enabled);
            row.appendChild(enabledCell);
            const actionCell = document.createElement("td");
            actionCell.appendChild(makeButton("Save", "button small", async function () {
                const { error } = await client.from("payment_methods").update({
                    receiver_number: number.value.trim(),
                    account_type: type.value,
                    enabled: enabled.checked
                }).eq("provider", method.provider);
                if (error) {
                    setNotice(`Payment number could not be saved: ${error.message}`, "error");
                    return;
                }
                await loadDashboard();
            }));
            row.appendChild(actionCell);
            body.appendChild(row);
        });
        if (!data.paymentMethods.length) {
            addEmptyRow(body, 5, "No payment methods configured.");
        }
    }

    function renderStudents() {
        const body = document.getElementById("students-table");
        body.replaceChildren();
        data.profiles.forEach(function (profile) {
            const row = document.createElement("tr");
            const nameCell = document.createElement("td");
            const name = document.createElement("strong");
            name.textContent = profile.student_name || "Unnamed student";
            nameCell.appendChild(name);
            row.appendChild(nameCell);
            row.appendChild(cell(profile.email || "—"));
            row.appendChild(cell(profile.parent_phone || "—"));
            row.appendChild(cell(profile.course_interest || "—"));
            row.appendChild(cell(formatDate(profile.created_at)));
            const detailsCell = document.createElement("td");
            const details = document.createElement("details");
            const summary = document.createElement("summary");
            summary.textContent = "View details";
            details.appendChild(summary);
            [
                ["Father", profile.father_name],
                ["Mother", profile.mother_name],
                ["Parent phone", profile.parent_phone],
                ["Address", profile.address],
                ["Course interest", profile.course_interest],
                ["Education", profile.education_level],
                ["Consent recorded", profile.consent_at ? formatDate(profile.consent_at) : "—"]
            ].forEach(function (field) {
                const detail = document.createElement("p");
                const label = document.createElement("strong");
                label.textContent = `${field[0]}: `;
                const value = document.createElement("span");
                value.textContent = field[1] || "—";
                detail.append(label, value);
                details.appendChild(detail);
            });
            detailsCell.appendChild(details);
            row.appendChild(detailsCell);
            body.appendChild(row);
        });
        if (!data.profiles.length) {
            addEmptyRow(body, 6, "No student profiles found.");
        }
    }

    function renderMessages() {
        const body = document.getElementById("messages-table");
        body.replaceChildren();
        data.messages.forEach(function (message) {
            const row = document.createElement("tr");
            row.appendChild(cell(formatDate(message.created_at)));
            const contact = document.createElement("td");
            const name = document.createElement("strong");
            name.textContent = message.name;
            const detail = document.createElement("small");
            detail.textContent = `${message.email} · ${message.mobile}`;
            contact.append(name, detail);
            row.appendChild(contact);
            const messageCell = document.createElement("td");
            const subject = document.createElement("strong");
            subject.textContent = message.subject;
            const text = document.createElement("p");
            text.textContent = message.message;
            messageCell.append(subject, text);
            row.appendChild(messageCell);
            const statusCell = document.createElement("td");
            const select = document.createElement("select");
            ["new", "read", "replied", "closed"].forEach(function (value) {
                const option = document.createElement("option");
                option.value = value;
                option.textContent = value;
                select.appendChild(option);
            });
            select.value = message.status;
            statusCell.appendChild(select);
            statusCell.appendChild(makeButton("Save", "button small secondary", async function () {
                const { error } = await client.from("contact_messages").update({ status: select.value }).eq("id", message.id);
                if (error) {
                    setNotice(`Message status could not be saved: ${error.message}`, "error");
                    return;
                }
                await loadDashboard();
            }));
            row.appendChild(statusCell);
            body.appendChild(row);
        });
        if (!data.messages.length) {
            addEmptyRow(body, 4, "No contact messages found.");
        }
    }

    function renderContent() {
        const list = document.getElementById("content-list");
        list.replaceChildren();
        data.content.forEach(function (item) {
            const form = document.createElement("form");
            form.className = "content-item";
            const key = document.createElement("div");
            key.className = "content-key";
            key.textContent = `${item.page_slug} / ${item.content_key} (${item.content_type})`;
            const label = document.createElement("label");
            label.textContent = "Content value";
            const input = document.createElement("input");
            input.value = item.content_value;
            input.maxLength = 5000;
            label.appendChild(input);
            const save = makeButton("Save", "button small", async function () {
                const { error } = await client.from("site_content")
                    .update({ content_value: input.value })
                    .eq("page_slug", item.page_slug)
                    .eq("content_key", item.content_key);
                if (error) {
                    setNotice(`Website content could not be saved: ${error.message}`, "error");
                    return;
                }
                item.content_value = input.value;
                setNotice(`Saved ${item.page_slug} / ${item.content_key}.`, "success");
            });
            form.addEventListener("submit", function (event) { event.preventDefault(); save.click(); });
            form.append(key, label, save);
            list.appendChild(form);
        });
        if (!data.content.length) {
            const empty = document.createElement("p");
            empty.className = "muted";
            empty.textContent = "No CMS content rows found.";
            list.appendChild(empty);
        }
    }

    async function submitForm(form, statusId, operation) {
        const button = form.querySelector('button[type="submit"]');
        button.disabled = true;
        setFormStatus(statusId, "Saving...", "");
        try {
            const message = await operation(new FormData(form));
            setFormStatus(statusId, message, "success");
        } catch (error) {
            setFormStatus(statusId, `Could not save: ${error.message}`, "error");
        } finally {
            button.disabled = false;
        }
    }

    async function signOut() {
        const { error } = await client.auth.signOut();
        if (error) {
            setNotice(`Could not sign out: ${error.message}`, "error");
            return;
        }
        window.location.assign("Login.html");
    }

    function showLogin(message) {
        login.hidden = false;
        signOutButton.hidden = false;
        setNotice(message, "");
    }

    function setNotice(message, type) {
        status.textContent = message;
        status.className = `notice${type ? ` is-${type}` : ""}`;
    }

    function setFormStatus(id, message, type) {
        const element = document.getElementById(id);
        element.textContent = message;
        element.className = `form-status${type ? ` is-${type}` : ""}`;
    }

    function makeButton(text, className, action) {
        const button = document.createElement("button");
        button.type = "button";
        button.className = className;
        button.textContent = text;
        button.addEventListener("click", action);
        return button;
    }

    function cell(text) {
        const element = document.createElement("td");
        element.textContent = text == null || text === "" ? "—" : String(text);
        return element;
    }

    function addEmptyRow(body, columns, message) {
        const row = document.createElement("tr");
        const cellElement = document.createElement("td");
        cellElement.className = "empty-row";
        cellElement.colSpan = columns;
        cellElement.textContent = message;
        row.appendChild(cellElement);
        body.appendChild(row);
    }

    function courseTitle(courseId) {
        const course = data.courses.find(function (item) { return item.id === courseId; });
        return course ? course.title : courseId;
    }

    function formatNumber(value) {
        return new Intl.NumberFormat("en-US").format(value);
    }

    function formatDate(value) {
        return value ? new Date(value).toLocaleString() : "—";
    }
})(window, document);
