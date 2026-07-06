# API Reference (Pre-Phase 8)

## Overview
This document describes the API exposed by the **AI Content Factory** orchestrator.

**Base URL**: `http://localhost:3000/api`

---

## 1. Project Management

### Generate a Project (End-to-End)
**Endpoint**: `POST /generate-project`
**Description**: Initiates a full project generation pipeline (Script -> Scenes -> Images -> Voice).

**Request Body**:
```json
{
    "topic": "Why do airplanes fly?"
}
```

**Successful Response** (200 OK):
```json
{
    "success": true,
    "projectId": "project_20260706_123045",
    "projectFolder": "E:\\AI-Content-Factory\\output\\projects\\project_20260706_123045",
    "completedStages": ["Script", "Scene", "Image", "Voice"],
    "failedStage": null,
    "metadata": { ... },
    "timestamp": "2026-07-06T12:30:45.000Z",
    "version": "0.1.0"
}
```

### Get Project Status
**Endpoint**: `GET /project-status/:projectId`
**Description**: Polls the in-memory orchestrator for the current project generation progress.

**Successful Response** (200 OK):
```json
{
    "success": true,
    "projectId": "project_20260706_123045",
    "status": "Generating Images",
    "currentStage": "Image",
    "progress": 50,
    "startedAt": 1690123045000,
    "estimatedCompletion": null,
    "completedStages": ["Script", "Scene"],
    "failedStages": []
}
```

---

## 2. Individual Engines (Testing & Verification)

### Generate Script
**Endpoint**: `POST /generate-script`
**Request Body**: `{ "topic": "Why do airplanes fly?" }`
**Response**: `{ "success": true, "engine": "Script", "data": { "script": "..." }, "metadata": {...}, "duration": 4500, "timestamp": "...", "version": "0.1.0" }`

### Generate Scenes
**Endpoint**: `POST /generate-scenes`
**Request Body**: `{ "script": "..." }`
**Response**: `{ "success": true, "engine": "Scene", "data": { "totalScenes": 5, "scenes": [...] }, "metadata": {...}, "duration": 5000, "timestamp": "...", "version": "0.1.0" }`

### Generate Image
**Endpoint**: `POST /generate-image`
**Request Body**: `{ "prompt": "Cinematic shot of an airplane" }`
**Response**: `{ "success": true, "engine": "Image", "data": { "image": "..." }, "metadata": {...}, "duration": 12000, "timestamp": "...", "version": "0.1.0" }`

### Generate Voice
**Endpoint**: `POST /generate-voice`
**Request Body**: `{ "text": "Why do airplanes fly?" }`
**Response**: `{ "success": true, "engine": "Voice", "data": { "file": "..." }, "metadata": {...}, "duration": 3000, "timestamp": "...", "version": "0.1.0" }`

---

## 3. Server Health

### Health Check
**Endpoint**: `GET /health`
**Description**: Checks if the orchestrator server is alive and responding.

**Response**:
```json
{
    "success": true,
    "status": "UP",
    "timestamp": "2026-07-06T12:00:00.000Z",
    "version": "0.1.0"
}
```

---

## Standardized Error Schema
If any endpoint fails, it returns a standard JSON error:
```json
{
    "success": false,
    "engine": "Voice",
    "stage": "Validation",
    "error": "ValidationError",
    "message": "Text is required.",
    "timestamp": "2026-07-06T12:15:00.000Z"
}
```
