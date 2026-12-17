update public.site_content
set content_value = 'Sree Leyon', updated_at = now()
where page_slug = 'mentor-1'
  and content_key = 'name.first'
  and content_value = 'Sree Liton';

update public.site_content
set content_value = 'Sree Leyon Ray', updated_at = now()
where page_slug = 'global'
  and content_key = 'footer.mentor_one'
  and content_value = 'Sree Liton Ray';

update public.site_content
set alt_text = 'Sree Leyon Ray', updated_at = now()
where alt_text = 'Sree Liton Ray'
  and (
      (page_slug = 'home' and content_key = 'mentors.image.one')
      or (page_slug = 'mentor-1' and content_key = 'profile.image')
  );
