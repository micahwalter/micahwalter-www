# Architecture

## Architecture Analysis

### System Overview

Posts are markdown files in Git. Build scripts and `lib/content.ts` read them, and Next.js exports the site as static HTML. Hosting and the newsletter backend were not scanned.

### Architectural Style

Static site with a file-based content store. Evidence: `lib/content.ts` reads `content/posts` from disk, and the `prebuild` script writes the feed, sitemap and search index. Photos are the exception: `scripts/import-photos.js` writes them to DynamoDB.

### Component Relationships

```mermaid
flowchart LR
    CLI[Blog CLI] --> Create[Post Creator]
    CLI --> Import[Photo Importer]
    CLI --> Send[Email Sender]
    Create --> Posts[(content/posts index.md)]
    Import --> Table[(DynamoDB photos)]
    Posts --> Library[Content Library]
    Posts --> Generators[Static File Generators]
    Posts --> Send
    Library --> Pages[Next.js pages]
```

Text fallback: the Blog CLI starts the Post Creator, Photo Importer and Email Sender. The Post Creator writes `index.md` files. The Content Library, Static File Generators and Email Sender read them. The Photo Importer writes to DynamoDB instead.

### Data Flow

1. A post folder is named `YYYY-MM-DD-slug` and holds `index.md`.
2. Readers list the folders, open `index.md` and skip any folder without one.
3. The slug is the folder name without its date. A markdown photo with an `id` uses the `id` instead in `lib/content.ts` and `generate-posts-json.js`.
4. Drafts are left out, except in development.

### Key Design Decisions

- **The file name is fixed in code.** Each reader has `index.md` written in, with no fallback to `index.mdx`. A post saved as `index.mdx` is skipped without a warning (`lib/content.ts:49-53`).
- **Photos moved to DynamoDB**, so photo details can change without a site build.

### Improvement Opportunities

See `code-quality-assessment.md`.

## Interaction Diagrams

### Create and publish a blog post

```mermaid
sequenceDiagram
    participant Author
    participant CLI as Blog CLI
    participant Creator as Post Creator
    participant Files as content/posts
    participant Build as Site build
    Author->>CLI: blog post:new
    CLI->>Creator: run create-post.js
    Creator->>Files: write index.md
    Author->>Files: edit and set draft to false
    Build->>Files: read index.md
    Build-->>Author: static pages
```

Text fallback: the author runs `blog post:new`, which writes `index.md`. The author edits it and sets `draft: false`. The build then reads `index.md` and makes the pages.

### Import a photo

```mermaid
sequenceDiagram
    participant Author
    participant Importer as Photo Importer
    participant Files as content/posts
    participant Table as DynamoDB
    Author->>Importer: blog photos:import
    Importer->>Files: copy the image only
    Importer->>Table: save the photo record
```

Text fallback: the import copies the image into a post folder and saves the details to DynamoDB. It writes no `index.md`.
