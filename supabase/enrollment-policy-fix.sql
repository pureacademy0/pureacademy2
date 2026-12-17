-- Run in Supabase SQL Editor to fix enrollment policy recursion.
-- Run this as postgres (Supabase SQL Editor) so the view can check course
-- availability without re-entering the courses RLS policy.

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
