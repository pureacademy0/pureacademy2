(function (window, document) {
    const form = document.getElementById("enrollment-form");
    const status = document.getElementById("enrollment-status");
    const panel = document.getElementById("enrollment-panel");
    const loginRequired = document.getElementById("login-required");
    const courseSelect = document.getElementById("enrollment-course");
    const paymentSelect = document.getElementById("payment-method");
    const paymentInstructions = document.getElementById("payment-instructions");
    const existingList = document.getElementById("existing-enrollments");
    if (!form || !status || !panel || !loginRequired) {
        return;
    }

    let client;
    let user;
    let courses = [];
    let paymentMethods = [];

    initialize();

    form.addEventListener("submit", async function (event) {
        event.preventDefault();
        await submitEnrollment();
    });

    courseSelect.addEventListener("change", updatePaymentInstructions);
    paymentSelect.addEventListener("change", updatePaymentInstructions);

    async function initialize() {
        try {
            client = window.getPureAcademySupabase();
            const { data: sessionData, error: sessionError } = await client.auth.getSession();
            if (sessionError) {
                throw sessionError;
            }

            user = sessionData.session && sessionData.session.user;
            if (!user) {
                loginRequired.hidden = false;
                setStatus("Sign in before submitting a payment reference.", "warning");
                return;
            }

            const { data: profile, error: profileError } = await client
                .from("student_profiles")
                .select("user_id")
                .eq("user_id", user.id)
                .maybeSingle();

            if (profileError) {
                throw profileError;
            }
            if (!profile) {
                loginRequired.hidden = false;
                setStatus("Complete your student information before enrolling.", "warning");
                return;
            }

            const [courseResult, paymentResult] = await Promise.all([
                client.from("courses")
                    .select("id, title, price_bdt")
                    .eq("active", true)
                    .order("sort_order", { ascending: true }),
                client.from("payment_methods")
                    .select("provider, receiver_number, account_type")
                    .eq("enabled", true)
                    .order("provider", { ascending: true })
            ]);

            if (courseResult.error) {
                throw courseResult.error;
            }
            if (paymentResult.error) {
                throw paymentResult.error;
            }

            courses = courseResult.data || [];
            paymentMethods = paymentResult.data || [];
            if (!courses.length) {
                throw new Error("No active courses are available for enrollment.");
            }
            if (!paymentMethods.length) {
                throw new Error("No mobile payment methods are currently available.");
            }
            populateOptions();
            panel.hidden = false;
            updatePaymentInstructions();
            await loadExistingEnrollments();
            setStatus("Choose a course and submit your mobile payment transaction details.", "success");
        } catch (error) {
            setStatus(`Enrollment could not be loaded: ${error.message}`, "error");
        }
    }

    function populateOptions() {
        const requestedCourse = new URLSearchParams(window.location.search).get("course");
        courses.forEach(function (course) {
            const option = document.createElement("option");
            option.value = course.id;
            option.textContent = `${course.title} — ৳ ${new Intl.NumberFormat("en-US").format(course.price_bdt)}`;
            courseSelect.appendChild(option);
        });

        if (courses.some(function (course) { return course.id === requestedCourse; })) {
            courseSelect.value = requestedCourse;
        }

        paymentMethods.forEach(function (method) {
            const option = document.createElement("option");
            option.value = method.provider;
            option.textContent = method.provider;
            paymentSelect.appendChild(option);
        });
    }

    function updatePaymentInstructions() {
        const course = courses.find(function (item) {
            return item.id === courseSelect.value;
        });
        const method = paymentMethods.find(function (item) {
            return item.provider === paymentSelect.value;
        });

        if (!course || !method) {
            paymentInstructions.textContent = "Choose a course and an available payment method to see payment instructions.";
            return;
        }

        paymentInstructions.textContent =
            `Send ৳ ${new Intl.NumberFormat("en-US").format(course.price_bdt)} to ${method.provider} ${method.account_type} number ${method.receiver_number}, then enter the transaction ID and sender number below.`;
    }

    async function submitEnrollment() {
        const button = form.querySelector('button[type="submit"]');
        const formData = new FormData(form);
        const course = courses.find(function (item) {
            return item.id === formData.get("course_id");
        });
        if (!course) {
            setStatus("Choose an active course before submitting.", "error");
            return;
        }

        button.disabled = true;
        setStatus("Submitting your payment reference...", "warning");
        try {
            const { data: sessionData, error: sessionError } = await client.auth.getSession();
            if (sessionError) {
                throw sessionError;
            }
            if (!sessionData.session || sessionData.session.user.id !== user.id) {
                throw new Error("Your sign-in expired. Sign in again before submitting.");
            }

            const { error } = await client.from("enrollments").insert({
                user_id: user.id,
                course_id: course.id,
                payment_method: formData.get("payment_method"),
                transaction_id: formData.get("transaction_id").trim(),
                sender_phone: formData.get("sender_phone").trim()
            });
            if (error) {
                throw error;
            }

            form.elements.namedItem("transaction_id").value = "";
            form.elements.namedItem("sender_phone").value = "";
            setStatus("Payment reference submitted. Enrollment stays pending until it is reviewed.", "success");
            await loadExistingEnrollments();
        } catch (error) {
            setStatus(`Enrollment submission failed: ${error.message}`, "error");
        } finally {
            button.disabled = false;
        }
    }

    async function loadExistingEnrollments() {
        const { data, error } = await client
            .from("enrollments")
            .select("course_id, payment_method, transaction_id, status, admin_note, created_at")
            .eq("user_id", user.id)
            .order("created_at", { ascending: false });

        if (error) {
            throw error;
        }

        existingList.replaceChildren();
        (data || []).forEach(function (enrollment) {
            const item = document.createElement("li");
            const course = courses.find(function (entry) {
                return entry.id === enrollment.course_id;
            });
            const title = document.createElement("strong");
            title.textContent = course ? course.title : enrollment.course_id;
            item.appendChild(title);

            const details = document.createElement("p");
            details.textContent =
                `${enrollment.payment_method} · Transaction: ${enrollment.transaction_id} · Status: ${enrollment.status}`;
            item.appendChild(details);

            if (enrollment.admin_note) {
                const note = document.createElement("p");
                note.textContent = `Admin note: ${enrollment.admin_note}`;
                item.appendChild(note);
            }
            if (enrollment.status === "approved") {
                const lessonsLink = document.createElement("a");
                lessonsLink.href = `Lessons.html?course=${encodeURIComponent(enrollment.course_id)}`;
                lessonsLink.textContent = "Start class";
                item.appendChild(lessonsLink);
            }
            existingList.appendChild(item);
        });
    }

    function setStatus(message, state) {
        status.textContent = message;
        status.className = `student-status${state ? ` is-${state}` : ""}`;
    }
})(window, document);
