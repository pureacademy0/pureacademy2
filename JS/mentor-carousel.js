const mentorCards = document.querySelectorAll(".mentor-card");
const mentorDots = document.querySelectorAll(".mentor-dot");
const mentorName = document.querySelector(".mentor-name");
const mentorRole = document.querySelector(".mentor-role");
const mentorProfileLink = document.querySelector(".mentor-profile-link");
const previousMentorButton = document.querySelector(".mentor-arrow.previous");
const nextMentorButton = document.querySelector(".mentor-arrow.next");

let mentors = [
    { name: "Sree Leyon Ray", role: "AI & Digital Marketing Expert", profile: "HTML/Mentor-1.html" },
    { name: "Ahasan Ali", role: "Professional Designer", profile: "HTML/Mentor-2.html" },
    { name: "Rabby Ahmed", role: "Graphic Designer & Spoken English Expert", profile: "HTML/Mentor-3.html" }
];

let activeMentor = 0;
let mentorAutoplayTimer = null;
let isCarouselVisible = false;
const mentorReducedMotionPreference = window.matchMedia("(prefers-reduced-motion: reduce)");

function showMentor(index) {
    activeMentor = (index + mentors.length) % mentors.length;

    mentorCards.forEach((card, cardIndex) => {
        const offset = (cardIndex - activeMentor + mentors.length) % mentors.length;
        const isActive = offset === 0;

        card.classList.toggle("is-active", isActive);
        card.classList.toggle("is-next", offset === 1);
        card.classList.toggle("is-previous", offset === mentors.length - 1);
        card.href = mentors[cardIndex].profile;
        card.setAttribute("aria-label", `View ${mentors[cardIndex].name} profile`);

        if (isActive) {
            card.setAttribute("aria-current", "true");
        } else {
            card.removeAttribute("aria-current");
        }
    });

    mentorDots.forEach((dot, dotIndex) => {
        const isActive = dotIndex === activeMentor;

        dot.classList.toggle("active", isActive);
        dot.setAttribute("aria-label", `Show ${mentors[dotIndex].name}`);

        if (isActive) {
            dot.setAttribute("aria-current", "true");
        } else {
            dot.removeAttribute("aria-current");
        }
    });

    mentorName.textContent = mentors[activeMentor].name;
    mentorRole.textContent = mentors[activeMentor].role;
    mentorProfileLink.href = mentors[activeMentor].profile;
}

previousMentorButton.addEventListener("click", () => showMentor(activeMentor - 1));
nextMentorButton.addEventListener("click", () => showMentor(activeMentor + 1));

mentorDots.forEach((dot, index) => {
    dot.addEventListener("click", () => showMentor(index));
});

showMentor(0);

async function loadMentorContent() {
    try {
        const content = await window.loadSiteContent();
        mentors = mentors.map(function (mentor, index) {
            const page = `mentor-${index + 1}`;
            const firstNameItem = content.get(`${page}:name.first`);
            const lastNameItem = content.get(`${page}:name.last`);
            const roleItem = content.get(`${page}:role`);
            const firstName = firstNameItem && firstNameItem.content_value;
            const lastName = lastNameItem && lastNameItem.content_value;
            return {
                ...mentor,
                name: [firstName, lastName].filter(Boolean).join(" ") || mentor.name,
                role: roleItem && roleItem.content_value || mentor.role
            };
        });
        showMentor(activeMentor);
    } catch (error) {
        if (window.showSiteDataStatus) {
            window.showSiteDataStatus(`Mentor profiles could not be loaded: ${error.message}`);
        }
    }
}

document.addEventListener("DOMContentLoaded", loadMentorContent);

function updateMentorAutoplay() {
    const shouldAutoplay = isCarouselVisible && !document.hidden && !mentorReducedMotionPreference.matches;

    if (shouldAutoplay && mentorAutoplayTimer === null) {
        mentorAutoplayTimer = window.setInterval(() => showMentor(activeMentor + 1), 5000);
    } else if (!shouldAutoplay && mentorAutoplayTimer !== null) {
        window.clearInterval(mentorAutoplayTimer);
        mentorAutoplayTimer = null;
    }
}

if ("IntersectionObserver" in window) {
    const mentorObserver = new IntersectionObserver(([entry]) => {
        isCarouselVisible = entry.isIntersecting;
        updateMentorAutoplay();
    });

    mentorObserver.observe(document.querySelector(".mentor-carousel"));
} else {
    isCarouselVisible = true;
    updateMentorAutoplay();
}

document.addEventListener("visibilitychange", updateMentorAutoplay);
mentorReducedMotionPreference.addEventListener("change", updateMentorAutoplay);
