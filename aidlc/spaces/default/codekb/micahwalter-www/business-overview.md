# Business Overview

Focused scan: how posts are named, created and read. Other areas are described only from the README.

## Purpose

`micahwalter-www` is a personal blog, photo archive and newsletter, published as a static site at `www.micahwalter.com`.

## Key Functionality

| Content | Where it is kept | How it is made |
|---------|------------------|----------------|
| Blog posts | `content/posts/YYYY-MM-DD-slug/index.md` | `blog post:new`, or by hand |
| Email posts | Same place, with `type: email` | By hand, then sent with `blog email:send` |
| Photos | DynamoDB, with images in S3 | `blog photos:import` |

Photos were once markdown posts too. The readers still accept them, but the import no longer writes them.

## Users

- **Author**: writes posts, imports photos, sends the newsletter.
- **Visitors**: read the site and subscribe.
