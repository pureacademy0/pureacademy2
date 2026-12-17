(function (window) {
    let client;
    let activeCoursesPromise;

    window.getPureAcademySupabase = function () {
        const config = window.PURE_ACADEMY_SUPABASE_CONFIG;

        if (!window.supabase || typeof window.supabase.createClient !== "function") {
            throw new Error("Supabase could not load. Check your internet connection and reload.");
        }

        if (!config || !config.url || !config.publishableKey) {
            throw new Error("Add your Supabase project URL and publishable key in JS/supabase-config.js first.");
        }

        if (!client) {
            client = window.supabase.createClient(config.url, config.publishableKey, {
                auth: {
                    persistSession: true,
                    autoRefreshToken: true,
                    detectSessionInUrl: true
                }
            });
        }

        return client;
    };

    window.getPureAcademyActiveCourses = function () {
        if (!activeCoursesPromise) {
            activeCoursesPromise = window.getPureAcademySupabase()
                .from("courses")
                .select("id, title, description, price_bdt, image_path")
                .eq("active", true)
                .order("sort_order", { ascending: true })
                .order("title", { ascending: true })
                .then(function (result) {
                    if (result.error) {
                        throw result.error;
                    }
                    return result.data || [];
                })
                .catch(function (error) {
                    activeCoursesPromise = null;
                    throw error;
                });
        }

        return activeCoursesPromise;
    };
})(window);
