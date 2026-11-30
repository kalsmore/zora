-- evidence and tlog had no server-side size cap. 25 MB matches what the app allows.
update storage.buckets set file_size_limit = 26214400 where id in ('evidence', 'tlog') and file_size_limit is null;
