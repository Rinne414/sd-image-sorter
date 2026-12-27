# Third-Party Models

SD Image Sorter is local-first, but model weights and large runtime assets are
user data. The application source and every portable/archive package contain
no model payloads. The Model Manager downloads a selected model from its
official source, verifies the required files, and stores them under the user's
`data/models/` directory. The aesthetic linear head is an exception: it lives
in `models/aesthetic/` at the project root.

## Delivery Rules

- Models are never redistributed, mirrored, or packed into a release archive.
- Model Manager **Prepare / Download** is the supported installation path.
- The bulk downloader lets users select several missing features in one run.
- Download progress, per-file validation, errors, and restart requirements are
  printed in the launcher console and shown in the UI.
- A Python dependency installation can require closing and restarting the app;
  the next Prepare run resumes file verification/download.
- Existing `data/` is user state. Updates and package extraction must preserve it.

## Supported Model Matrix

| Feature | Model/source | Delivery | Notes |
|---|---|---|---|
| Default tagging | `KaraKaraWitch/haruka-tagger` (`haruka-tagger.onnx`) | Model Center (the "Taggers" card) | Apache-2.0; commit-pinned; ~800 MB with its tag file. |
| WD14 SwinV2 | `SmilingWolf/wd-swinv2-tagger-v3` | Model Manager | WD14 ONNX + `selected_tags.csv`; the default revision is pinned. Used by requests that name no tagger. |
| Other WD14 taggers | EVA02, ConvNeXt, ViT, ViT-Large | Model Manager | Existing optional catalog entries; no weights are shipped. |
| PixAI Tagger v1.0 (light) | `Mexes/pixai-tagger-v1.0-onnx-fp32-fp16-int8` (`model_fp16_mha.onnx`, half-precision ONNX export of `pixai-labs/pixai-tagger-v1.0`) | Model Manager (WD14 card) | Both Apache-2.0; commit-pinned; ~950 MB; the same tags as the full file on 200 pictures. |
| PixAI Tagger v1.0 (full file) | `noaione/pixai-tagger-v1.0-onnx` (ONNX export of `pixai-labs/pixai-tagger-v1.0`) | Model Manager (WD14 card) | Both Apache-2.0; commit-pinned; ~2 GB; official 1008 px RescalePad preprocessing and per-category thresholds. Kept for those who already have it. |
| DanbooruTagQuery B/16 and L/16 | `realphongha/danbooru-tag-query` (`models/DanbooruTagQuery_{b16,l16}_448x448/`) | Model Manager (WD14 card) | Built with DINOv3: the weights are under Meta's DINOv3 License (no military, warfare, nuclear or espionage use; a copy of the license goes with any redistribution, which this program never does). Commit-pinned; ~370 MB / ~1.2 GB; official bilinear fit on black with ImageNet colours. |
| Modern optional tagger | `cella110n/cl_tagger_v2` (`v2_00`) | Explicit opt-in Model Manager download | Gated Hugging Face repository; the user must accept the terms and configure access. |
| Natural-language captioning | `florence-community/Florence-2-base` | Model Manager | Commit-pinned native Transformers checkpoint; all processor/tokenizer files are required. |
| Censor detection | NudeNet, legacy YOLO, SAM3 | Model Manager / existing source paths | Detector semantics stay separate from matting. |
| Removing backgrounds, training masks | `onnx-community/BiRefNet-ONNX` (`onnx/model_fp16.onnx`, ONNX export of `ZhengPeng7/BiRefNet`) | Model Manager, or on first use | MIT; 467 MB; commit-pinned and SHA-256 verified; ONNX Runtime only, no remote code. |
| Other training masks | `egeorcun/lucida` | Model Manager | Commit-pinned BiRefNet matte; opt-in, MIT weights, remote code loaded only from the local verified snapshot. |
| Similarity search | `Qdrant/clip-ViT-B-32-vision` + text tower | Model Manager | Both vision and text FastEmbed directories must be complete. |
| Everyday-word search that looks at the pictures | `onnx-community/siglip2-base-patch16-224-ONNX` (ONNX export of `google/siglip2-base-patch16-224`) | Model Manager, or the line under a search | Optional, Apache-2.0, 658 MB in three files; commit-pinned and SHA-256 verified. Only the full-precision picture file is used: the half-precision one gives wrong vectors on the graphics card. |
| Exact caption token counts | `openai/clip-vit-large-patch14`, `Qwen/Qwen3-0.6B` and `google/flan-t5-xxl` (`tokenizer.json` only) | Dataset Check step, on request, per base model (SDXL 2 MB, FLUX 2 MB, Krea 2 11 MB, Anima 14 MB) | Tokenizer data files, no weights (CLIP: MIT, from OpenAI CLIP; Qwen3 and T5: Apache-2.0); commit-pinned and SHA-256 verified. Krea 2's Qwen3-VL tokenizer is Qwen3-0.6B's (same vocabulary, merges and token ids), so the same file counts it. The T5 v1.1 XXL tokenizer is read from `google/flan-t5-xxl`, whose `spiece.model` is byte-identical to `google/t5-v1_1-xxl` (which publishes no fast tokenizer). Counting uses the `tokenizers` package. |
| Aesthetic score | LAION head + CLIP ViT-L/14 | Model Manager | Head and backbone/runtime must both be ready. |
| Artist identification | Kaloscope 2.0 + LSNet runtime | Model Manager | Downloaded on demand; not part of a release asset. |
| OppaiOracle / ToriiGate | Existing optional catalog entries | Individual Prepare | Alternatives, not required for the recommended feature set. |

