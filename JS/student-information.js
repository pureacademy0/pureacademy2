const studentProfilePrefix = "pureAcademy.studentProfile.";
const pendingStudentIdKey = "pureAcademy.pendingStudentId";
const studentForm = document.getElementById("student-information-form");
const studentStatus = document.getElementById("student-status");
const saveStudentButton = document.getElementById("save-student-button");
const signOutButton = document.getElementById("sign-out-button");
const deleteLocalCopyButton = document.getElementById("delete-local-copy");
let supabaseClient = null;
let activeUser = null;
let activeUserId = "";
let activeEmail = "";
let localProfileKey = "";
let hasAvatarColumn = true;

initializeStudentPage();

studentForm.addEventListener("submit", function (event) {
    event.preventDefault();
    saveStudentProfile();
});

signOutButton.addEventListener("click", function () {
    signOutStudent();
});

deleteLocalCopyButton.addEventListener("click", function () {
    deleteLocalProfileCopy();
});

async function initializeStudentPage() {
    try {
        supabaseClient = window.getPureAcademySupabase();
    } catch (error) {
        setStatus(error.message, "error");
    }

    if (supabaseClient) {
        try {
            const { data, error } = await supabaseClient.auth.getSession();
            if (error) {
                setStatus(`Unable to check your sign-in: ${error.message}`, "error");
            } else if (data.session) {
                activeUser = data.session.user;
                signOutButton.hidden = false;
            }
        } catch (error) {
            setStatus(`Unable to check your sign-in: ${error.message}`, "error");
        }
    }

    activeUserId = activeUser ? activeUser.id : localStorage.getItem(pendingStudentIdKey) || "";
    if (!activeUserId) {
        setStatus("Sign up or log in before entering student information.", "error");
        studentForm.querySelectorAll("input, select, textarea, button[type='submit']").forEach(function (field) {
            field.disabled = true;
        });
        return;
    }

    localProfileKey = `${studentProfilePrefix}${activeUserId}`;
    activeEmail = activeUser ? activeUser.email || "" : "";

    try {
        const localProfile = readLocalProfile();
        let profile = localProfile || {};
        let loadWarning = "";

        if (activeUser) {
            activeEmail = activeUser.email || "";
            profile.email = activeEmail;
            profile.student_name = profile.student_name ||
                (activeUser.user_metadata && activeUser.user_metadata.full_name) || "";

            let profileResult = await supabaseClient
                .from("student_profiles")
                .select("student_name, father_name, mother_name, parent_phone, address, course_interest, education_level, avatar_path, consent_at")
                .eq("user_id", activeUserId)
                .maybeSingle();

            if (profileResult.error && isMissingAvatarColumn(profileResult.error)) {
                hasAvatarColumn = false;
                profileResult = await supabaseClient
                    .from("student_profiles")
                    .select("student_name, father_name, mother_name, parent_phone, address, course_interest, education_level, consent_at")
                    .eq("user_id", activeUserId)
                    .maybeSingle();
                loadWarning = "Profile-picture storage is not set up yet. Run the latest supabase/admin-panel.sql to enable it.";
            }

            if (profileResult.error) {
                loadWarning = `Could not load online profile: ${profileResult.error.message}`;
            } else if (profileResult.data) {
                profile = { ...profile, ...profileResult.data, email: activeEmail, user_id: activeUserId };
            }
        } else {
            activeEmail = profile.email || "";
        }

        if (supabaseClient) {
            const courseWarning = await loadCourseInterestOptions();
            if (courseWarning) {
                loadWarning = loadWarning ? `${loadWarning} ${courseWarning}` : courseWarning;
            }
        }

        fillStudentForm(profile);

        if (activeUser && Object.keys(profile).length) {
            try {
                saveLocalProfile(profile);
            } catch (error) {
                loadWarning = `Could not save your browser copy: ${error.message}`;
            }
        }

        if (loadWarning) {
            setStatus(loadWarning, "error");
        } else if (activeUser) {
            setStatus("Your account is signed in. Complete or update your student details.", "success");
        } else {
            setStatus("Complete the form now; it will stay in this browser until you verify your email and log in.", "warning");
        }
    } catch (error) {
        setStatus(`Unable to load your saved student details: ${error.message}`, "error");
    }
}

function readLocalProfile() {
    const savedProfile = localStorage.getItem(localProfileKey);
    return savedProfile ? JSON.parse(savedProfile) : null;
}

function saveLocalProfile(profile) {
    localStorage.setItem(localProfileKey, JSON.stringify(profile));
}

function fillStudentForm(profile) {
    studentForm.elements.namedItem("student_name").value = profile.student_name || "";
    studentForm.elements.namedItem("email").value = activeEmail || profile.email || "";
    studentForm.elements.namedItem("father_name").value = profile.father_name || "";
    studentForm.elements.namedItem("mother_name").value = profile.mother_name || "";
    studentForm.elements.namedItem("parent_phone").value = profile.parent_phone || "";
    studentForm.elements.namedItem("address").value = profile.address || "";
    const courseInterest = profile.course_interest || "";
    const courseSelect = studentForm.elements.namedItem("course_interest");
    if (courseInterest && !Array.from(courseSelect.options).some(function (option) {
        return option.value === courseInterest;
    })) {
        const savedOption = document.createElement("option");
        savedOption.value = courseInterest;
        savedOption.textContent = courseInterest;
        courseSelect.appendChild(savedOption);
    }
    courseSelect.value = courseInterest;
    studentForm.elements.namedItem("education_level").value = profile.education_level || "";
    studentForm.elements.namedItem("data_consent").checked = Boolean(profile.consent_at);
}

