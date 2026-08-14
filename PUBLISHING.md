# Publishing Engine v0.8.0

The Publishing Engine securely distributes generated Content Packages to remote platforms like YouTube. It operates entirely independently of the Generation Pipeline (`generateProject()`), ensuring that automatic generation does not implicitly lead to automatic publication.

## Core Principles

1. **Separation of Concerns**: Publishing strictly consumes `final.mp4`, `thumbnail.jpg`, `final.srt`, and `metadata.json`. It will never regenerate them.
2. **Idempotency**: Every successful upload creates a `publishing/publish.json` containing an `inputSignature`. If an identical package is submitted for publishing, it is safely skipped.
3. **Resilience**: Features exponential backoff for transient network errors and a resumable upload process.

## Environment Configuration

Configure the global `.env` file before triggering a publish.

```env
# MOCK mode prevents any real network calls. Ideal for CI and local testing.
AUTH_MODE=oauth   # 'mock' or 'oauth'

# Perform full validation and preparation, but skip the upload entirely.
PUBLISH_DRY_RUN=false

# YouTube OAuth Configuration
YOUTUBE_CLIENT_ID=your_client_id
YOUTUBE_CLIENT_SECRET=your_client_secret
YOUTUBE_REDIRECT_URI=http://localhost:3000/oauth2callback
YOUTUBE_DEFAULT_PRIVACY=private
```

> [!CAUTION]
> Never commit OAuth secrets or tokens. They are strictly excluded via `.gitignore` and redacted in structured logs.

## The API

To trigger a publishing job:

```http
POST /api/publish
Content-Type: application/json

{
    "projectId": "12345",
    "platform": "youtube",
    "privacy": "unlisted",
    "dryRun": false
}
```

You can check job status:

```http
GET /api/publish-status/:jobId
```

Or gracefully abort the upload:

```http
POST /api/publish-cancel/:jobId
```

## Security & Privacy Safety

- **Default Privacy**: Always defaults to `private` unless explicitly overridden. `public` is never the implicit fallback.
- **Redaction**: All OAuth tokens and secrets are redacted before hitting the `Logger` utility.
- **Dry-Run Mode**: Use `PUBLISH_DRY_RUN=true` to preview the payload without network side-effects.