## Required Download Completeness

The downloader fails explicitly if any required file is absent or zero bytes.
The following companion files are part of the runtime contract:

- WD14: `model.onnx` and `selected_tags.csv`.
- PixAI Tagger v1.0: `model.onnx`, its external `model.onnx.data`, and
  `tags.json`.
- Haruka-Tagger: `haruka-tagger.onnx` and `haruka-tagger_metadata.json`.
- DanbooruTagQuery: `model.onnx`, `tag_to_id.json`, and `tag_category.json`
  from the same `models/DanbooruTagQuery_*_448x448/` folder.
- Florence-2 Base: `model.safetensors`, `config.json`, generation and
  processor configuration, merges/vocabulary, and all tokenizer JSON files.
- Lucida: `model.safetensors`, `config.json`, `BiRefNet_config.py`, and
  `birefnet.py`.
- CL Tagger v2: `v2_00/model.onnx`, its external `.onnx.data`,
  `model_vocabulary.json`, `model_metadata.json`, and
  `model_tag_metrics.npz`.
- CLIP vision: `config.json`, `model.onnx`, and
  `preprocessor_config.json`; CLIP text additionally requires the tokenizer
  JSON files and `special_tokens_map.json`.

The starter console emits one structured `[MODEL] file_ready` or
`[MODEL] file_missing` line for every required artifact, including model ID,
revision, endpoint, and size. A successful Prepare response is therefore not
reported until the complete set is present.

## Licensing and Access

The app links to the upstream model page in the Model Manager where relevant.
Lucida's weights are MIT-licensed, while its README lists research-only
training datasets; commercial users must make their own assessment. CL Tagger
v2 is gated by Hugging Face and remains unchecked in the recommended bulk
selection until the user has authorized access.

## Download Sources

- Hugging Face is the default source, with the configured `hf-mirror` fallback.
- ModelScope is used only where the model-specific implementation has a real
  ModelScope source (currently Artist/SAM3 paths). Hugging Face-only models do
  not pretend to be available on ModelScope.
- `HF_ENDPOINT` and the in-app Download Source setting may change endpoint
  order, but never change the pinned model revision or required-file contract.

## Model Roles

BiRefNet and Lucida produce a full-image soft alpha matte. They are not semantic
detectors and must not be offered as a YOLO/NudeNet/SAM3 censor detector. NudeNet, YOLO,
or SAM3 decides *where* a censor region is; BiRefNet removes backgrounds and
makes training masks, and Lucida is used for persistent training masks and
subject-aware dataset geometry.

## Verification Boundary

Model files are downloaded only after an explicit user action. The repository
tests use fake Hub responses for download contracts; real runtime checks are
performed separately on isolated data and never alter a user's gallery.
