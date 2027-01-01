# Cody Rouse · Blog Studio

Write and preview posts locally for [costerou.github.io](https://costerou.github.io/).
Blood 0.0.30 builds the public site. GitHub Pages deploys only the generated
`site/` directory. The editor and server stay on your computer.

## Open Studio

From the repository root, run `./studio.sh`. It builds both programs, starts
Studio on <http://127.0.0.1:4321> and opens your browser. Keep the terminal
open and press **Ctrl+C** there to stop the server. Launching again on the
same port opens the running Studio.

- Use `./studio.sh --no-open` to start without opening a browser.
- Use `./studio.sh --port 4322` or `PORT=4322 ./studio.sh` to change ports.
  The flag takes precedence. Run `./studio.sh --help` for usage.
- For an Omarchy or other Linux desktop shortcut, run
  `./studio/install-desktop.sh` once from the checkout you plan to use.
  Search for **Costerou Blog Studio** in the app launcher. Rerun the
  installer if you move the checkout.

## Set up another Linux laptop

Start with Bash, Git and curl. Install `xdg-utils` for automatic browser opening.

```sh
git clone https://github.com/costerou/costerou.github.io.git
cd costerou.github.io
./studio/setup.sh
./studio.sh
```

Setup uses the pinned Blood installer under `~/.blood` if needed, without
sudo. It checks media tools and publishing credentials, fetches locked
dependencies, then checks, tests and builds the generator and Studio.
The launcher also runs setup if it cannot find the pinned compiler.

For uploads, install ImageMagick 7 (`magick`) and FFmpeg (`ffmpeg` and
`ffprobe`). Setup prints package commands for Arch/Omarchy, Ubuntu/Debian
and Fedora. You can write and preview text without these tools.

Before publishing, check `git var GIT_AUTHOR_IDENT`. If needed, set your
identity for this checkout and sign in with a GitHub account that can push
to the repository. Replace the sample values with your own.

```sh
git config user.name "Your Name"
git config user.email "you@example.com"
gh auth login
gh auth setup-git
gh auth status
```

## Write and preview

1. Start a draft. Choose a title, date and permanent slug such as
   `a-first-post`. Use lowercase letters, digits and single hyphens, up to
   80 characters. Save before adding uploads.
2. Write rich Markdown with headings, emphasis, links, lists, blockquotes
   and fenced code. Preview uses the public renderer, including for unsaved
   edits. Raw HTML is escaped.
3. Drag and drop or paste images. Add descriptive alt text, including for
   a cover image. Set an excerpt and tags as needed.
4. Save locally to keep editing, or use **Publish** when ready.

JPEG, PNG and WebP uploads up to 20 MiB become WebP images fitting within
1920 × 1920 pixels. MP4, WebM, MP3 and Ogg uploads up to 100 MiB retain
their original bytes. Media lives in `assets/posts/<slug>/`.

For API uploads before creating a post, send the raw file to
`POST /api/media/upload?name=photo.png` with `X-Studio-Slug: a-first-post`,
the matching `Content-Type` and the local Studio URL as `Origin`. Use
`media.url` from the response in the post. For saved posts, use
`POST /api/media/<slug>?name=photo.png` without the slug header.

For a lightweight YouTube embed, paste a watch or youtu.be URL on a line
by itself. You can also use these Markdown extensions. Replace example
paths and the video ID with your own.

```md
:::youtube https://youtu.be/VIDEO_ID
:::video /assets/posts/a-first-post/walk.mp4
:::audio /assets/posts/a-first-post/birds.ogg

:::gallery
![The trail at sunrise](/assets/posts/a-first-post/trail.webp)
![A bend in the river](/assets/posts/a-first-post/river.webp)
:::

:::callout tip
Bring **water** for the climb.
:::
```

Galleries take one Markdown image per line. Callouts support `note`,
`info`, `tip` and `warn`.

## Publish now or schedule

**Save** writes local files. **Publish** saves the post as published,
syncs with `origin/main`, validates the proposed build, commits the selected
post and its media, and pushes to `main`. A successful push starts a Pages
build. Check [Actions](https://github.com/costerou/costerou.github.io/actions)
for deployment status.

**Scheduled posts and their media become public in the GitHub repository
as soon as you push.** Keep private material local. Drafts stay off the
generated site. A published post appears on the first successful build at
or after `publish_at`, or midnight UTC on its date if no time is set.
Actions rebuilds hourly at 17 minutes past the hour, including 00:17 UTC.
Runs can be delayed. To rebuild manually, choose **Actions → Publish blog
→ Run workflow** on `main`.

Deleting a post in Studio removes its local source and retains media.
It does not automatically remove anything from GitHub or the live site.

## Files and local builds

New posts are UTF-8 Markdown in `posts/<slug>.md`. For example,
`posts/a-first-post.md` could contain the following draft.

```md
---
title: "A first post"
slug: "a-first-post"
date: "2027-01-01"
updated: null
status: "draft"
publish_at: null
excerpt: ""
tags: ["life", "travel"]
cover: ""
cover_alt: ""
---
Hello **world**.
```

Use `status: "published"` and a UTC timestamp such as
`publish_at: "2027-01-01T15:00:00Z"` for a timed release. Studio stamps
`updated` on save. A cover requires a local image URL under the post's
media directory and nonblank `cover_alt`.

Legacy Markdown and plain text files without frontmatter remain published
and read-only in Studio until migrated. Their first nonblank line supplies
the title, with an optional leading `# `. Existing `/posts/name.html` and
`/posts/name.txt.html` links continue to work.

To test and inspect the public site locally with Python 3 installed, run

```sh
export PATH="$HOME/.blood/bin:$PATH"
blood pkg fetch
blood --frozen check
blood --frozen test
blood --frozen build --dev
./blog
python3 -m http.server 8000 --bind 127.0.0.1 --directory site
```

Open <http://127.0.0.1:8000/>. Rerun `./blog` after edits. Generated
pages, tag archives, RSS, Atom and the sitemap live in `site/`. Edit the
sources instead. An existing domain file is preserved on deployment.

## Troubleshooting

- **Browser didn't open?** Copy the printed URL into your browser. Use
  `127.0.0.1` with the printed port so the server accepts the origin.
- **Wrong checkout or port in use?** Stop the old server in its terminal
  or choose a different port. A running Studio on that port is reused.
- **Build failed?** Run `./studio/setup.sh` again from the full checkout.
  Check network access for package downloads and `blood --version` for 0.0.30.
- **Upload failed?** Check file type and size, then run `magick -version`
  and `ffprobe -version`. Older distributions may only supply `convert`.
- **Publish blocked?** Inspect `git status`, `git remote -v` and
  `gh auth status`. Use `main` with the original repository as `origin`.
  Resolve conflicts, unrelated tracked or staged changes and unexpected
  local commits before retrying. Preserve your edits.
- **Post missing?** Check its status, UTC release time and latest Pages run.
  With no visible posts the homepage shows “First posts coming soon”.

Newsreader and DM Sans are self-hosted under the SIL Open Font License.
The licenses are in `assets/`.
