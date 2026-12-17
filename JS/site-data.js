(function (window, document) {
    let statusElement;
    let siteContentPromise;

    window.showSiteDataStatus = function (message) {
        if (!statusElement) {
            statusElement = document.createElement("div");
            statusElement.className = "site-data-notice";
            statusElement.setAttribute("role", "status");
            statusElement.setAttribute("aria-live", "polite");
            document.body.appendChild(statusElement);
        }
        statusElement.textContent = message;
    };

    window.loadSiteContent = function () {
        if (!siteContentPromise) {
            siteContentPromise = fetchSiteContent();
        }
        return siteContentPromise;
    };

    async function fetchSiteContent() {
        const pageSlug = document.body.dataset.cmsPage;
        if (!pageSlug) {
            return new Map();
        }

        try {
            const client = window.getPureAcademySupabase();
            const pageSlugs = ["global", pageSlug];
            if (pageSlug === "home") {
                pageSlugs.push("mentor-1", "mentor-2", "mentor-3");
            }
            const { data, error } = await client
                .from("site_content")
                .select("page_slug, content_key, content_value, content_type, alt_text")
                .in("page_slug", pageSlugs);

            if (error) {
                throw error;
            }

            const content = new Map(
                (data || []).map(function (item) {
                    return [`${item.page_slug}:${item.content_key}`, item];
                })
            );

            document.querySelectorAll("[data-cms-key]").forEach(function (element) {
                const key = element.dataset.cmsKey;
                const item = content.get(`${pageSlug}:${key}`) || content.get(`global:${key}`);
                if (!item) {
                    return;
                }

                if (item.content_type === "image" || item.content_type === "href") {
                    const attribute = item.content_type === "image" ? "src" : "href";
                    const safeValue = getSafeUrl(item.content_value, item.content_type);
                    if (!safeValue) {
                        window.showSiteDataStatus(`The website content value for "${key}" is not a valid URL.`);
                        return;
                    }
                    element.setAttribute(attribute, safeValue);
                    if (item.content_type === "image" && item.alt_text) {
                        element.setAttribute("alt", item.alt_text);
                    }
                    return;
                }

                element.textContent = item.content_value;
            });
            return content;
        } catch (error) {
            window.showSiteDataStatus(`Website content could not be loaded: ${error.message}`);
            siteContentPromise = null;
            return new Map();
        }
    }

    function getSafeUrl(value, type) {
        try {
            const url = new URL(value, window.location.href);
            if (type === "image" && (url.protocol === "https:" || url.protocol === "http:")) {
                return url.href;
            }
            if (type === "href" && ["https:", "http:", "mailto:", "tel:"].includes(url.protocol)) {
                return url.href;
            }
        } catch (error) {
            return null;
        }
        return null;
    }

    document.addEventListener("DOMContentLoaded", function () {
        window.loadSiteContent();
    });
})(window, document);
