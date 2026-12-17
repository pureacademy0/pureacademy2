-- Run this after student_profiles.sql in Supabase Dashboard > SQL Editor.
-- Create and confirm the intended Supabase Auth account before running this file.

alter table public.student_profiles add column if not exists avatar_path text;
alter table public.course_lessons add column if not exists subject text not null default 'General';

create table if not exists public.admin_users (
    user_id uuid primary key references auth.users (id) on delete cascade,
    granted_at timestamptz not null default now()
);

alter table public.admin_users enable row level security;
revoke all on table public.admin_users from anon, authenticated, public;
grant select on public.admin_users to authenticated;

drop policy if exists "Admins can verify their own access" on public.admin_users;
create policy "Admins can verify their own access"
    on public.admin_users for select to authenticated
    using (user_id = (select auth.uid()));

grant select, insert, update, delete on public.courses to authenticated;
grant select, insert, update, delete on public.course_lessons to authenticated;
grant select, insert, update, delete on public.site_content to authenticated;
grant select, insert, update, delete on public.payment_methods to authenticated;
grant select, update (status, admin_note, reviewed_at) on public.enrollments to authenticated;
grant select on public.student_profiles to authenticated;
grant select, update (status) on public.contact_messages to authenticated;

create or replace view public.enrollment_active_courses as
    select id
    from public.courses
    where active = true;

revoke all on public.enrollment_active_courses from anon, public;
grant select on public.enrollment_active_courses to authenticated;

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

drop policy if exists "Admins can manage courses" on public.courses;
create policy "Admins can manage courses"
    on public.courses for all to authenticated
    using (exists (
        select 1 from public.admin_users a
        where a.user_id = (select auth.uid())
    ))
    with check (exists (
        select 1 from public.admin_users a
        where a.user_id = (select auth.uid())
    ));

drop policy if exists "Admins can manage course lessons" on public.course_lessons;
create policy "Admins can manage course lessons"
    on public.course_lessons for all to authenticated
    using (exists (
        select 1 from public.admin_users a
        where a.user_id = (select auth.uid())
    ))
    with check (exists (
        select 1 from public.admin_users a
        where a.user_id = (select auth.uid())
    ));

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

drop policy if exists "Admins can manage site content" on public.site_content;
create policy "Admins can manage site content"
    on public.site_content for all to authenticated
    using (exists (
        select 1 from public.admin_users a
        where a.user_id = (select auth.uid())
    ))
    with check (exists (
        select 1 from public.admin_users a
        where a.user_id = (select auth.uid())
    ));

drop policy if exists "Admins can manage payment methods" on public.payment_methods;
create policy "Admins can manage payment methods"
    on public.payment_methods for all to authenticated
    using (exists (
        select 1 from public.admin_users a
        where a.user_id = (select auth.uid())
    ))
    with check (exists (
        select 1 from public.admin_users a
        where a.user_id = (select auth.uid())
    ));

drop policy if exists "Admins can review enrollments" on public.enrollments;
create policy "Admins can review enrollments"
    on public.enrollments for all to authenticated
    using (exists (
        select 1 from public.admin_users a
        where a.user_id = (select auth.uid())
    ))
    with check (exists (
        select 1 from public.admin_users a
        where a.user_id = (select auth.uid())
    ));

drop policy if exists "Admins can view student profiles" on public.student_profiles;
create policy "Admins can view student profiles"
    on public.student_profiles for select to authenticated
    using (exists (
        select 1 from public.admin_users a
        where a.user_id = (select auth.uid())
    ));

insert into storage.buckets (id, name, public)
values ('student-avatars', 'student-avatars', false)
on conflict (id) do update set public = false;

drop policy if exists "Students can view their own avatar" on storage.objects;
create policy "Students can view their own avatar"
    on storage.objects for select to authenticated
    using (
        bucket_id = 'student-avatars'
        and split_part(name, '/', 1) = (select auth.uid()::text)
    );

drop policy if exists "Admins can view student avatars" on storage.objects;
create policy "Admins can view student avatars"
    on storage.objects for select to authenticated
    using (
        bucket_id = 'student-avatars'
        and exists (
            select 1 from public.admin_users a
            where a.user_id = (select auth.uid())
        )
    );

drop policy if exists "Students can upload their own avatar" on storage.objects;
create policy "Students can upload their own avatar"
    on storage.objects for insert to authenticated
    with check (
        bucket_id = 'student-avatars'
        and split_part(name, '/', 1) = (select auth.uid()::text)
    );

drop policy if exists "Students can update their own avatar" on storage.objects;
create policy "Students can update their own avatar"
    on storage.objects for update to authenticated
    using (
        bucket_id = 'student-avatars'
        and split_part(name, '/', 1) = (select auth.uid()::text)
    )
    with check (
        bucket_id = 'student-avatars'
        and split_part(name, '/', 1) = (select auth.uid()::text)
    );

drop policy if exists "Students can delete their own avatar" on storage.objects;
create policy "Students can delete their own avatar"
    on storage.objects for delete to authenticated
    using (
        bucket_id = 'student-avatars'
        and split_part(name, '/', 1) = (select auth.uid()::text)
    );

drop policy if exists "Admins can manage contact messages" on public.contact_messages;
create policy "Admins can manage contact messages"
    on public.contact_messages for all to authenticated
    using (exists (
        select 1 from public.admin_users a
        where a.user_id = (select auth.uid())
    ))
    with check (exists (
        select 1 from public.admin_users a
        where a.user_id = (select auth.uid())
    ));

drop policy if exists "Admins can upload course files" on storage.objects;
create policy "Admins can upload course files"
    on storage.objects for insert to authenticated
    with check (bucket_id = 'course-content' and exists (
        select 1 from public.admin_users a
        where a.user_id = (select auth.uid())
    ));

drop policy if exists "Admins can update course files" on storage.objects;
create policy "Admins can update course files"
    on storage.objects for update to authenticated
    using (bucket_id = 'course-content' and exists (
        select 1 from public.admin_users a
        where a.user_id = (select auth.uid())
    ))
    with check (bucket_id = 'course-content' and exists (
        select 1 from public.admin_users a
        where a.user_id = (select auth.uid())
    ));

drop policy if exists "Admins can delete course files" on storage.objects;
create policy "Admins can delete course files"
    on storage.objects for delete to authenticated
    using (bucket_id = 'course-content' and exists (
        select 1 from public.admin_users a
        where a.user_id = (select auth.uid())
    ));

-- If this inserts no row, create and confirm this account in Supabase Auth first.
insert into public.admin_users (user_id)
select id
from auth.users
where lower(email) = lower('lutfam82@gmail.com')
on conflict (user_id) do nothing;

-- This returns a row only when the admin account was found and authorized.
select u.id, u.email, a.granted_at
from auth.users u
join public.admin_users a on a.user_id = u.id
where lower(u.email) = lower('lutfam82@gmail.com');
