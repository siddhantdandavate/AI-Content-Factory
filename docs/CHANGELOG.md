# Changelog

All notable changes to the AI Content Factory project will be documented in this file.

## [Unreleased] (Milestone 8A)

### Added
- **Timeline Engine** (`engines/timeline/index.js`) to convert `scenes.json` into a single source of truth `timeline.json`.
- Strict validation in the Timeline Engine to ensure that total scene durations exactly match voice duration, preventing overlaps or gaps.
- Camera motions, transitions, and assets are parameterized explicitly for programmatic rendering via FFmpeg.
- **Timeline API Endpoints** (`POST /generate-timeline` and `GET /timeline/:projectId`).

## [Unreleased] (Pre-Phase 8)
### Added
- **Global Logger Utility** (`utils/logger.js`) to provide unified, multi-level logging (INFO, WARN, ERROR, DEBUG) to both the console and a `project.log` file within each project's directory.
- **`GET /health` Endpoint** to allow infrastructure monitoring.
- **Documentation Directory** (`/docs`) with structured reference files.
- **Engine Standardized Responses**: All engines now return exactly `{ success, engine, data, metadata, duration, timestamp, version }`.
- **Controller Standardized Errors**: All API controllers now return a strict `{ success: false, engine, stage, error, message, timestamp }` format on failure.
- **ComfyUI Retry Logic**: Graceful degradation/retry mechanism introduced for ComfyUI timeouts via `.env` parameters (`COMFY_RETRY_COUNT`, `COMFY_RETRY_DELAY`).
- **Python Voice Server Retry Logic**: Implemented identical retry architecture for the text-to-speech component.
- **Status Auto-Cleanup**: `projectStatus.js` now implements a periodic sweeping interval that drops `Completed` or `Failed` projects older than `STATUS_RETENTION_HOURS` to prevent server memory leaks.
- **Placeholders** for `video` and `subtitle` engines mapped out for Phase 8.

### Changed
- **`server.js`** refactored to cleanly import a centralized `config.js` and validate application parameters heavily before successfully booting HTTP.
- **`scene/index.js`** mock logic removed; fully restored to interacting with the Ollama API with graceful JSON block extraction.
- **`pipeline/index.js`** fully rewritten to use `logger.js` instead of primitive `appendFile`, ensuring timestamps and block-level formatting.
- `metadata.json` and `manifest.json` now definitively track Engine versions and global application versions for perfect reproducibility.

### Removed
- Removed synchronous file system operations (`fs.writeFileSync`) from all standard request processing paths; entirely transitioned to `fs.promises`.
- Hardcoded configurations have been expunged and moved natively to `.env`.
- Duplicated logging logic stripped out of engines to favour the centralized `Logger` class.
