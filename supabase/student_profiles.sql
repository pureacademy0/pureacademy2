-- Full Pure Academy setup: profiles, course catalog, CMS, contact, payments and protected lessons.
-- Run in Supabase Dashboard > SQL Editor. Re-running recreates policies but preserves edited seed rows.

create table if not exists public.student_profiles (
    user_id uuid primary key references auth.users (id) on delete cascade,
    email text,
    student_name text not null,
    father_name text not null,
    mother_name text not null,
    parent_phone text not null,
    address text not null,
    course_interest text not null,
    education_level text,
    avatar_path text,
    consent_at timestamptz not null,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

alter table public.student_profiles add column if not exists email text;

create table if not exists public.courses (
    id text primary key check (id ~ '^[a-z0-9][a-z0-9-]{0,79}$'),
    title text not null,
    description text not null default '',
    price_bdt integer not null check (price_bdt >= 0),
    image_path text,
    active boolean not null default true,
    sort_order integer not null default 0,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create table if not exists public.site_content (
    page_slug text not null,
    content_key text not null,
    content_value text not null,
    content_type text not null default 'text'
        check (content_type in ('text', 'image', 'href')),
    alt_text text,
    updated_at timestamptz not null default now(),
    primary key (page_slug, content_key)
);

create table if not exists public.payment_methods (
    provider text primary key
        check (provider in ('bKash', 'Nagad', 'Rocket')),
    receiver_number text not null,
    account_type text not null default 'personal'
        check (account_type in ('personal', 'merchant')),
    enabled boolean not null default true
);

create table if not exists public.contact_messages (
    id uuid primary key default gen_random_uuid(),
    name text not null check (length(btrim(name)) between 1 and 120),
    email text not null check (length(email) between 3 and 254),
    mobile text not null check (length(mobile) between 5 and 32),
    subject text not null check (length(btrim(subject)) between 1 and 200),
    message text not null check (length(btrim(message)) between 1 and 10000),
    status text not null default 'new'
        check (status in ('new', 'read', 'replied', 'closed')),
    created_at timestamptz not null default now()
);

create table if not exists public.enrollments (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null references auth.users (id) on delete cascade,
    course_id text not null references public.courses (id) on delete restrict,
    payment_method text not null references public.payment_methods (provider),
    transaction_id text not null check (length(btrim(transaction_id)) between 4 and 100),
    sender_phone text not null check (length(btrim(sender_phone)) between 5 and 32),
    status text not null default 'pending'
        check (status in ('pending', 'approved', 'rejected')),
    admin_note text,
    created_at timestamptz not null default now(),
    reviewed_at timestamptz,
    unique (payment_method, transaction_id)
);

create table if not exists public.course_lessons (
    id uuid primary key default gen_random_uuid(),
    course_id text not null references public.courses (id) on delete cascade,
    subject text not null default 'General',
    title text not null,
    lesson_order integer not null default 0,
    body text not null default '',
    storage_path text,
    published boolean not null default false,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    unique (course_id, lesson_order)
);

alter table public.course_lessons
    add column if not exists subject text not null default 'General';

create or replace view public.enrollment_active_courses as
    select id
    from public.courses
    where active = true;

revoke all on public.enrollment_active_courses from anon, public;
grant select on public.enrollment_active_courses to authenticated;

create index if not exists courses_active_sort_idx
    on public.courses (active, sort_order);
create index if not exists enrollments_user_course_status_idx
    on public.enrollments (user_id, course_id, status);
create index if not exists contact_messages_created_at_idx
    on public.contact_messages (created_at desc);
create index if not exists course_lessons_course_order_idx
    on public.course_lessons (course_id, published, lesson_order);

alter table public.student_profiles enable row level security;
alter table public.courses enable row level security;
alter table public.site_content enable row level security;
alter table public.payment_methods enable row level security;
alter table public.contact_messages enable row level security;
alter table public.enrollments enable row level security;
alter table public.course_lessons enable row level security;

update public.student_profiles sp
set email = u.email
from auth.users u
where u.id = sp.user_id and sp.email is null;

revoke all on table public.student_profiles, public.courses, public.site_content,
    public.payment_methods, public.contact_messages, public.enrollments,
    public.course_lessons from anon, authenticated, public;

grant select, insert, update, delete on table public.student_profiles to authenticated;
grant select on table public.courses, public.site_content, public.payment_methods to anon, authenticated;
grant insert (name, email, mobile, subject, message) on table public.contact_messages to anon, authenticated;
grant select on table public.enrollments to authenticated;
grant insert (user_id, course_id, payment_method, transaction_id, sender_phone)
    on table public.enrollments to authenticated;
grant select on table public.course_lessons to authenticated;

drop policy if exists "Students can read their own profile" on public.student_profiles;
create policy "Students can read their own profile"
    on public.student_profiles for select to authenticated
    using ((select auth.uid()) = user_id);

drop policy if exists "Students can create their own profile" on public.student_profiles;
create policy "Students can create their own profile"
    on public.student_profiles for insert to authenticated
    with check (
        (select auth.uid()) = user_id
        and (email is null or lower(email) = lower((select auth.jwt() ->> 'email')))
    );

drop policy if exists "Students can update their own profile" on public.student_profiles;
create policy "Students can update their own profile"
    on public.student_profiles for update to authenticated
    using ((select auth.uid()) = user_id)
    with check (
        (select auth.uid()) = user_id
        and (email is null or lower(email) = lower((select auth.jwt() ->> 'email')))
    );

drop policy if exists "Students can delete their own profile" on public.student_profiles;
create policy "Students can delete their own profile"
    on public.student_profiles for delete to authenticated
    using ((select auth.uid()) = user_id);

drop policy if exists "Anyone can read active courses" on public.courses;
drop policy if exists "Public and approved students can read courses" on public.courses;
drop policy if exists "Students can read approved inactive courses" on public.courses;
create policy "Anyone can read active courses"
    on public.courses for select to anon
    using (active = true);

create policy "Students can read approved inactive courses"
    on public.courses for select to authenticated
    using (
        active = true
        or exists (
            select 1
            from public.enrollments e
            where e.user_id = (select auth.uid())
              and e.course_id = courses.id
              and e.status = 'approved'
        )
    );

drop policy if exists "Anyone can read site content" on public.site_content;
create policy "Anyone can read site content"
    on public.site_content for select to anon, authenticated
    using (true);

drop policy if exists "Anyone can read enabled payment methods" on public.payment_methods;
create policy "Anyone can read enabled payment methods"
    on public.payment_methods for select to anon, authenticated
    using (enabled = true);

drop policy if exists "Visitors can submit contact messages" on public.contact_messages;
create policy "Visitors can submit contact messages"
    on public.contact_messages for insert to anon, authenticated
    with check (status = 'new');

drop policy if exists "Students can read their own enrollments" on public.enrollments;
create policy "Students can read their own enrollments"
    on public.enrollments for select to authenticated
    using ((select auth.uid()) = user_id);

drop policy if exists "Students can submit pending enrollments" on public.enrollments;
create policy "Students can submit pending enrollments"
    on public.enrollments for insert to authenticated
    with check (
        (select auth.uid()) = user_id
        and status = 'pending'
        and exists (
            select 1 from public.enrollment_active_courses c
            where c.id = enrollments.course_id
        )
        and exists (
            select 1 from public.payment_methods p
            where p.provider = enrollments.payment_method and p.enabled = true
        )
    );

drop policy if exists "Approved students can read course lessons" on public.course_lessons;
create policy "Approved students can read course lessons"
    on public.course_lessons for select to authenticated
    using (
        published = true
        and exists (
            select 1
            from public.enrollments e
            where e.user_id = (select auth.uid())
              and e.course_id = course_lessons.course_id
              and e.status = 'approved'
        )
    );

insert into public.courses (id, title, description, price_bdt, image_path, sort_order)
values
    ('digital-marketing-spoken', 'Digital Marketing Mastery + Spoken English', 'Learn digital marketing, practical AI tools, and communication skills.', 29000, '/Images/Courses/course-digital-marketing-spoken.jpg', 1),
    ('graphic-design', 'All-in-One Graphic Design', 'Build your design foundation and create work for real-world projects.', 28500, '/Images/Courses/course-graphic-design.jpg', 2),
    ('web-development', 'Web Design & Development', 'Learn to build responsive websites with hands-on industry training.', 24000, '/Images/Courses/course-web-development.jpg', 3),
    ('ai-automation', 'AI Automation Engineering with n8n', 'Connect tools and automate everyday work with practical workflows.', 23500, '/Images/Courses/course-ai-automation.jpg', 4),
    ('digital-marketing', 'AI-Powered Digital Marketing', 'Use modern tools and proven strategies to grow your marketing skills.', 23000, '/Images/Courses/course-digital-marketing.jpg', 5),
    ('marketing-spoken-bundle', 'Digital Marketing & Spoken English Combo', 'Two practical learning paths, one complete bundle.', 29000, '/Images/Courses/course-digital-marketing-spoken.jpg', 6)
on conflict (id) do nothing;

insert into public.payment_methods (provider, receiver_number, account_type)
values
    ('bKash', '+8801406366264', 'personal'),
    ('Nagad', '+8801406366264', 'personal'),
    ('Rocket', '+8801406366264', 'personal')
on conflict (provider) do nothing;

insert into public.site_content (page_slug, content_key, content_value, content_type)
values
    ('global', 'footer.description', 'Practical learning to help you build skills and shape your future with confidence.', 'text'),
    ('global', 'footer.social_title', 'Follow Us', 'text'),
    ('global', 'footer.explore_title', 'Explore', 'text'),
    ('global', 'footer.mentors_title', 'Our Mentors', 'text'),
    ('global', 'footer.contact_title', 'Get in Touch', 'text'),
    ('global', 'footer.contact_label', 'Contact Us', 'text'),
    ('global', 'footer.email', 'pureacademy0@gmail.com', 'text'),
    ('global', 'footer.email_href', 'mailto:pureacademy0@gmail.com', 'href'),
    ('global', 'footer.phone', '+8801717988111', 'text'),
    ('global', 'footer.phone_href', 'tel:+8801717988111', 'href'),
    ('global', 'footer.location', 'Salbon, Mistrypara, Rangpur', 'text'),
    ('global', 'footer.copyright', '© 2026 Pure Academy. All rights reserved.', 'text'),
    ('global', 'contact.email', 'pureacademy0@gmail.com', 'text'),
    ('global', 'contact.phone', '+8801717988111', 'text'),
    ('global', 'contact.phone_href', 'tel:+8801717988111', 'href'),
    ('global', 'contact.location', 'Salbon, Mistrypara, Rangpur', 'text'),
    ('home', 'hero.eyebrow', 'Build Your Future', 'text'),
    ('home', 'hero.title_lead', 'Explore new skills &', 'text'),
    ('home', 'hero.title_accent', 'shape your future with confidence', 'text'),
    ('home', 'hero.description', 'Start your learning journey today. Gain practical skills from industry experts through hands-on, project-based training.', 'text'),
    ('home', 'top.eyebrow', 'Learn something valuable', 'text'),
    ('home', 'top.title_lead', 'Top Selling', 'text'),
    ('home', 'top.title_accent', 'Courses', 'text'),
    ('home', 'top.description', 'Explore the courses students are choosing to build their skills.', 'text'),
    ('home', 'top.view_all_label', 'View all courses', 'text'),
    ('home', 'hero.browse_label', 'Browse courses', 'text'),
    ('home', 'hero.start_label', 'Login / Signup', 'text'),
    ('home', 'bundle.eyebrow', 'Save more with a bundle', 'text'),
    ('home', 'bundle.title_lead', 'Bundle', 'text'),
    ('home', 'bundle.title_accent', 'Courses', 'text'),
    ('home', 'bundle.description', 'Pair related skills and get more from your learning journey.', 'text'),
    ('home', 'bundle.view_all_label', 'View all bundles', 'text'),
    ('home', 'live.eyebrow', 'Learn with an instructor', 'text'),
    ('home', 'live.title_lead', 'Live', 'text'),
    ('home', 'live.title_accent', 'Courses', 'text'),
    ('home', 'live.description', 'Learn in real time with guided sessions and hands-on practice.', 'text'),
    ('home', 'live.view_all_label', 'View all live courses', 'text'),
    ('home', 'industrial.eyebrow', 'Hands-on training', 'text'),
    ('home', 'industrial.title_lead', 'Industrial Attachment', 'text'),
    ('home', 'industrial.title_accent', 'Programs', 'text'),
    ('home', 'industrial.description', 'Practice real skills through projects based on industry work.', 'text'),
    ('home', 'industrial.view_all_label', 'View all programs', 'text'),
    ('home', 'mentors.eyebrow', 'Meet your guides', 'text'),
    ('home', 'mentors.title_lead', 'Our', 'text'),
    ('home', 'mentors.title_accent', 'Mentors', 'text'),
    ('home', 'mentors.description', 'Learn from people who are ready to help you grow.', 'text'),
    ('home', 'mentors.profile_label', 'View Full Profile', 'text'),
    ('home', 'stats.eyebrow', 'Learn with Pure Academy', 'text'),
    ('home', 'stats.title_lead', 'The Academy at a', 'text'),
    ('home', 'stats.title_accent', 'Glance', 'text'),
    ('home', 'stats.courses_label', 'Courses', 'text'),
    ('home', 'stats.mentors_value', '3', 'text'),
    ('home', 'stats.mentors_label', 'Mentors', 'text'),
    ('home', 'stats.stories_value', '0', 'text'),
    ('home', 'stats.stories_label', 'Success Stories', 'text'),
    ('home', 'stats.rating_value', '4.9', 'text'),
    ('home', 'stats.rating_label', 'Student Rating', 'text'),
    ('home', 'steps.eyebrow', 'Your learning journey', 'text'),
    ('home', 'steps.title_lead', 'How to Get', 'text'),
    ('home', 'steps.title_accent', 'Started', 'text'),
    ('home', 'steps.1.title', 'Create an account', 'text'),
    ('home', 'steps.1.description', 'Sign up for a free Pure Academy account to get started.', 'text'),
    ('home', 'steps.2.title', 'Choose a course', 'text'),
    ('home', 'steps.2.description', 'Browse our courses and pick one that matches your goals.', 'text'),
    ('home', 'steps.3.title', 'Get enrolled', 'text'),
    ('home', 'steps.3.description', 'Enroll in your chosen course to reserve your seat.', 'text'),
    ('home', 'steps.4.title', 'Start your course', 'text'),
    ('home', 'steps.4.description', 'Begin learning with lessons and practical activities.', 'text'),
    ('home', 'steps.5.title', 'Achieve your goals', 'text'),
    ('home', 'steps.5.description', 'Apply your new skills and work toward your career goals.', 'text'),
    ('home', 'steps.6.title', 'Take mock tests', 'text'),
    ('home', 'steps.6.description', 'Practice with mock tests to check your progress.', 'text'),
    ('home', 'steps.7.title', 'Solve quizzes', 'text'),
    ('home', 'steps.7.description', 'Review each lesson and strengthen your understanding.', 'text'),
    ('home', 'steps.8.title', 'Watch video lectures', 'text'),
    ('home', 'steps.8.description', 'Revisit lessons and learn at a pace that works for you.', 'text'),
    ('global', 'nav.home', 'Home', 'text'),
    ('global', 'nav.courses', 'Courses', 'text'),
    ('global', 'nav.services', 'Services', 'text'),
    ('global', 'nav.about', 'About', 'text'),
    ('global', 'nav.contact', 'Contact', 'text'),
    ('global', 'nav.login', 'Login / Signup', 'text'),
    ('global', 'footer.home', 'Home', 'text'),
    ('global', 'footer.courses', 'Courses', 'text'),
    ('global', 'footer.services', 'Services', 'text'),
    ('global', 'footer.about', 'About Us', 'text'),
    ('global', 'footer.mentor_one', 'Sree Leyon Ray', 'text'),
    ('global', 'footer.mentor_two', 'Ahasan Ali', 'text'),
    ('global', 'footer.mentor_three', 'Rabby Ahmed', 'text'),
    ('courses', 'heading.eyebrow', 'Pure Academy Programs', 'text'),
    ('courses', 'heading.title_lead', 'Explore our', 'text'),
    ('courses', 'heading.title_accent', 'courses.', 'text'),
    ('courses', 'heading.description', 'Browse the courses and learning programs featured across Pure Academy.', 'text'),
    ('about', 'heading.eyebrow', 'About Pure Academy', 'text'),
    ('about', 'heading.title_lead', 'Learning that turns curiosity into', 'text'),
    ('about', 'heading.title_accent', 'ability.', 'text'),
    ('about', 'description', 'Pure Academy is focused on practical, modern education for aspiring developers and designers. We combine clear explanations, real projects, and supportive guidance to help learners build lasting confidence.', 'text'),
    ('services', 'heading.eyebrow', 'What We Offer', 'text'),
    ('services', 'heading.title_lead', 'Services designed for', 'text'),
    ('services', 'heading.title_accent', 'digital growth.', 'text'),
    ('services', 'heading.description', 'From first concept to final launch, we help ideas become clear, useful, and memorable products.', 'text'),
    ('services', 'web.title', 'Web Development', 'text'),
    ('services', 'web.description', 'Fast, accessible, and responsive websites built with clean HTML, CSS, and JavaScript.', 'text'),
    ('services', 'design.title', 'UI/UX Design', 'text'),
    ('services', 'design.description', 'Thoughtful interfaces that make every screen intuitive, consistent, and easy to use.', 'text'),
    ('services', 'brand.title', 'Brand Identity', 'text'),
    ('services', 'brand.description', 'Distinct visual systems that communicate your message and strengthen your brand.', 'text'),
    ('services', 'web.action', 'Start a project', 'text'),
    ('services', 'design.action', 'Discuss a design', 'text'),
    ('services', 'brand.action', 'Build your brand', 'text'),
    ('services', 'freelancing.eyebrow', 'Practical Career Training', 'text'),
    ('services', 'freelancing.title', 'Learn the skills to start freelancing.', 'text'),
    ('services', 'freelancing.description', 'Build a strong foundation for offering services online, from choosing a skill to presenting your work and communicating with clients.', 'text'),
    ('services', 'freelancing.module1.title', 'Choose your skill', 'text'),
    ('services', 'freelancing.module1.description', 'Explore service areas and plan a learning path that suits your strengths.', 'text'),
    ('services', 'freelancing.module2.title', 'Build your portfolio', 'text'),
    ('services', 'freelancing.module2.description', 'Practice with sample projects and learn how to present your work clearly.', 'text'),
    ('services', 'freelancing.module3.title', 'Work with clients', 'text'),
    ('services', 'freelancing.module3.description', 'Learn about proposals, project communication, and delivering work professionally.', 'text'),
    ('services', 'freelancing.action', 'Ask about Freelancing Training', 'text'),
    ('contact', 'heading.eyebrow', 'Get In Touch', 'text'),
    ('contact', 'heading.title_lead', 'Let’s build something', 'text'),
    ('contact', 'heading.title_accent', 'great.', 'text'),
    ('contact', 'heading.description', 'Have a question or project in mind? Send a message and we’ll start the conversation.', 'text'),
    ('login', 'page_title', 'PURE ACADEMY | Login / Signup', 'text'),
    ('login', 'back_home', 'Back to home', 'text'),
    ('login', 'signin.title', 'Welcome back', 'text'),
    ('login', 'signin.intro', 'Sign in to continue learning with Pure Academy.', 'text'),
    ('login', 'signin.submit', 'Login', 'text'),
    ('login', 'signin.panel_eyebrow', 'Good to have you back', 'text'),
    ('login', 'signin.panel_title', 'Already a member?', 'text'),
    ('login', 'signin.panel_description', 'Sign in to pick up where you left off.', 'text'),
    ('login', 'signin.panel_button', 'Sign in', 'text'),
    ('login', 'signup.title', 'Create your account', 'text'),
    ('login', 'signup.intro', 'Sign up and start building new skills.', 'text'),
    ('login', 'signup.submit', 'Sign up', 'text'),
    ('login', 'signup.panel_eyebrow', 'Your next chapter starts here', 'text'),
    ('login', 'signup.panel_title', 'New to Pure Academy?', 'text'),
    ('login', 'signup.panel_description', 'Create an account and take the next step in your learning journey.', 'text'),
    ('login', 'signup.panel_button', 'Sign up', 'text'),
    ('student-information', 'page_title', 'PURE ACADEMY | Student Information', 'text'),
    ('student-information', 'browse_courses', 'Browse courses', 'text'),
    ('student-information', 'sign_out', 'Sign out', 'text'),
    ('student-information', 'heading.eyebrow', 'Student Enrollment', 'text'),
    ('student-information', 'heading.title_lead', 'Student', 'text'),
    ('student-information', 'heading.title_accent', 'Information', 'text'),
    ('student-information', 'heading.description', 'Complete these details so Pure Academy can contact your family about enrollment.', 'text'),
    ('student-information', 'privacy_notice', 'Your password is handled by Supabase Authentication and is never copied into this profile. The student and family details below are saved in this browser and, when you are signed in, in your private account.', 'text'),
    ('student-information', 'form.title', 'Student details', 'text'),
    ('student-information', 'form.student_name', 'Student full name', 'text'),
    ('student-information', 'form.email', 'Account email', 'text'),
    ('student-information', 'form.father_name', 'Father’s name', 'text'),
    ('student-information', 'form.mother_name', 'Mother’s name', 'text'),
    ('student-information', 'form.parent_phone', 'Parent / guardian mobile', 'text'),
    ('student-information', 'form.course_interest', 'Course of interest', 'text'),
    ('student-information', 'form.education_level', 'Current education level', 'text'),
    ('student-information', 'form.optional', '(optional)', 'text'),
    ('student-information', 'form.address', 'Current address', 'text'),
    ('student-information', 'form.consent', 'I confirm the student and parent/guardian agree to share these details for enrollment-related contact.', 'text'),
    ('student-information', 'form.save', 'Save student information', 'text'),
    ('student-information', 'form.remove_local', 'Remove saved copy from this browser', 'text'),
    ('student-information', 'form.local_note', 'Removing this browser copy does not delete the profile saved to your online account.', 'text'),
    ('student-information', 'form.switch_account', 'Need to switch accounts?', 'text'),
    ('student-information', 'form.login_link', 'Return to Login / Signup', 'text'),
    ('enroll', 'page_title', 'PURE ACADEMY | Enroll', 'text'),
    ('enroll', 'student_information_nav', 'Student information', 'text'),
    ('enroll', 'heading.eyebrow', 'Course Enrollment', 'text'),
    ('enroll', 'heading.title_lead', 'Submit payment', 'text'),
    ('enroll', 'heading.title_accent', 'reference', 'text'),
    ('enroll', 'heading.description', 'Send the course fee using a listed mobile wallet, then submit the transaction ID and sender number for manual review.', 'text'),
    ('enroll', 'login_required', 'Sign in and complete your student information before enrollment.', 'text'),
    ('enroll', 'login_link', 'Login / Signup', 'text'),
    ('enroll', 'student_information_link', 'Open student information', 'text'),
    ('enroll', 'form.title', 'Payment details', 'text'),
    ('enroll', 'form.course', 'Course', 'text'),
    ('enroll', 'form.payment_method', 'Payment method', 'text'),
    ('enroll', 'form.transaction_id', 'Transaction ID', 'text'),
    ('enroll', 'form.sender_phone', 'Sender mobile number', 'text'),
    ('enroll', 'form.submit', 'Submit for review', 'text'),
    ('enroll', 'history.title', 'Your payment submissions', 'text'),
    ('lessons', 'page_title', 'PURE ACADEMY | Course Lessons', 'text'),
    ('lessons', 'enrollment_link', 'My enrollment', 'text'),
    ('lessons', 'heading.eyebrow', 'Protected Course Content', 'text'),
    ('lessons', 'heading.title', 'Course Lessons', 'text'),
    ('lessons', 'heading.description', 'Lessons and files are available only to students with an approved enrollment.', 'text'),
    ('lessons', 'login_link', 'Login / Signup', 'text'),
    ('lessons', 'login_note', 'if you need to switch accounts.', 'text'),
    ('mentor-1', 'name.first', 'Sree Leyon', 'text'),
    ('mentor-1', 'name.last', 'Ray', 'text'),
    ('mentor-1', 'role', 'AI & Digital Marketing Expert', 'text'),
    ('mentor-1', 'description', 'Mentor at Pure Academy with a focus on AI and digital marketing.', 'text'),
    ('mentor-1', 'fact.one', 'Focus: Artificial Intelligence', 'text'),
    ('mentor-1', 'fact.two', 'Focus: Digital Marketing', 'text'),
    ('mentor-2', 'name.first', 'Ahasan', 'text'),
    ('mentor-2', 'name.last', 'Ali', 'text'),
    ('mentor-2', 'role', 'Professional Designer', 'text'),
    ('mentor-2', 'description', 'Mentor at Pure Academy with a focus on professional design.', 'text'),
    ('mentor-2', 'fact.one', 'Focus: Design', 'text'),
    ('mentor-2', 'fact.two', 'Role: Professional Designer', 'text'),
    ('mentor-3', 'name.first', 'Rabby', 'text'),
    ('mentor-3', 'name.last', 'Ahmed', 'text'),
    ('mentor-3', 'role', 'Graphic Designer & Spoken English Expert', 'text'),
    ('mentor-3', 'description', 'Mentor at Pure Academy with a focus on graphic design and spoken English.', 'text'),
    ('mentor-3', 'fact.one', 'Focus: Graphic Design', 'text'),
    ('mentor-3', 'fact.two', 'Focus: Spoken English', 'text')
on conflict (page_slug, content_key) do nothing;

insert into public.site_content (page_slug, content_key, content_value, content_type, alt_text)
values
    ('global', 'brand.logo', '/Images/pure-academy-mark.png', 'image', 'Pure Academy logo'),
    ('about', 'stats.paths_value', '10+', 'text', null),
    ('about', 'stats.paths_label', 'Learning Paths', 'text', null),
    ('about', 'stats.projects_value', '50+', 'text', null),
    ('about', 'stats.projects_label', 'Projects', 'text', null),
    ('about', 'stats.practical_value', '100%', 'text', null),
    ('about', 'stats.practical_label', 'Practical', 'text', null),
    ('home', 'mentors.image.one', '/Images/Mentors/mentor-1.jpg', 'image', 'Sree Leyon Ray'),
    ('home', 'mentors.image.two', '/Images/Mentors/mentor-2.jpg', 'image', 'Ahasan Ali'),
    ('home', 'mentors.image.three', '/Images/Mentors/mentor-3.jpg', 'image', 'Rabby Ahmed'),
    ('login', 'login.image.signup', '/Images/Login/log.svg', 'image', ''),
    ('login', 'login.image.signin', '/Images/Login/register.svg', 'image', ''),
    ('mentor-1', 'profile.image', '/Images/Mentors/mentor-1.jpg', 'image', 'Sree Leyon Ray'),
    ('mentor-2', 'profile.image', '/Images/Mentors/mentor-2.jpg', 'image', 'Ahasan Ali'),
    ('mentor-3', 'profile.image', '/Images/Mentors/mentor-3.jpg', 'image', 'Rabby Ahmed')
on conflict (page_slug, content_key) do nothing;

insert into storage.buckets (id, name, public)
values
    ('site-assets', 'site-assets', true),
    ('course-content', 'course-content', false)
on conflict (id) do update set public = excluded.public;

drop policy if exists "Public can read site assets" on storage.objects;
create policy "Public can read site assets"
    on storage.objects for select to anon, authenticated
    using (bucket_id = 'site-assets');

drop policy if exists "Approved students can read course files" on storage.objects;
create policy "Approved students can read course files"
    on storage.objects for select to authenticated
    using (
        bucket_id = 'course-content'
        and exists (
            select 1
            from public.enrollments e
            where e.user_id = (select auth.uid())
              and e.course_id = split_part(storage.objects.name, '/', 1)
              and e.status = 'approved'
        )
    );
