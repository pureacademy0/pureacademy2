(function (window, document) {
    const status = document.getElementById("lessons-status");
    const heading = document.getElementById("lessons-title");
    const kicker = document.getElementById("lesson-kicker");
    const progress = document.getElementById("lesson-progress");
    const count = document.getElementById("lesson-count");
    const list = document.getElementById("lesson-list");
    const player = document.getElementById("lesson-player");
    const number = document.getElementById("lesson-number");
    const currentTitle = document.getElementById("lesson-current-title");
    const body = document.getElementById("lesson-body");
    const previousButton = document.getElementById("lesson-prev");
    const nextButton = document.getElementById("lesson-next");

    let lessons = [];
    let activeIndex = 0;
    let courseId = "";
    let courseTitle = "";
    let coursePoster = "";

    const coursePosters = {
        "digital-marketing-spoken": "../Images/Courses/course-digital-marketing-spoken.jpg",
        "digital-marketing": "../Images/Courses/course-digital-marketing.jpg",
        "graphic-design": "../Images/Courses/course-graphic-design.jpg",
        "web-development": "../Images/Courses/course-web-development.jpg",
        "ai-automation": "../Images/Courses/course-ai-automation.jpg",
        "marketing-spoken-bundle": "../Images/Courses/course-digital-marketing-spoken.jpg"
    };

    if (!status || !list || !heading || !player) {
        return;
    }

    previousButton.addEventListener("click", function () {
        if (activeIndex > 0) {
            selectLesson(activeIndex - 1);
        }
    });
    nextButton.addEventListener("click", function () {
        if (activeIndex < lessons.length - 1) {
            selectLesson(activeIndex + 1);
        }
    });

    loadLessons();

    async function loadLessons() {
        courseId = new URLSearchParams(window.location.search).get("course");
        if (!courseId) {
            setStatus("Choose a course from your enrollment list to open its lessons.");
            return;
        }

        try {
            const client = window.getPureAcademySupabase();
            const { data: sessionData, error: sessionError } = await client.auth.getSession();
            if (sessionError) {
                throw sessionError;
            }

            const user = sessionData.session && sessionData.session.user;
            if (!user) {
                setStatus("Sign in with the account that has an approved enrollment.");
                return;
            }

            const { data: course, error: courseError } = await client
                .from("courses")
                .select("id, title, image_path")
                .eq("id", courseId)
                .maybeSingle();
            if (courseError) {
                throw courseError;
            }
            if (!course) {
                setStatus("This course is unavailable.");
                return;
            }

            courseTitle = course.title;
            coursePoster = resolveCoursePoster(course.image_path);
            heading.textContent = course.title;
            kicker.textContent = course.title.toUpperCase();
            document.title = `${course.title} | PURE ACADEMY`;

            const { data: enrollments, error: enrollmentError } = await client
                .from("enrollments")
                .select("status")
                .eq("user_id", user.id)
                .eq("course_id", courseId)
                .eq("status", "approved")
                .limit(1);
            if (enrollmentError) {
                throw enrollmentError;
            }
            if (!enrollments || !enrollments.length) {
                setStatus("Lessons are only available after your payment has been approved.");
                return;
            }

            const { data, error: lessonsError } = await client
                .from("course_lessons")
                .select("id, subject, title, lesson_order, body, storage_path")
                .eq("course_id", courseId)
                .eq("published", true)
                .order("lesson_order", { ascending: true });
            if (lessonsError) {
                throw lessonsError;
            }

            lessons = data || [];
            if (!lessons.length) {
                setStatus("Your enrollment is approved, but no lessons have been published for this course yet.");
                return;
            }

            status.className = "student-status";
            status.style.display = "none";
            renderLessonList();
            selectLesson(0);
        } catch (error) {
            setStatus(`Course lessons could not be loaded: ${error.message}`);
        }
    }

    function renderLessonList() {
        list.replaceChildren();
        count.textContent = `${lessons.length} ${lessons.length === 1 ? "lesson" : "lessons"}`;

        lessons.forEach(function (lesson, index) {
            const button = document.createElement("button");
            button.type = "button";
            button.className = "lesson-item";
            button.dataset.index = String(index);

            const lessonIndex = document.createElement("span");
            lessonIndex.className = "lesson-item-index";
            lessonIndex.textContent = String(index + 1).padStart(2, "0");

            const lessonTitle = document.createElement("span");
            lessonTitle.className = "lesson-item-title";
            lessonTitle.textContent = lesson.title;

            button.appendChild(lessonIndex);
            button.appendChild(lessonTitle);
            button.addEventListener("click", function () {
                selectLesson(index);
            });
            list.appendChild(button);
        });
    }

    async function selectLesson(index) {
        if (!lessons[index]) {
            return;
        }

        activeIndex = index;
        const lesson = lessons[index];
        progress.textContent = `Lesson ${index + 1} of ${lessons.length}`;
        number.textContent = `LESSON ${String(index + 1).padStart(2, "0")}`;
        currentTitle.textContent = lesson.title;
        body.textContent = lesson.body || "Continue learning with this course lesson.";

        previousButton.disabled = index === 0;
        nextButton.disabled = index === lessons.length - 1;

        list.querySelectorAll(".lesson-item").forEach(function (item, itemIndex) {
            item.classList.toggle("is-active", itemIndex === index);
        });

        const activeItem = list.querySelector(`.lesson-item[data-index="${index}"]`);
        if (activeItem) {
            activeItem.scrollIntoView({ block: "nearest" });
        }

        await renderPlayer(lesson);
    }

    async function renderPlayer(lesson) {
        player.replaceChildren();
        const fallbackPoster = coursePoster || coursePosters[courseId] || "../Images/Courses/course-digital-marketing.jpg";

        if (!lesson.storage_path) {
            const poster = document.createElement("img");
            poster.className = "lesson-poster";
            poster.src = fallbackPoster;
            poster.alt = `${courseTitle} course lesson`;
            player.appendChild(poster);
            return;
        }

        const pathSegments = lesson.storage_path.split("/");
        if (!lesson.storage_path.startsWith(`${courseId}/`) ||
            pathSegments.some(function (segment) { return segment === "." || segment === ".."; })) {
            setStatus(`Lesson "${lesson.title}" has a file path outside its course folder.`);
            return;
        }

        try {
            const client = window.getPureAcademySupabase();
            const { data, error } = await client.storage
                .from("course-content")
                .createSignedUrl(lesson.storage_path, 3600);
            if (error) {
                throw error;
            }

            const fileUrl = data && data.signedUrl;
            if (!fileUrl) {
                throw new Error(`A protected file link could not be created for "${lesson.title}".`);
            }

            if (/\.(mp4|webm|ogg)$/i.test(lesson.storage_path)) {
                const video = document.createElement("video");
                video.controls = true;
                video.preload = "metadata";
                video.src = fileUrl;
                video.poster = fallbackPoster;
                video.setAttribute("aria-label", lesson.title);
                player.appendChild(video);
            } else {
                const link = document.createElement("a");
                link.className = "lesson-file-link";
                link.href = fileUrl;
                link.target = "_blank";
                link.rel = "noopener noreferrer";
                link.textContent = "Open lesson file";
                player.appendChild(link);
            }
        } catch (error) {
            setStatus(`The lesson file could not be loaded: ${error.message}`);
        }
    }

    function setStatus(message) {
        status.textContent = message;
        status.className = "student-status is-warning";
        status.style.display = "block";
        progress.textContent = "Enrollment required";
    }

    function resolveCoursePoster(imagePath) {
        if (!imagePath) {
            return coursePosters[courseId] || "";
        }
        if (/^https?:\/\//i.test(imagePath)) {
            return imagePath;
        }
        if (imagePath.startsWith("/")) {
            return `${window.location.origin}${imagePath}`;
        }
        return `../${imagePath.replace(/^\.?\//, "")}`;
    }
})(window, document);