async function loadCourseInterestOptions() {
    try {
        const { data, error } = await supabaseClient
            .from("courses")
            .select("title")
            .eq("active", true)
            .order("sort_order", { ascending: true });
        if (error) {
            return `Could not load the latest course choices: ${error.message}`;
        }
        if (!data || !data.length) {
            return "No active course choices were returned; the current choices were kept.";
        }

        const courseSelect = studentForm.elements.namedItem("course_interest");
        while (courseSelect.options.length > 1) {
            courseSelect.remove(1);
        }
        data.forEach(function (course) {
            const option = document.createElement("option");
            option.value = course.title;
            option.textContent = course.title;
            courseSelect.appendChild(option);
        });
        return "";
    } catch (error) {
        return `Could not load the latest course choices: ${error.message}`;
    }
}

async function saveStudentProfile() {
    const formData = new FormData(studentForm);
    const profile = {
        user_id: activeUserId,
        student_name: formData.get("student_name").trim(),
        email: activeEmail,
        father_name: formData.get("father_name").trim(),
        mother_name: formData.get("mother_name").trim(),
        parent_phone: formData.get("parent_phone").trim(),
        address: formData.get("address").trim(),
        course_interest: formData.get("course_interest"),
        education_level: formData.get("education_level"),
        consent_at: new Date().toISOString()
    };

    saveStudentButton.disabled = true;
    setStatus("Saving your student details on this browser...", "warning");

    try {
        saveLocalProfile(profile);
    } catch (error) {
        setStatus(`Could not save your browser copy: ${error.message}`, "error");
        saveStudentButton.disabled = false;
        return;
    }

    if (!supabaseClient) {
        setStatus("Saved on this browser only. Configure Supabase and log in to save these details to your online account.", "error");
        saveStudentButton.disabled = false;
        return;
    }

    try {
        const { data, error: sessionError } = await supabaseClient.auth.getSession();
        if (sessionError) {
            setStatus(`Saved on this browser, but could not verify your sign-in: ${sessionError.message}`, "error");
            return;
        }

        if (!data.session || data.session.user.id !== activeUserId) {
            setStatus("Saved on this browser only. Verify your email and log in to save these details to your online account.", "warning");
            return;
        }

        const onlineProfile = {
                user_id: activeUserId,
                email: activeEmail,
                student_name: profile.student_name,
                father_name: profile.father_name,
                mother_name: profile.mother_name,
                parent_phone: profile.parent_phone,
                address: profile.address,
                course_interest: profile.course_interest,
                education_level: profile.education_level || null,
                consent_at: profile.consent_at,
                updated_at: new Date().toISOString()
        };
        if (hasAvatarColumn) {
            onlineProfile.avatar_path = profile.avatar_path || null;
        }

        const { error } = await supabaseClient
            .from("student_profiles")
            .upsert(onlineProfile, { onConflict: "user_id" });

        if (error) {
            setStatus(`Saved on this browser, but the online save failed: ${error.message}`, "error");
            return;
        }

        localStorage.removeItem(pendingStudentIdKey);
        setStatus("Student information saved to this browser and your private online account.", "success");
        window.setTimeout(function () {
            window.location.assign("Student-Dashboard.html");
        }, 700);
    } catch (error) {
        setStatus(`Saved on this browser, but the online save failed: ${error.message}`, "error");
    } finally {
        saveStudentButton.disabled = false;
    }
}

async function signOutStudent() {
    if (!supabaseClient) {
        setStatus("Supabase is not configured, so sign out is unavailable.", "error");
        return;
    }

    signOutButton.disabled = true;
    try {
        const { error } = await supabaseClient.auth.signOut();
        if (error) {
            setStatus(`Unable to sign out: ${error.message}`, "error");
            return;
        }

        localStorage.removeItem(pendingStudentIdKey);
        window.location.assign("Login.html");
    } catch (error) {
        setStatus(`Unable to sign out: ${error.message}`, "error");
    } finally {
        signOutButton.disabled = false;
    }
}

function deleteLocalProfileCopy() {
    if (!localProfileKey || !window.confirm("Remove the saved student details from this browser? The online profile will not be deleted.")) {
        return;
    }

    try {
        localStorage.removeItem(localProfileKey);
        if (localStorage.getItem(pendingStudentIdKey) === activeUserId) {
            localStorage.removeItem(pendingStudentIdKey);
        }
        studentForm.reset();
        studentForm.elements.namedItem("email").value = activeEmail;
        studentForm.elements.namedItem("student_name").value =
            activeUser && activeUser.user_metadata ? activeUser.user_metadata.full_name || "" : "";
        setStatus("The saved copy on this browser was removed. Your online profile was not changed.", "success");
    } catch (error) {
        setStatus(`Could not remove the browser copy: ${error.message}`, "error");
    }
}

function setStatus(message, state) {
    studentStatus.textContent = message;
    studentStatus.className = `student-status${state ? ` is-${state}` : ""}`;
}

function isMissingAvatarColumn(error) {
    return error.code === "42703" ||
        /student_profiles\.avatar_path.*does not exist/i.test(error.message || "");
}
