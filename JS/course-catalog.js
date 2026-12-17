(function (window, document) {
    const catalog = document.querySelector("[data-course-list]");
    const courseCards = document.querySelectorAll("[data-course-id]");
    if (!catalog && !courseCards.length) {
        return;
    }

    loadCourses();

    async function loadCourses() {
        try {
            const courses = await window.getPureAcademyActiveCourses();
            if (catalog) {
                renderCatalog(courses);
            }
            document.querySelectorAll("[data-course-count]").forEach(function (element) {
                element.textContent = String(courses.length);
            });

            const byId = new Map(courses.map(function (course) {
                return [course.id, course];
            }));
            courseCards.forEach(function (card) {
                const course = byId.get(card.dataset.courseId);
                if (course) {
                    updateCard(card, course);
                } else {
                    card.hidden = true;
                }
            });
        } catch (error) {
            window.showSiteDataStatus(`Course list could not be loaded: ${error.message}`);
        }
    }

    function renderCatalog(courses) {
        const fragment = document.createDocumentFragment();
        courses.forEach(function (course) {
            const card = document.createElement("article");
            card.className = "card course-card";
            card.id = course.id;

            if (course.image_path) {
                const image = document.createElement("img");
                image.className = "course-card-image";
                image.src = getImageUrl(course.image_path);
                image.alt = course.title;
                image.loading = "lazy";
                image.decoding = "async";
                card.appendChild(image);
            }

            const content = document.createElement("div");
            content.className = "course-card-content";

            const title = document.createElement("h2");
            title.textContent = course.title;
            content.appendChild(title);

            const description = document.createElement("p");
            description.textContent = course.description;
            content.appendChild(description);

            const price = document.createElement("p");
            price.className = "course-price";
            price.textContent = formatPrice(course.price_bdt);
            content.appendChild(price);

            const enrollLink = document.createElement("a");
            enrollLink.className = "button";
            enrollLink.href = `Enroll.html?course=${encodeURIComponent(course.id)}`;
            enrollLink.textContent = "Enroll Now";
            content.appendChild(enrollLink);

            card.appendChild(content);
            fragment.appendChild(card);
        });
        catalog.replaceChildren(fragment);
    }

    function updateCard(card, course) {
        card.hidden = false;
        const image = card.querySelector("img");
        if (image) {
            if (course.image_path) {
                image.src = getImageUrl(course.image_path);
                image.alt = course.title;
                image.hidden = false;
            } else {
                image.hidden = true;
            }
        }

        const title = card.querySelector(".top-course-content h3");
        if (title) {
            title.textContent = course.title;
        }

        const description = card.querySelector(".top-course-content > p:not(.course-price)");
        if (description) {
            description.textContent = course.description;
        }

        const price = card.querySelector(".course-price");
        if (price) {
            price.textContent = formatPrice(course.price_bdt);
        }

        const enrollLink = card.querySelector(".course-card-actions .button:not(.secondary)");
        if (enrollLink) {
            enrollLink.href = `HTML/Enroll.html?course=${encodeURIComponent(course.id)}`;
        }
    }

    function getImageUrl(path) {
        if (!path) {
            return "";
        }
        const url = new URL(path, window.location.href);
        if (url.protocol !== "https:" && url.protocol !== "http:") {
            throw new Error("A course image URL must use HTTP or HTTPS.");
        }
        return url.href;
    }

    function formatPrice(price) {
        return `৳ ${new Intl.NumberFormat("en-US").format(price)}`;
    }
})(window, document);
