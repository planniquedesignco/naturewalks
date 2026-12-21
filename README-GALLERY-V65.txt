NatureWalks V65 — Gallery Management
====================================
Overlay the included files onto your existing repository, preserving paths.
Do not replace or clear your assets directory, database, booking files or media bucket.
This update is based on the main project archive plus V64 frontend update.

Files to REPLACE:
  app.js
  index.html
  admin.html
  admin-v11.js
  functions/api/backend.js
Files to ADD:
  gallery-source.js
  gallery-admin.js
  gallery-admin.css
This README is for reference only.

Deploy to the existing Cloudflare Pages project using its existing settings.
The D1 binding DB and R2 binding MEDIA must remain configured, just as for the existing website.
No new SQL commands or migration are required: Gallery Management uses the existing settings table.
Do not rerun or reset the database schema.

How to use:
1. Log in to Admin and select Gallery in the sidebar.
2. The current gallery is discovered from the original numbered assets, preserving the previous display order. Consecutive additions up to photo-999.jpg are detected, with scanning stopping after 16 consecutive missing numbers.
3. Click Add images to upload JPG, PNG or WebP (other formats only if the browser supports decoding). Choose multiple files. Each is resized to at most 1600px and converted to WebP.
4. Use up/down buttons or desktop drag-and-drop to change order. Click the trash control to remove a photo. Click a photo to preview.
5. Click Save changes. The public gallery then reads the stored order and count, including an intentionally empty gallery.
6. After the first save, manage future photos using the Admin rather than GitHub filenames.
7. Open View gallery in a new tab and refresh to verify.
If another administrator saves first, use Reload to refresh the gallery and reapply your edits.

The gallery can hold up to 1000 photos; it is not limited to 20. For large additions, upload and save in smaller batches (e.g. 20–30 images) to stay within Cloudflare request limits.
Removing a photo removes it from this gallery only; the original asset or R2 object is deliberately retained to avoid breaking other content. Unsaved uploaded photos may also remain in R2.
No change to Admin password, payment, database schema or booking flow.
Checks completed: JavaScript syntax; mock D1/R2 tests for access control, validation, saved ordering, removal, empty state, conflict handling, legacy import. Live Cloudflare and browser visual tests still pending (local browser unavailable).
