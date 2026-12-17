const authContainer = document.getElementById("auth-container");
const signUpButton = document.getElementById("sign-up-btn");
const signInButton = document.getElementById("sign-in-btn");
const signInForm = document.getElementById("sign-in-form");
const signUpForm = document.getElementById("sign-up-form");
const leftPanel = document.querySelector(".left-panel");
const rightPanel = document.querySelector(".right-panel");
const profileStoragePrefix = "pureAcademy.studentProfile.";
const pendingStudentIdKey = "pureAcademy.pendingStudentId";
const isAdminLogin = new URLSearchParams(window.location.search).get("next") === "Admin.html";

if (isAdminLogin) {
    authContainer.classList.add("admin-login-mode");
    document.getElementById("login-title").textContent = "Admin sign in";
    document.querySelector("#sign-in-form .form-intro").textContent =
        "Sign in with the Supabase account authorized for the Admin Panel.";
}

signUpButton.addEventListener("click", function () {
    authContainer.classList.add("sign-up-mode");
    signInForm.inert = true;
    signInForm.setAttribute("aria-hidden", "true");
    signUpForm.inert = false;
    signUpForm.setAttribute("aria-hidden", "false");
    leftPanel.inert = true;
    leftPanel.setAttribute("aria-hidden", "true");
    rightPanel.inert = false;
    rightPanel.setAttribute("aria-hidden", "false");
    document.getElementById("signup-name").focus({ preventScroll: true });
});

signInButton.addEventListener("click", function () {
    authContainer.classList.remove("sign-up-mode");
    signInForm.inert = false;
    signInForm.setAttribute("aria-hidden", "false");
    signUpForm.inert = true;
    signUpForm.setAttribute("aria-hidden", "true");
    leftPanel.inert = false;
    leftPanel.setAttribute("aria-hidden", "false");
    rightPanel.inert = true;
    rightPanel.setAttribute("aria-hidden", "true");
    document.getElementById("login-email").focus({ preventScroll: true });
});

signInForm.addEventListener("submit", function (event) {
    event.preventDefault();
    authenticateStudent(event.currentTarget);
});

signUpForm.addEventListener("submit", function (event) {
    event.preventDefault();
    registerStudent(event.currentTarget);
});

async function authenticateStudent(form) {
    const status = document.getElementById("login-status");
    const submitButton = form.querySelector('button[type="submit"]');
    const formData = new FormData(form);

    submitButton.disabled = true;
    status.textContent = "Signing in...";

    try {
        const client = window.getPureAcademySupabase();
        const { data, error } = await client.auth.signInWithPassword({
            email: formData.get("email"),
            password: formData.get("password")
        });

        if (error) {
            status.textContent = `Unable to sign in: ${error.message}`;
            return;
        }

        if (!data.user) {
            status.textContent = "The account service did not return a student account. Please try again.";
            return;
        }

        localStorage.setItem(pendingStudentIdKey, data.user.id);
        window.location.assign(getPostAuthDestination("Student-Dashboard.html"));
    } catch (error) {
        status.textContent = `Unable to sign in: ${error.message}`;
    } finally {
        submitButton.disabled = false;
    }
}

async function registerStudent(form) {
    const status = document.getElementById("signup-status");
    const submitButton = form.querySelector('button[type="submit"]');
    const formData = new FormData(form);
    const studentName = formData.get("name").trim();
    const email = formData.get("email").trim();

    submitButton.disabled = true;
    status.textContent = "Creating your account...";

    try {
        const client = window.getPureAcademySupabase();
        const options = {
            data: {
                full_name: studentName
            }
        };
        if (window.location.protocol === "http:" || window.location.protocol === "https:") {
            options.emailRedirectTo = new URL("Login.html", window.location.href).href;
        }

        const { data, error } = await client.auth.signUp({
            email,
            password: formData.get("password"),
            options
        });

        if (error) {
            status.textContent = `Unable to create account: ${error.message}`;
            return;
        }

        if (!data.user) {
            status.textContent = "The account service did not return a student account. Please try again.";
            return;
        }

        localStorage.setItem(`${profileStoragePrefix}${data.user.id}`, JSON.stringify({
            user_id: data.user.id,
            student_name: studentName,
            email: data.user.email || email
        }));
        localStorage.setItem(pendingStudentIdKey, data.user.id);
        window.location.assign(getPostAuthDestination("Student-Information.html"));
    } catch (error) {
        status.textContent = `Unable to create account: ${error.message}`;
    } finally {
        submitButton.disabled = false;
    }

}

function getPostAuthDestination(fallback) {
    const destination = new URLSearchParams(window.location.search).get("next");
    return ["Admin.html", "Student-Dashboard.html", "Student-Information.html"].includes(destination)
        ? destination
        : fallback;
}
