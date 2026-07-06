# Project Structure (Pre-Phase 8)

This is the canonical structure of the AI Content Factory orchestrator.

## Orchestrator Server (`E:\AI-Content-Factory\ai\`)

```text
ai/
├── config/
│   └── config.js              # Global configuration, env loading, defaults, and validation
├── controllers/
│   ├── imageController.js     # Image routing and HTTP mapping
│   ├── projectController.js   # Main pipeline orchestration HTTP mapping
│   ├── sceneController.js     # Scene routing
│   ├── scriptController.js    # Script routing
│   └── voiceController.js     # Voice routing
├── engines/
│   ├── image/index.js         # ComfyUI Image Generation Logic
│   ├── pipeline/index.js      # Main Pipeline Orchestrator (The core state machine)
│   ├── scene/index.js         # Scene Splitting Logic (Ollama)
│   ├── script/index.js        # Script Generation Logic (Ollama)
│   ├── subtitle/index.js      # Placeholder (For Phase 8)
│   ├── video/index.js         # Placeholder
│   └── voice/index.js         # Voice Generation Logic (Python TTS server)
├── routes/
│   ├── image.js               # Express Router definitions
│   ├── index.js               # Main Router
│   ├── project.js             # ...
│   ├── scene.js               # ...
│   ├── script.js              # ...
│   └── voice.js               # ...
├── utils/
│   ├── logger.js              # Global unified logger (console + project.log)
│   └── projectStatus.js       # In-memory Map of project status with 24-hr auto-cleanup
└── server.js                  # Express Entry point & Global Error Handlers
```

## Workflows & External Servers
```text
comfyui/                       # Git submoduled ComfyUI directory
workflows/
└── comfyui/
    └── workflow.json          # Standard node map for SDXL/Flux image generation
voice-server/                  # Python TTS service (Kokoro)
```

## Generated Content Output (`E:\AI-Content-Factory\output\`)

The `OUTPUT_PATH` (configurable via `.env`) dictates where all AI generated files land. By default, it produces the following per-project layout.

```text
output/
├── audio/                     # General audio cache
├── images/                    # General images cache
├── scripts/                   # General script cache
└── projects/
    └── project_20260706_123045/
        ├── manifest.json      # Pipeline state (Resume supported)
        ├── images/            # Scene images (scene_1.png, ...)
        ├── logs/
        │   └── project.log    # Highly detailed execution trace for this specific project
        ├── metadata/
        │   └── metadata.json  # Complete AI parameters, seeds, checkpoints, prompts used
        ├── scene/
        │   └── scenes.json    # The structured JSON parsed from Ollama
        ├── script/
        │   └── script.txt     # The raw generated narration text
        ├── subtitles/         # Empty (Phase 8 placeholder)
        ├── thumbnail/         # Empty (Future placeholder)
        ├── video/             # Empty (Phase 8 FFmpeg placeholder)
        └── voice/
            └── voice_full.wav # The synthesized narration audio
```
