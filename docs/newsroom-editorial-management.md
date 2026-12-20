# Newsroom and Editorial Management

Tenant admins can manage article workflow, scheduling, contributors, regional
categories, media, and revisions from the admin newsroom.

## Editorial workflow

Articles move through `DRAFT` → `IN_REVIEW` → `APPROVED` → `PUBLISHED`.
Admins can publish drafts directly. Articles can be scheduled only after
approval; a tenant-scoped background job publishes them when their scheduled
time arrives. Cancelling a schedule returns the article to `APPROVED`.

The article editor supports Telugu and English articles. Articles with the same
translation group and different language values are linked on the public
article page when both translations are published. Contributors and editor or
reviewer assignments are tenant members.

## Media and revisions

The tenant media library supports JPEG, PNG, WebP, AVIF, MP4, and WebM files.
Uploads use tenant-prefixed R2 keys and are checked against the uploaded
object's size and content type before they are registered. Alt text and captions
are editable in the library.

Article revisions include the article fields and its categories, contributors,
related stories, and editorial assignments. Restoring a revision preserves the
article's current publication status and records the pre-restore state as a new
revision.

## Regional categories and public article features

Categories support up to three levels. Regional categories follow
`DISTRICT` → `MANDAL` → `VILLAGE`; general categories may nest under general
categories. Public articles expose only published related stories and
translations. Social share links and Open Graph/Twitter metadata use the
article's social title and description when configured; `noIndex` disables
search indexing for that article.

## Database migration

Apply the pending newsroom schema using the backend migration command:

```powershell
cd backend
npm run db:migrate
```

The migration adds workflow states and metadata, tenant-scoped newsroom tables,
regional category levels, and a backfill for existing active article authors.
