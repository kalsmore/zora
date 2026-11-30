alter policy ann_read on silver.announcements using (silver.my_role() is not null);
