# Code map

Generated from the code by `python scripts/generate_code_map.py`. Do not edit by hand: change the code, then run that command. A backend test fails while this file is out of date.

Descriptions are the first line of each module's docstring or leading comment, so a wrong line here means the file's own header should be fixed.

`(tests: ...)` lists test files matched by name: backend names are relative to `backend/tests/`, frontend ones to `tests/e2e/specs/`.

## Backend root (`backend/`)

Single modules first (the `db_*` files are the SQLite layer behind `database.py`), then packages.

- `aesthetic.py`: LAION Aesthetic Predictor integration. (tests: `test_aesthetic_availability_cache.py`, `test_aesthetic_missing_torch.py`, `test_aesthetic_service.py` and 2 more)
- `aesthetic_backbone.py`: Where the aesthetic predictor's CLIP ViT-L/14 backbone lives in a cache.
- `ai_runtime_guard.py`: Shared guardrails for heavy local AI runtimes. (tests: `test_ai_runtime_guard.py`)
- `anime_aesthetic.py`: deepghs anime_aesthetic: an optional seven-grade anime aesthetic score (ONNX). (tests: `test_anime_aesthetic.py`, `test_anime_aesthetic_filter.py`, `test_anime_aesthetic_scoring.py`)
- `anime_censor_models.py`: The anime censor models: the pair that finds the parts, and the face guard's; files, health and setup. (tests: `test_anime_censor_models.py`)
- `anime_pair.py`: The anime pair: one model draws the parts, the other boxes the whole area around them. (tests: `test_anime_pair.py`)
- `app_diagnostics.py`: Support diagnostics and log-file opening helpers.
- `app_info.py`: Application metadata shared by runtime services and release tooling.
- `app_lifecycle.py`: Stopping and restarting the running server.
- `app_security.py`: Security and request middleware wiring for the FastAPI app.
- `app_static.py`: Frontend serving: the UI at / and /static. The retired second interfaces' addresses lead to /.
- `artist_identifier.py`: Kaloscope 2.0 artist/style classifier for SD Image Sorter. (tests: `test_artist_identifier_pins.py`, `test_artist_identifier_runtime.py`, `test_artist_identifier_style_vector.py`)
- `birefnet_matting.py`: BiRefNet: cuts the subject out of a picture (ONNX), for "Remove background" and training masks. (tests: `test_birefnet_matting.py`)
- `caption_format.py`: One place that answers "is this caption text tags, prose, or both?". (tests: `test_caption_format_detection.py`, `test_caption_format_detector_boundaries.py`)
- `ccip.py`: CCIP anime-character embedding + comparator (deepghs/ccip_onnx).
- `censor.py`: SD Image Sorter - Censor Module (tests: `test_routers/test_censor_media.py`, `test_censor_auto_block_size.py`, `test_censor_detect_upright.py` and 11 more)
- `censor_scale.py`: One confidence slider for every detector: its middle is each detector's own best limit. (tests: `test_censor_scale.py`)
- `censor_transforms.py`: SD Image Sorter - Censor Transforms
- `checked_session.py`: Never trust one answer of the graphics card where a wrong one leaves a picture uncovered. (tests: `test_checked_session.py`)
- `civitai_extractor.py`: Civitai Resources Extractor (tests: `test_civitai_extractor.py`)
- `cl_tagger_v2.py`: Optional CL Tagger v2 ONNX Runtime backend. (tests: `test_cl_tagger_v2.py`)
- `clip_multilingual.py`: Text queries in languages other than English for the similarity search. (tests: `test_clip_multilingual.py`)
- `color_analyzer.py`: Color analysis utilities for images.
- `config.py`: Configuration management for SD Image Sorter. (tests: `test_config_env.py`, `test_config_pins.py`)
- `config_settings.py`: Settings-file IO for SD Image Sorter (split from config.py, 2026-07).
- `constants.py`: Shared constants for SD Image Sorter backend.
- `csd_encoder.py`: CSD style encoder: the open_clip ViT-L/14 visual tower plus the style head. (tests: `test_csd_encoder.py`)
- `csd_weights.py`: CSD (Contrastive Style Descriptors) weights: the pinned file and its loader. (tests: `test_csd_weights.py`)
- `danbooru_catalog.py`: Bundled StoryAura-derived Danbooru character metadata (MIT). (tests: `test_danbooru_catalog.py`)
- `database.py`: SQLite database for storing image metadata and tags. (tests: `test_database.py`, `test_database_errors.py`)
- `db_annotation_batch.py`: Many training-caption revisions for one Dataset Project in one transaction.
- `db_annotation_revisions.py`: Immutable Dataset Project annotation revision persistence.
- `db_batch_datasets.py`: Transactional writes that link V4 dataset batches to Dataset Maker projects.
- `db_batches.py`: Transactional persistence for V4 batches (migration 060).
- `db_collected_sources.py`: Where a collected picture came from (migration 064, table ``collected_sources``).
- `db_collection_trash.py`: A deleted collection can be brought back: its name, place and pictures wait in a small file.
- `db_collection_tree.py`: Collections inside collections: where each one sits and the rules for moving.
- `db_collections.py`: Collection and favorites read/snapshot operations.
- `db_core.py`: Foundation layer for the SQLite database modules.
- `db_dataset_projects.py`: Transactional persistence for named Dataset Maker projects.
- `db_facets.py`: Library facet, checkpoint, and health-report read operations.
- `db_favorite_paths.py`: The anchors of kept pictures (Favorites): the file path a heart hangs on, and taking it along when that...
- `db_gallery_session.py`: Short-lived Gallery membership stored separately from the permanent library.
- `db_generation_search.py`: Search by sampler, steps and CFG: terms carried inside the search text.
- `db_helpers.py`: Pure helper functions for the database layer.
- `db_ids_first_page.py`: A page of a shuffled gallery, without reading every picture's whole row.
- `db_images_lookup.py`: Light image lookups (split from db_images_read.py).
- `db_images_paginate.py`: Cursor pagination for the image gallery (split from db_images_read.py).
- `db_images_query.py`: Image listing / filtered count / filtered IDs (split from db_images_read.py).
- `db_images_read.py`: Image read/query facade. Split (2026-07) into three sibling modules: (tests: `test_db_images_read_pins.py`)
- `db_images_write.py`: Write-side database operations for images: the derived-state writer core. (tests: `test_db_images_write_pins.py`)
- `db_images_write_attributes.py`: User/AI attribute writers for images (split from db_images_write.py).
- `db_images_write_lifecycle.py`: Lifecycle write entry points for images (split from db_images_write.py).
- `db_images_write_upsert.py`: Scan-ingest write entry points for images (split from db_images_write.py).
- `db_libraries.py`: CRUD for long-lived libraries (workspaces).
- `db_library_roots.py`: Library-root persistence (v3.3.2 Library Navigation — multi-root foundation).
- `db_pinned_sets.py`: Pinned picture sets: a hidden collection that stands for "these pictures".
- `db_prompt_words.py`: The words of all prompts of the open library, each with how many pictures have it.
- `db_query.py`: Query and filter builder facade. Split (2026-07) into five sibling modules: (tests: `test_db_query_pins.py`)
- `db_query_base.py`: Base-query / GROUP BY / ORDER BY / cursor-support resolvers (split from db_query.py).
- `db_query_columns.py`: Column-list / order-SQL constants for image queries (split from db_query.py).
- `db_query_filters.py`: Include-side ``_apply_*`` filter builders for image queries (split from db_query.py).
- `db_query_filters_exclude.py`: The seven ``_apply_exclude_*`` filter builders (split from db_query.py).
- `db_query_post.py`: Post-filter scanners and exact prompt/LoRA matchers (split from db_query.py).
- `db_reconnect_reviews.py`: Missing-file repair review persistence (Roadmap-C).
- `db_schema.py`: Schema versioning and database initialization.
- `db_search_index.py`: Query-side helpers for the trigram search index (migration 067).
- `db_sorted_marks.py`: Which library pictures a sort already put somewhere (migration 051).
- `db_style_vectors.py`: SQLite access for ``image_style_vectors`` (migration 050).
- `db_tag_scores.py`: tag_scores persistence — every tagger score >= floor, per (image, model, tag).
- `db_tags.py`: Tag write/read and indexed-facet query operations. (tests: `test_db_tags.py`)
- `db_videos.py`: Video columns of the images table (migration 065).
- `db_warmup.py`: Reads the database file through once at the start, so the first pages do not wait for the disk.
- `desktop_lifeline.py`: Stop the server when the desktop shell that started it goes away.
- `disguise_apng.py`: Chat-disguise APNG: one PNG file that shows a cover as a still picture and (tests: `test_disguise_apng.py`)
- `disguise_registry.py`: Where disguise files live, and which disguises this program made.
- `exceptions.py`: Custom exception classes for SD Image Sorter.
- `face_guard.py`: Face guard: drop censor detections that are really a face. (tests: `test_face_guard.py`)
- `florence2_captioner.py`: Pinned native Florence-2 Base natural-language captioner. (tests: `test_florence2_captioner.py`)
- `folder_access.py`: Can this program write to a folder? Asked before creating temporary files in it. (tests: `test_folder_access.py`)
- `gpu_duty_cycle.py`: GPU duty cycle for tagger inference (decision D46, after the 2026-09-26 crash).
- `gpu_headroom.py`: Check free video memory before a model goes on the GPU.
- `hardware_monitor.py`: Hardware detection and memory monitoring for adaptive AI model inference. (tests: `test_hardware_monitor.py`, `test_hardware_monitor_cache.py`)
- `hsv_palette.py`: The program's one way to find a picture's main colours, in HSV. (tests: `test_hsv_palette.py`)
- `image_fingerprint.py`: Utilities for generating metadata-independent image content fingerprints.
- `image_manager.py`: Image manager for file operations (scanning, moving, copying). (tests: `test_image_manager.py`, `test_image_manager_pins.py`)
- `image_manager_executor.py`: Metadata-executor lifecycle helpers for image_manager scans.
- `image_manager_gates.py`: Pure metadata/fingerprint gate helpers for image_manager.
- `image_manager_records.py`: DB record builders for image_manager scans.
- `install_progress.py`: What a feature install is doing right now, for the progress bars.
- `launcher_folder_check.py`: Before anything installs: can the program write to its own folder? (tests: `test_launcher_folder_check.py`)
- `launcher_log.py`: Record why a launcher decided to (re)install dependencies.
- `launcher_pip.py`: Run pip from launchers while keeping console output beginner-friendly. (tests: `test_launcher_pip.py`)
- `launcher_port.py`: Launcher-side localhost port selection for SD Image Sorter. (tests: `test_launcher_port.py`)
- `library_context.py`: Request-scoped current library (long-lived workspace) id.
- `llama_cpp_wheel.py`: Install llama-cpp-python from the official prebuilt CPU extra-index. (tests: `test_llama_cpp_wheel.py`)
- `log_privacy.py`: What never belongs in the log file: keys, passwords, and the text a request carries in its address. (tests: `test_log_privacy.py`)
- `lucida_matting.py`: Lazy Lucida subject matting for persistent training-mask previews. (tests: `test_lucida_matting.py`)
- `main.py`: FastAPI backend for SD Image Sorter. (tests: `test_main_logging.py`)
- `mcp_server.py`: MCP server: lets AI assistants (Claude Desktop/Code, etc.) drive this app. (tests: `test_mcp_server.py`)
- `metadata_storage.py`: Compact persisted metadata helpers.
- `mirror_probe_stdlib.py`: Stdlib-only PyPI mirror probe runnable before pip install. (tests: `test_mirror_probe_stdlib.py`)
- `mirror_selector.py`: Auto-select the fastest reachable PyPI / PyTorch CUDA mirror. (tests: `test_mirror_selector.py`)
- `model_console_logging.py`: Readable launcher-console formatting for model preparation events. (tests: `test_model_console_logging.py`)
- `model_download_sources.py`: Shared model download-source selection.
- `model_external.py`: Trusted external model files, as the loaders and the Model Center see them (MS1b). (tests: `test_model_external.py`, `test_model_external_errors_js.py`, `test_model_external_service.py` and 1 more)
- `model_health.py`: Unified model discovery and readiness helpers for SD Image Sorter. (tests: `test_model_health.py`, `test_model_health_pins.py`)
- `model_health_paths.py`: Model-path / YOLO / Kaloscope resolution (split from model_health.py, 2026-07).
- `model_health_probes.py`: Torch/runtime probing helpers (split from model_health.py, 2026-07).
- `model_matchers.py`: Which files in a source root are the exact models this program pins (MS1a). (tests: `test_model_matchers.py`)
- `model_matchers_hf.py`: Hugging Face cache snapshots as model sources (MS1a, split from model_matchers).
- `model_matchers_tagger.py`: WD14-family taggers and Kaloscope as external models (MS1a, split from model_matchers).
- `model_residency.py`: Release AI models nobody has used for a while. (tests: `test_model_residency.py`)
- `model_residency_slots.py`: Where each AI model lives in this process, for ``model_residency``.
- `model_roots.py`: Where model weights may be loaded from (SEC1b / SEC1c). (tests: `test_model_roots.py`, `test_model_roots_followups.py`)
- `model_source_paths.py`: Is this path on the network, and may the request thread read it? (MS1a)
- `model_sources.py`: Where else a model this program needs may already live (MS1a, 2026-10). (tests: `test_model_sources.py`, `test_model_sources_links.py`, `test_model_sources_trust.py`)
- `model_sources_store.py`: The model-sources index file and the background scan generations (MS1a).
- `network_proxy.py`: One proxy setting for everything that goes online. (tests: `test_network_proxy.py`)
- `nudenet_detector.py`: NudeNet v3 detector for the SD Image Sorter censor pipeline. (tests: `test_nudenet_detector.py`)
- `obfuscation.py`: Reference-compatible image obfuscation helpers. (tests: `test_routers/test_obfuscation.py`, `test_obfuscation_client_engine_parity.py`, `test_obfuscation_metadata_roundtrip.py` and 1 more)
- `onnx_card.py`: Whether an ONNX session really runs on the graphics card.
- `onnx_notes.py`: The notes an ONNX file carries (its ``metadata_props``), read without loading the model. (tests: `test_onnx_notes.py`)
- `onnx_opset.py`: Let the GPU run ONNX models saved in opset 22. (tests: `test_onnx_opset.py`)
- `oppai_oracle_inference.py`: Inference mixin for OppaiOracleTagger (split from oppai_oracle_tagger.py, 2026-07).
- `oppai_oracle_loader.py`: Loader / file-resolution mixin for OppaiOracleTagger (split 2026-07).
- `oppai_oracle_tagger.py`: OppaiOracle V1.1 ONNX tagger backend. (tests: `test_oppai_oracle_tagger.py`)
- `optional_dependencies.py`: Optional dependency installation helpers. (tests: `test_optional_dependencies.py`, `test_optional_dependencies_dll_failure.py`)
- `pinned_download.py`: Download a model file pinned to a Hugging Face commit and verified by SHA-256.
- `pip_runner.py`: Run pip so the program can show what it is doing and say why it failed. (tests: `test_pip_runner.py`)
- `process_priority.py`: Run background work below normal priority.
- `prompt_generator.py`: Intelligent prompt/tag generator for SD Image Sorter. (tests: `test_prompt_generator_character_counts.py`)
- `prompt_text_scorer.py`: Generic prompt-likeness scoring for metadata extraction (v3.5.0 L2). (tests: `test_prompt_text_scorer.py`)
- `prompt_words.py`: The words of a prompt, however they are written there. (tests: `test_prompt_words.py`)
- `random_order.py`: The gallery's random order, with a seed the user can re-roll.
- `rembg_model.py`: rembg (U2Net) subject-mask engine: model location, health and setup.
- `repair_onnxruntime.py`: Repair ONNX Runtime GPU packaging for WD14 tagging (Windows + Linux). (tests: `test_repair_onnxruntime.py`)
- `repair_torch_runtime.py`: Repair Windows PyTorch runtime selection for portable installs. (tests: `test_repair_torch_runtime.py`)
- `run_keys.py`: Which pictures came from one generation run. (tests: `test_run_keys.py`)
- `runtime_dependency_check.py`: Strict installed dependency validation with ONNX Runtime provider support. (tests: `test_runtime_dependency_check.py`)
- `runtime_env.py`: Runtime environment preparation shared by the API process and spawned workers.
- `sam3_refiner.py`: SAM3 mask refinement using HuggingFace transformers' Sam3Model. (tests: `test_sam3_refiner.py`)
- `scan_state.py`: Process-wide scan-activity signal.
- `set_order.py`: Show a set of pictures in the order the set was made. (tests: `test_set_order.py`)
- `sidecar_fingerprint.py`: Fingerprint the caption sidecars sitting next to an image. (tests: `test_sidecar_fingerprint.py`)
- `siglip2.py`: SigLIP 2 (base, 224): pictures and words in one space, so words can be compared with pictures. (tests: `test_siglip2.py`)
- `similarity.py`: Image similarity search using FastEmbed CLIP embeddings. (tests: `test_routers/test_similarity_compare_near.py`, `test_routers/test_similarity_embed_body.py`, `test_similarity_ann.py` and 3 more)
- `similarity_ann.py`: Optional hnswlib ANN index for fast approximate top-k similarity. (tests: `test_similarity_ann.py`)
- `similarity_errors.py`: Exception hierarchy for the similarity workflow (split from similarity.py, 2026-07).
- `similarity_index_core.py`: Search/ranking method family of ``SimilarityIndex`` (split from similarity.py, 2026-07).
- `similarity_math.py`: Pure embedding byte/cosine helpers (split from similarity.py, 2026-07).
- `similarity_topk.py`: ANN top-k bypass family of ``SimilarityIndex`` (split from similarity.py, 2026-07).
- `similarity_vector_cache.py`: Vector-cache persistence family of ``SimilarityIndex`` (split from similarity.py, 2026-07). (tests: `test_similarity_vector_cache.py`)
- `tag_rules.py`: Tag categorization rules and built-in mappings for SD Image Sorter. (tests: `test_tag_rules_metatags.py`, `test_tag_rules_pins.py`)
- `tag_writer_provenance.py`: Strict provenance contract for one tag-writer family. (tests: `test_tag_writer_provenance.py`)
- `tagger.py`: WD14 Tagger using ONNX Runtime for image tagging. (tests: `test_tagger.py`, `test_tagger_download_sizes.py`, `test_tagger_model_revision_pins.py` and 1 more)
- `tagger_download.py`: HuggingFace download mixin for WD14Tagger (split from tagger.py, 2026-07). (tests: `test_tagger_download_sizes.py`)
- `tagger_inference.py`: Inference-flow mixin for WD14Tagger (split from tagger.py, 2026-07).
- `tagger_models.py`: WD14/ONNX tagger-model catalog (split from config.py, 2026-07).
- `tagger_preprocess.py`: Preprocess + session-metadata mixin for WD14Tagger (split 2026-07).
- `tagger_scoring.py`: Scoring / rating mixin for WD14Tagger (split from tagger.py, 2026-07).
- `tagger_tagtable.py`: Model/tag-table path-resolution mixin for WD14Tagger (split 2026-07).
- `text_counts.py`: English counts in backend messages: "1 image", "3 images". (tests: `test_text_counts.py`)
- `thumbnail_cache.py`: Persistent thumbnail cache for SD Image Sorter. (tests: `test_thumbnail_cache.py`)
- `toriigate_caption_parsing.py`: Caption-to-tag parsing + sanitize mixin for ToriiGateTagger (split 2026-07).
- `toriigate_tagger.py`: ToriiGate 0.5 image tagger backend. (tests: `test_toriigate_tagger.py`)
- `update_cli.py`: Command-line updater for when the web UI cannot be opened. (tests: `test_update_cli.py`)
- `update_worker.py`: Detached worker that applies a downloaded update archive after the main app exits. (tests: `test_update_worker.py`)
- `upload_limit.py`: Refuse oversized uploads before the multipart body is parsed. (tests: `test_upload_limit.py`)

Packages:

- `artist/`: 5 modules; artist — decomposition package behind the artist_identifier FILE facade. (tests: `test_artist_confidence_honesty.py`, `test_artist_diagnostics_legacy_path.py`, `test_artist_feature_is_real.py` and 11 more)
- `assistant/`: 4 modules; The built-in assistant: a chat panel that works the program for the user. (tests: `test_assistant_own_page.py`, `test_assistant_runs.py`)
- `metadata_parser/`: 10 modules; Metadata parser for Stable Diffusion generated images. (tests: `test_metadata_parser.py`, `test_metadata_parser_comfyui_enhanced.py`, `test_metadata_parser_comparison_ladder.py` and 7 more)
- `migrations/`: 63 modules; SQLite migration loader for numbered migration files.
- `tag_vocab/`: 8 modules; tag_vocab: verbatim data tables extracted from backend/tag_rules.py (2026-07 split).
- `utils/`: 11 modules
- `vlm_providers/`: 10 modules; VLM (Vision Language Model) provider system for natural language image captioning.

## Routers (`backend/routers/`)

Format: module, URL prefix, number of route handlers. A module with no prefix of its own is a helper (request models, shared code) or adds routes to another module's router. Mounting order is in `backend/main.py`.

- `aesthetic.py`: `/api`, 5 routes; Aesthetic scoring endpoints. (tests: `test_aesthetic_availability_cache.py`, `test_aesthetic_missing_torch.py`, `test_aesthetic_service.py` and 2 more)
- `annotations.py`: `/api/annotations`, 6 routes; REST API for immutable annotation revisions.
- `artists.py`: `/api/artists`, 11 routes; Artist Identification API Router for SD Image Sorter.
- `assistant.py`: `/api/assistant`, 9 routes; The built-in assistant's endpoints: settings, a run, its events, confirm, stop. (tests: `test_assistant_own_page.py`, `test_assistant_runs.py`)
- `background_models.py`: `/api/background-models`, 3 routes; What AI models are loaded right now, when idle ones are released, and "Unload now".
- `batch_uploads.py`: `/api/batches`, 1 route; Binary uploads into a batch: the censored copy as a file (multipart).
- `batches.py`: `/api/batches`, 19 routes; V4 batches: saved, ordered, per-library groups of images with steps. (tests: `test_batches_censored_atomic.py`, `test_batches_censored_upload.py`, `test_batches_crud.py` and 8 more)
- `browser_extension.py`: `/api/browser-extension`, `/api/ext`, 11 routes; Browser extension endpoints. (tests: `test_browser_extension.py`)
- `caption_tokens.py`: `/api`, 3 routes; Exact caption token counts for the dataset Check step, per base model.
- `censor.py`: `/api/censor`, 12 routes; Censor endpoints for SD Image Sorter. (tests: `test_routers/test_censor_media.py`, `test_censor_auto_block_size.py`, `test_censor_detect_upright.py` and 11 more)
- `censor_media.py`: `/api/censor/media`, 6 routes; Auto-censor for moving pictures: list a folder's GIFs / videos, run a job, follow it. (tests: `test_routers/test_censor_media.py`)
- `collect.py`: `/api/collect`, 3 routes; Collect pictures from inside the program: paste a picture, paste a picture (tests: `test_collect_download_errors.py`)
- `collections.py`: `/api/collections`, 15 routes; Collections & Favorites API router (v3.3.0 FEAT-COLLECTIONS). (tests: `test_routers/test_collections.py`, `test_collections_bulk.py`)
- `colors.py`: `/api/colors`, 7 routes; Color analysis API router (v3.2.1). (tests: `test_routers/test_colors.py`, `test_routers/test_colors_pause.py`)
- `dataset.py`: `/api`, 20 routes; ``/api/dataset/*`` routes. (tests: `test_dataset_anime_defaults.py`, `test_dataset_audit_near_duplicates_fast.py`, `test_dataset_audit_service.py` and 35 more)
- `dataset_projects.py`: `/api/dataset/projects`, 8 routes; REST API for persistent named Dataset Maker projects. (tests: `test_dataset_projects.py`)
- `dataset_quality.py`: `/api`, 1 route; Picture quality hints for the dataset Check step (blur and flat colour). (tests: `test_dataset_quality.py`)
- `disguise.py`: `/api/disguise`, 9 routes; Chat-disguise endpoints: make, preview, copy as a file, restore, default cover. (tests: `test_routers/test_disguise.py`, `test_disguise_apng.py`, `test_disguise_service.py`)
- `disk.py`: `/api/disk`, 4 routes; Disk usage endpoints. (tests: `test_disk_service.py`)
- `duplicates.py`: `/api`, 3 routes; Duplicate-cleanup workflow endpoints (v3.5.0 Tier 1).
- `eagle.py`: `/api/eagle`, 3 routes; Bring an Eagle library in: look first, then import in the background. (tests: `test_eagle_import.py`, `test_eagle_library.py`, `test_eagle_router.py`)
- `entry.py`: `/api/entry`, 2 routes; Entry page API router (v4.0 Aurora shell — Phase 2). (tests: `test_entry_catalog_rows.py`, `test_entry_hero_line_layout.py`, `test_entry_stats.py`)
- `file_manager.py`: `/api`, 1 route; POST /api/open-path: show an existing folder in the OS file manager.
- `folder_watch.py`: `/api`, 3 routes; Folder watching endpoints: turn watching on per library root, read its status. (tests: `test_folder_watch.py`, `test_folder_watch_frontend.py`)
- `folders.py`: `/api/folders`, 1 route; Folders of the library: ``POST /api/folders/rename``.
- `generator_recipe.py`: `/api`, 5 routes; Send to generator: a picture's recipe for WebUI, NovelAI and ComfyUI. (tests: `test_generator_recipe.py`)
- `image_lookup.py`: `/api/images`, 1 route; POST /api/images/by-ids: gallery rows for a list of image ids, in that order.
- `images.py`: `/api`; Image endpoints for SD Image Sorter. (tests: `test_routers/test_images.py`, `test_routers/test_images_count.py`, `test_images_by_ids.py` and 1 more)
- `libraries.py`: `/api/libraries`, 8 routes; Long-lived multi-library (workspace) API. (tests: `test_libraries_isolation.py`)
- `local_picture.py`: `/api`, 1 route; Read a picture on this computer by its location. (tests: `test_local_picture.py`)
- `make_set.py`: `/api/make-set`, 4 routes; Make a set: the page's saved progress and its export (services/make_set_service.py). (tests: `test_make_set.py`)
- `masks.py`: `/api`, 6 routes; Masked-training mask endpoints (Phase 4 mask editor).
- `metadata_repair.py`: `/api`, 3 routes; Metadata L3 repair endpoints: parse-health counts + bulk recovery job. (tests: `test_metadata_repair.py`, `test_metadata_repair_readable_guard.py`)
- `models.py`: `/api/models`, 11 routes; Unified model inventory + preparation endpoints. (tests: `test_routers/test_models_sources.py`, `test_models_status_off_event_loop.py`, `test_models_without_a_card.py`)
- `network.py`: `/api/network`, 3 routes; The network proxy setting (see network_proxy.py). (tests: `test_network_proxy.py`)
- `obfuscation.py`: `/api/obfuscate`, 4 routes; Image obfuscation endpoints for SD Image Sorter. (tests: `test_routers/test_obfuscation.py`, `test_obfuscation_client_engine_parity.py`, `test_obfuscation_metadata_roundtrip.py` and 1 more)
- `output_folders.py`: `/api/output-folders`, 3 routes; Where save flows write when their folder field is left blank, and "Open folder". (tests: `test_output_folders.py`)
- `prompts.py`: `/api/prompts`, 17 routes; Prompt generation and tag management router. (tests: `test_routers/test_prompts_censor_similarity_artists.py`)
- `publish.py`: `/api`, 4 routes; Publish-set workbench endpoints (v3.5.0 Tier 1 — Pixiv set publishing). (tests: `test_publish_export_honest.py`, `test_publish_metadata.py`, `test_publish_replace.py` and 2 more)
- `similarity.py`: `/api/similarity`, 13 routes; Similarity search router. (tests: `test_routers/test_similarity_compare_near.py`, `test_routers/test_similarity_embed_body.py`, `test_similarity_ann.py` and 3 more)
- `smart_tag.py`: `/api/smart-tag`, 5 routes; FastAPI router for the Smart Tag wizard. (tests: `test_routers/test_smart_tag.py`, `test_smart_tag_cancel_scope.py`, `test_smart_tag_captioner_status.py` and 9 more)
- `sorting.py`: `/api`, 37 routes; Sorting endpoints for SD Image Sorter. (tests: `test_routers/test_sorting.py`, `test_sorting_service_pins.py`)
- `style_map.py`: `/api/style-map`, 16 routes; Style map API: style-vector extraction jobs (slice S1). (tests: `test_style_map_axes.py`, `test_style_map_clip_real_mtimes.py`, `test_style_map_colors.py` and 10 more)
- `tags.py`: `/api`, 39 routes; Tag endpoints for SD Image Sorter. (tests: `test_routers/test_tags.py`, `test_routers/test_tags_bulk.py`, `test_tags_bulk_pins.py`)
- `tags_bulk.py`: `/api/tags/bulk`, 7 routes; Mass tag editor router (v3.2.1). (tests: `test_routers/test_tags_bulk.py`, `test_tags_bulk_pins.py`)
- `tags_bulk_journal_ops.py`: no prefix of its own; Op-state singletons + journal/transaction helpers for the bulk tag router.
- `tags_bulk_models.py`: no prefix of its own; Request models + warning types for the bulk tag router.
- `updates.py`: `/api/updates`, 9 routes; Self-update endpoints for package-local releases. (tests: `test_routers/test_updates.py`)
- `videos.py`: `/api`, 6 routes; Video support endpoints: ffmpeg status and install, playback info, converted previews.
- `vlm.py`: `/api/vlm`, 13 routes; VLM captioning API router. (tests: `test_routers/test_vlm.py`, `test_vlm_cut_off_answers.py`, `test_vlm_hybrid_parse.py` and 12 more)
- `vlm_batch_source.py`: no prefix of its own; Batch image-source builders for the VLM captioning router.
- `vlm_debug.py`: no prefix of its own; Pure debug/redaction/coercion helpers for the VLM captioning router.
- `vlm_models.py`: no prefix of its own; Request models + persistence-store types for the VLM captioning router.
- `vlm_ollama.py`: no prefix of its own, 5 routes; Ollama local-model management endpoints for the VLM captioning router.
- `vlm_persistence.py`: no prefix of its own; VLM result persistence -- the vocab-gated caption/tag store writers.
- `vlm_presets.py`: no prefix of its own, 3 routes; Saved VLM prompt presets: create, update, delete (GitHub issue #21).

`backend/routers/images_parts/`: Decomposed images-router endpoint groups (split from routers/images.py).

- `changes.py`: no prefix of its own, 1 route; GET /images/{image_id}/changes: what changed from another picture.
- `closest.py`: no prefix of its own, 4 routes; POST /images/closest: the pictures closest to a few typed words, best first.
- `counting.py`: no prefix of its own, 1 route; Query-param count endpoint: GET /images/count (decomposed from routers/images.py).
- `detail.py`: no prefix of its own, 2 routes; Single-image endpoints: GET /images/{image_id} · PATCH caption (decomposed from routers/images.py).
- `export.py`: no prefix of its own, 5 routes; Selection payload endpoints: export-data · selection-ids · POST count (decomposed from routers/images.py).
- `item_ops.py`: no prefix of its own, 2 routes; Per-image operation endpoints: reparse · rating (decomposed from routers/images.py).
- `jobs.py`: no prefix of its own, 13 routes; Bulk job endpoints: delete-selected/* · remove-selected/* · bulk-jobs/* (decomposed from routers/images.py).
- `listing.py`: no prefix of its own, 3 routes; Gallery listing endpoints: GET /images · /folders · /library-roots (decomposed from routers/images.py).
- `models.py`: no prefix of its own; Request/response models for the images router (decomposed from routers/images.py).
- `new_pictures.py`: no prefix of its own, 2 routes; GET /new-pictures: the pictures made after a moment the caller remembers.
- `note.py`: no prefix of its own, 1 route; PATCH /images/{image_id}/note: the user's own note on a picture.
- `repair.py`: no prefix of its own, 7 routes; Reconnect/repair endpoints: reconnect-missing/* · repair-candidates · repair-confirm (decomposed from...
- `selection.py`: no prefix of its own, 2 routes; Selection-token endpoints: selection-token · selection-chunk (decomposed from routers/images.py).
- `serving.py`: no prefix of its own, 10 routes; File-serving + misc endpoints: save-edited · image-file · image-thumbnail · image-preview-by-path ·...

## Services (`backend/services/`)

Business logic between the routers and the database. Several top-level modules are facades over the package of the same name (`image_service.py` over `image/`, `sorting_service.py` over `sorting/`).

### `backend/services/`

- `_tagging_pipeline_persistence.py`: Write-through persistence + restore surface of the tagging pipeline.
- `aesthetic_service.py`: Aesthetic scoring service for DB-backed aesthetic routes. (tests: `test_aesthetic_service.py`)
- `ai_job_queue_store.py`: File persistence for the unified AI-job FIFO queue.
- `annotation_batch_service.py`: Bulk training-caption writes for one Dataset Project (V4 bulk edits and their undo).
- `annotation_models.py`: Strict API models for immutable annotation revisions.
- `annotation_revision_service.py`: Business operations for immutable Dataset Project annotations.
- `artist_service.py`: Artist identification service for DB-backed artist routes.
- `batch_censored_upload.py`: A batch item's censored copy as a binary upload, for pictures of any size.
- `batch_dataset_copy.py`: Copy a dataset batch ("Save as…", V4 slice 6n5, D55).
- `batch_dataset_service.py`: Dataset batches: a V4 batch that is a view of a Dataset Maker project (D26).
- `batch_export_service.py`: Pixiv export of a batch (D18).
- `batch_models.py`: Request models for the V4 batch API (``/api/batches``).
- `batch_naming.py`: Output names for a batch export: ``{batch}_{n:02}`` style templates.
- `batch_service.py`: Business operations for V4 batches: CRUD, items, templates, censored copies.
- `batch_workdir.py`: Per-batch working folders under ``<data dir>/batches/<batch_id>/``.
- `browser_extension_package.py`: Build the browser extension folders users load into Chrome/Edge and Firefox.
- `bulk_job_service.py`: Durable, job-ID-keyed registry for long-running bulk operations. (tests: `test_bulk_job_service.py`)
- `busy_jobs.py`: What is running right now, so a restart can ask before stopping it.
- `caption_dialect.py`: Does a caption's FORMAT match what the consumer about to use it needs? (tests: `test_caption_dialect_consumers.py`)
- `caption_tokenizer_service.py`: Exact caption token counts with the tokenizers each base model reads captions with.
- `censor_service.py`: Censor service for SD Image Sorter. (tests: `test_censor_service_pins.py`)
- `character_purity_service.py`: Character-purity (CCIP) analysis service.
- `closest_search.py`: The pictures closest to a few typed words, best first. (tests: `test_closest_search.py`)
- `collect_download.py`: Download one picture from the web for "collect by URL". (tests: `test_collect_download_errors.py`)
- `collect_importer.py`: Index collected pictures in the background and keep where they came from.
- `collect_service.py`: Collect pictures into the program: from the browser extension, a paste, a URL.
- `comfyui_client.py`: Queue a prompt on the user's ComfyUI (``POST {address}/prompt``).
- `dataset_audit_service.py`: Dataset Audit service — surfaces existing aesthetic / similarity / (tests: `test_dataset_audit_service.py`)
- `dataset_bucket_service.py`: Pure aspect-ratio bucket geometry and rendering for Dataset exports.
- `dataset_consistency_service.py`: Pre-training dataset health check (BE-5', needs-model N4/N5/N6). (tests: `test_dataset_consistency_service.py`)
- `dataset_crop_service.py`: Pure subject-aware crop geometry and rendering for Dataset exports.
- `dataset_export_service.py`: Dataset export service.
- `dataset_image_geometry.py`: EXIF orientation normalization shared by Dataset pixel transforms.
- `dataset_naming.py`: Dataset export naming engine. (tests: `test_dataset_naming.py`)
- `dataset_project_models.py`: Strict transport models for durable Dataset Maker projects.
- `dataset_project_service.py`: Business operations for durable Dataset Maker projects.
- `dataset_review_service.py`: Typed, read-only issue aggregation for the Dataset Review Cockpit. (tests: `test_dataset_review_service.py`)
- `dataset_session_service.py`: Dataset Session service — the "small gallery" workspace. (tests: `test_dataset_session_service.py`)
- `dataset_sidecar.py`: Strict readers for Dataset Maker caption sidecars. (tests: `test_dataset_sidecar_caption_format.py`)
- `dataset_translate_cache.py`: Translation-cache family for the Dataset Maker translation service.
- `dataset_translate_models.py`: Request model + provider alias maps for the Dataset Maker translation service.
- `dataset_translate_parsing.py`: Pure parser + language/tag heuristics for the Dataset Maker translation service.
- `dataset_translate_providers.py`: No-key web provider clients for the Dataset Maker translation service.
- `dataset_translate_service.py`: Dataset Maker translation service.
- `dataset_trigger.py`: Shared Dataset Maker trigger and caption-list contracts. (tests: `test_dataset_trigger.py`)
- `dataset_vocab_service.py`: Dataset Maker tag-vocabulary aggregation service.
- `derived_state_service.py`: Shared database writers for image-derived state.
- `disguise_service.py`: Make chat-disguise images: choose a cover, prepare the pictures, write the APNG. (tests: `test_disguise_service.py`)
- `disk_service.py`: Disk service: report cache directory sizes and selectively clean safe caches. (tests: `test_disk_service.py`)
- `duplicate_group_service.py`: Near-duplicate GROUP scanning for the cleanup workflow (v3.5.0 Tier 1).
- `eagle_import.py`: Bring an Eagle library into the open library, in place. (tests: `test_eagle_import.py`)
- `eagle_library.py`: Read an Eagle library folder: what its items are and what the user gave them. (tests: `test_eagle_library.py`)
- `edited_originals.py`: A picture as it was before its info was edited in place, kept so that Undo brings back the very same file.
- `english_endings.py`: English words without their endings: "dresses" is dress, "sitting" is sit. (tests: `test_english_endings.py`)
- `entry_stats_service.py`: Entry-page stats (v4.0 Aurora — backend API delta #4).
- `everyday_names.py`: The words people say for the most used tags, in Chinese, Japanese and English. (tests: `test_everyday_names.py`)
- `export_rating_quality.py`: Per-image rating / quality resolution for the caption template engine.
- `export_tag_pipeline.py`: Tag processing pipeline: blacklist -> replace -> max N -> append.
- `export_template_engine.py`: Export template engine for LoRA training caption files. (tests: `test_export_template_engine.py`)
- `export_template_presets.py`: LoRA-caption preset registry + template-variable documentation surface.
- `export_template_render.py`: Template variable resolution + rendering for the caption template engine.
- `export_validation.py`: Trainer-consumability validation for caption sidecar exports.
- `ext_pairing.py`: Pairing of browser extensions with this program.
- `ffmpeg_install.py`: One-click "Install video support": the LGPL shared ffmpeg build. (tests: `test_ffmpeg_install_errors.py`)
- `file_manager_service.py`: Open an existing folder in the OS file manager (Explorer, Finder, xdg-open).
- `folder_rename.py`: Rename a folder of the library on disk and keep every picture in it. (tests: `test_folder_rename.py`)
- `folder_watch.py`: Folder watching: index new pictures in watched library roots within seconds. (tests: `test_folder_watch.py`, `test_folder_watch_frontend.py`)
- `gallery_job_gate.py`: Shared transition gate for Gallery-index jobs and destructive clearing.
- `generation_diff.py`: What changed between two pictures: the question asked while iterating. (tests: `test_generation_diff.py`)
- `generator_formats.py`: Text and JSON formats a generator reads back (Send to generator).
- `generator_recipe.py`: Send a picture back to its generator: read its recipe, save or queue it. (tests: `test_generator_recipe.py`)
- `hidden_prompt.py`: The copy of the prompt that NovelAI and WebUI hide in the lowest bit of the pixels.
- `image_metadata_records.py`: Reader edits written back in the image's own metadata format.
- `image_metadata_writer.py`: Helpers for saving edited Reader metadata into image files.
- `image_quality_scores.py`: CPU-only picture quality scores for the dataset Check step. (tests: `test_image_quality_scores.py`)
- `image_quality_service.py`: Picture quality hints for the Check step: scored in the background, cached.
- `image_service.py`: Image service for SD Image Sorter. (tests: `test_image_service_pins.py`)
- `indexed_file_mutation_service.py`: Shared helpers for file writes that may overwrite already-indexed library paths.
- `library_cast.py`: Who belongs together in a library: the characters of a series, the costumes of a character.
- `local_picture.py`: Find a picture on this computer from the location a drop or paste carried. (tests: `test_local_picture.py`)
- `make_set_service.py`: Make a set: pick from the new pictures, cover, order, export, in one page.
- `mask_service.py`: Masked-training mask storage + generation (Phase 4 mask editor). (tests: `test_mask_service.py`)
- `media_censor_service.py`: Auto-censor moving pictures: every frame of a GIF (and, with ffmpeg, a video). (tests: `test_media_censor_service.py`)
- `metadata_repair_service.py`: Metadata L3 repair: recover missing image text through the current parser.
- `metadata_reread_service.py`: Re-read the files of images whose generation details failed to read.
- `model_external_cards.py`: Model Center cards: where a ready model comes from, and why a trusted one is missing (MS1b).
- `model_service.py`: Service layer for model inventory and first-run model preparation. (tests: `test_model_service.py`, `test_model_service_pins.py`)
- `model_service_birefnet.py`: The Model Center card of the model that cuts subjects out of pictures.
- `model_service_clip_multilingual.py`: The Model Center card of the optional multilingual text search model.
- `model_service_csd.py`: The Model Center card of the optional CSD style model (S5).
- `model_service_helpers.py`: Pure helpers for the model service (split from services/model_service.py, 2026-07).
- `model_service_inventory.py`: Model-inventory branch table (split from services/model_service.py, 2026-07).
- `model_service_prepare.py`: prepare_model routing table (split from services/model_service.py, 2026-07).
- `model_service_siglip2.py`: The Model Center card of the optional model that looks at the pictures for a search.
- `model_sources_service.py`: Model sources: detect roots, match pinned models, persist the choice (MS1a).
- `new_pictures_marker.py`: Where "New pictures" left off, per library, kept by the program itself.
- `output_registry.py`: Files the save flows wrote while this server runs.
- `pose_view_tags.py`: The pose and camera-angle tags a library has: the list behind "find by pose or angle". (tests: `test_pose_view_tags.py`)
- `prompt_service.py`: Prompt Lab service for category/tag-set/exclusion/preset/prompt workflows.
- `publish_service.py`: Publish-set workbench backend (v3.5.0 Tier 1 — Pixiv set publishing). (tests: `test_publish_service.py`)
- `replaced_files.py`: Write over files without losing them. (tests: `test_replaced_files.py`)
- `same_picture.py`: Are two files one picture? Told from the pixels of the program's own small pictures. (tests: `test_same_picture.py`)
- `service_provider.py`: Small lazy-service holder for FastAPI router dependencies. (tests: `test_service_provider.py`)
- `shell_compat.py`: Which desktop shell versions a release works with.
- `sight.py`: How much each picture looks like a typed text, or like another picture. (tests: `test_sight_index.py`)
- `sight_index.py`: Shows every picture to SigLIP 2 once, so a search can look at them. (tests: `test_sight_index.py`)
- `similarity_service.py`: Similarity service for SD Image Sorter.
- `single_image_tag_service.py`: Synchronous WD14 tagging of ONE arbitrary file — no database row involved.
- `smart_tag_service.py`: Compatibility facade for the Smart Tag service (decomposed 2026-07). (tests: `test_smart_tag_service.py`)
- `sorting_models.py`: Request models and validation constants for sorting endpoints.
- `sorting_service.py`: Sorting service for SD Image Sorter. (tests: `test_sorting_service_pins.py`)
- `sorting_session_store.py`: File persistence helpers for manual sort sessions.
- `state_compat.py`: Compatibility helpers for legacy dict-style state access. (tests: `test_state_compat.py`)
- `style_axis_tags.py`: The tags that may name an end of a style-map axis (slice S4e).
- `style_map_axes.py`: Style map axes (slice S4e): what the two ends of each axis stand for. (tests: `test_style_map_axes.py`)
- `style_map_colors.py`: Style map point colours (slice S4a): one value per point of a cached map. (tests: `test_style_map_colors.py`)
- `style_map_custom_axes.py`: Custom axes of the style map (slice S4g): the user decides what an axis means. (tests: `test_style_map_custom_axes.py`)
- `style_map_locate.py`: Style map: find one picture on the map (slice S4f). (tests: `test_style_map_locate.py`)
- `style_map_math.py`: Pure math of the style map: unit rows, unlocatable rows, PCA components,
- `style_map_members.py`: Style map: the pictures hidden behind a merged dot (slice S4b). (tests: `test_style_map_members.py`)
- `style_map_query.py`: Style map: drop a picture, find the nearest ones (slice S4c). (tests: `test_style_map_query.py`)
- `style_map_regions.py`: Style map regions (slice S3b.1): what a corner of the map stands for. (tests: `test_style_map_regions.py`)
- `style_map_service.py`: Style map points (slice S2a): a 3-D PCA layout of the filtered library.
- `style_map_umap.py`: The optional UMAP layout of the style map: availability probe, fit (tests: `test_style_map_umap.py`, `test_style_map_umap_install.py`)
- `style_vector_prepare.py`: The CPU stage of the style index (slice S1b): one picture at a time,
- `style_vector_service.py`: Style vector extraction jobs for the style map (slice S1). (tests: `test_style_vector_service.py`)
- `subject_count_rules.py`: Subject-count conflicts in one caption: ``1girl`` beside ``2girls``, ``solo`` (tests: `test_subject_count_rules.py`)
- `tag_bulk_journal.py`: Server-side undo journal for bulk tag operations (FE-2s).
- `tag_export_service.py`: Shared export helpers for prompt/tag/caption sidecar files.
- `tag_score_service.py`: Virtual re-threshold over stored tag_scores (BE-1). (tests: `test_tag_score_service.py`)
- `tag_suggest_service.py`: Unified tag suggestion service (v3.5.0). (tests: `test_tag_suggest_service.py`)
- `tag_training_filters.py`: Training-oriented tag filters shared by the export engine and Smart Tag. (tests: `test_tag_training_filters.py`)
- `tag_word_lookup.py`: Chinese and Japanese words typed into the Gallery search, read as tags. (tests: `test_tag_word_lookup.py`)
- `tagging_pipeline_service.py`: Unified backend boundary for AI tagging entry points. (tests: `test_tagging_pipeline_service.py`)
- `tagging_service.py`: Compatibility facade for the tagging service (decomposed 2026-07). (tests: `test_tagging_service.py`)
- `text_fonts.py`: Fonts for text drawn into pictures: each character with a font of this computer that has it.
- `tipo_service.py`: TIPO tag-upsampling assist (roadmap #8, v1). (tests: `test_tipo_service.py`)
- `trait_pruning_service.py`: Character trait-pruning candidates (P1-17, owner-approved 2026-07-07).
- `typed_text.py`: A typed search made plain before its words are looked at (``typed_words``).
- `typed_word_lists.py`: The words a typed search uses to ask, to join things and to say "not".
- `typed_words.py`: A typed search taken apart into the words that say something about the picture. (tests: `test_typed_words.py`)
- `update_service.py`: Update service for package-local self-updates. (tests: `test_update_service.py`, `test_update_service_pins.py`)
- `update_service_channel.py`: Update-channel resolution + SSRF host allowlist for the update service.
- `update_service_delivery.py`: Release fetch, status, download integrity, and restart orchestration.
- `varied_pick.py`: Pick the N pictures that differ most from one another. (tests: `test_varied_pick.py`)
- `video_censor.py`: Video censoring through one ffmpeg, driven over raw-frame pipes. (tests: `test_video_censor.py`, `test_video_censor_ffmpeg_choice.py`)
- `video_index.py`: Background video indexer: probes videos the scan marked 'pending'.
- `video_preview.py`: Poster frames and browser-playable previews for videos.
- `video_probe.py`: Read a video's facts and its generation recipe.
- `video_tools.py`: Find ffmpeg / ffprobe and run them as low-priority child processes.
- `vlm_prompt_presets.py`: The user's own VLM prompt presets (GitHub issue #21). (tests: `test_vlm_prompt_presets.py`)
- `vlm_tag_gate.py`: VLM tag vocabulary gate (audit P2-8). (tests: `test_vlm_tag_gate.py`)
- `wander.py`: Wander: browse for ideas, batch by batch, drifting away from where you started. (tests: `test_wander.py`)
- `watermark_service.py`: Deterministic, opt-in watermark transforms for exported image copies. (tests: `test_watermark_service.py`)
- `whats_new.py`: What changed in the running version, for a one-time notice after an update. (tests: `test_whats_new.py`)
- `word_meanings.py`: What a typed word may mean: the tags it can stand for, and how surely. (tests: `test_word_meanings.py`)

### `backend/services/censor/`: Decomposed CensorService method mixins (split from services/censor_service.py).

- `background.py`: Background removal: the subject of a picture on nothing, on white or on black.
- `detection.py`: Detection dispatch, target-family filtering, model listing, and error mapping.
- `edit_mask_geometry.py`: Mask/geometry rendering primitives for the censor edit-operation engine.
- `edit_ops.py`: Non-destructive edit-operation appliers and save_operations.
- `mask_cache.py`: Mask cache/encode, mask-bounds coercion, and combined-mask builders.
- `output_io.py`: Output-path safety, preview/save endpoints, base64 decode, metadata copy.
- `region_shapes.py`: Shape detected regions before they are censored: ellipse, fitted outline, grown edges.
- `sam3_ops.py`: SAM3 mask refinement, text segmentation, batch refine.
- `words_for_sam3.py`: What people type for SAM 3, in the English it understands. (tests: `test_words_for_sam3.py`)

### `backend/services/dataset_export/`: Decomposed dataset-export service modules (split from services/dataset_export_service.py).

- `_constants.py`: Shared constants for the dataset export service (split 2026-07).
- `anima_contract.py`: Strict contract and TOML writer for the pinned Anima LoRA trainer.
- `annotations.py`: Resolve strict Dataset annotation selections to one atomic caption source.
- `artifacts.py`: Validation gate, kohya trainer-config writer, and export-manifest writers.
- `captions.py`: Caption assembly for the dataset export service.
- `earlier_export.py`: Put the exports that already lie in a folder into the Recycle Bin.
- `engine.py`: The two streaming engine functions: export_dataset + preview_dataset_export.
- `folder_layout.py`: Where an export's pairs land: flat, or kohya's ``<repeats>_<concept>`` folder.
- `kohya_contract.py`: Strict Kohya sd-scripts dataset contract and TOML writer.
- `models.py`: Pydantic request/response models for the dataset export service. (tests: `test_routers/test_models_sources.py`, `test_models_status_off_event_loop.py`, `test_models_without_a_card.py`)
- `originals.py`: Which files in the export folder are the user's own and no exported copy.
- `output_folder.py`: What an export folder already holds, so the confirm can say so.
- `package_integrity.py`: Streaming inventory and integrity verification for trainer export packages.
- `planning.py`: Pure planning / path-safety helpers for the dataset export service.
- `readiness.py`: Read-only exact-output readiness planning for Dataset Maker.
- `readiness_authorization.py`: Authorize Dataset Maker exports against a current Readiness proof.
- `readiness_proof_store.py`: Bounded in-memory authorization proofs for Dataset Readiness reports.
- `trainer_contracts.py`: Fixed response containing the verified Dataset Maker trainer contracts. (tests: `test_trainer_contracts.py`)
- `v4_options.py`: Two dataset export options V4 adds: the ``_nl.txt`` twin and implication dedup.

### `backend/services/dataset_session/`: Decomposed dataset-session service modules (split from services/dataset_session_service.py).

- `allowlist.py`: Session-path allowlist — the /api/dataset/local-thumbnail security gate.
- `ids_and_items.py`: Item builders + thumbnail/id helpers for the Dataset Maker session.
- `manifest_store.py`: Scan-token manifest store for the Dataset Maker session service.
- `scan.py`: Folder-scan + path-resolution entry points for the Dataset Maker session. (tests: `test_scan_error_codes.py`, `test_scan_metadata_coverage.py`, `test_scan_other_library_paths.py` and 3 more)
- `scan_sources.py`: The pictures behind a dataset's folder scans, for checks that work on paths.
- `upload.py`: Upload/extract entry points for the Dataset Maker session service. (tests: `test_upload_limit.py`)

### `backend/services/image/`: Decomposed ImageService method mixins (split from services/image_service.py).

- `_constants.py`: Module constants shared by the services/image/ mixin family.
- `_filters.py`: Selection-filter coercers and gallery filter sanitizers (pure functions).
- `gallery.py`: Gallery listing, counting, folder/root listing, and single-image lookup. (tests: `test_gallery_missing_files_batch.py`, `test_gallery_move_undo.py`, `test_gallery_page_checks.py` and 3 more)
- `jobs_delete.py`: Delete-to-trash: the v3.3.2 Phase-1 singleton background job, the
- `jobs_remove.py`: Remove-from-gallery (DB rows only, no file ops): the Phase-1 singleton
- `missing.py`: Clearing gallery records whose image files are gone. (tests: `test_missing_files_cleanup.py`, `test_missing_search_folder_suggestion.py`)
- `reconnect.py`: Missing-file reconnect: match helpers, the one-shot core matcher, and the (tests: `test_reconnect_missing_files.py`, `test_reconnect_pixel_counts.py`, `test_reconnect_pixel_verification.py` and 2 more)
- `repair.py`: Roadmap-C missing-file repair review (resolve ambiguous reconnect matches) (tests: `test_repair_candidates_nonblocking.py`, `test_repair_onnx_pins.py`, `test_repair_onnxruntime.py` and 2 more)
- `selection.py`: Filtered-selection: the canonical filter contract, the selection-token (tests: `test_selection_token_library.py`)
- `serving.py`: File/thumbnail serving, metadata re-parse and edited-metadata save,

### `backend/services/smart_tag/`: Smart-Tag orchestrator: WD14/OppaiOracle + VLM + noise-strip + trigger inject.

- `caption_phase.py`: Smart Tag natural-language caption phase (shared by all pipelines).
- `consensus.py`: Noise-tag vocabulary + multi-tagger consensus fusion for Smart Tag. (tests: `test_consensus_tags.py`)
- `jobs.py`: Smart Tag job-state record + per-job bookkeeping helpers.
- `pipeline.py`: Smart Tag job registry + pipeline orchestration (worker-thread body).
- `pipeline_stages.py`: Pure Smart Tag pipeline-stage helpers (split out of pipeline.py, 2026-07).
- `prompts.py`: VLM prompt presets + training-purpose tag filtering for Smart Tag. (tests: `test_routers/test_prompts_censor_similarity_artists.py`)
- `request.py`: Smart Tag request contract: SmartTagRequest + payload coercion/validation.
- `results.py`: Smart Tag result shaping + persistence (DB write-back, results jsonl).
- `sources.py`: Smart Tag source streaming: id/path chunking, windows, skip-existing.
- `tagging.py`: Smart Tag model runtime: tagger resolution, GPU batching, memory pressure. (tests: `test_tagging_pins.py`, `test_tagging_pins_service.py`, `test_tagging_pins_worker.py` and 4 more)

### `backend/services/sorting/`: Decomposed SortingService method mixins (split from services/sorting_service.py).

- `batch_move.py`: batch_move_images: filter-scoped background move/copy with id snapshot. (tests: `test_batch_move_groups.py`, `test_batch_move_journal_crash.py`, `test_batch_move_journal_record_fails.py` and 4 more)
- `batch_move_undo.py`: Undo a batch move/copy run from its journal (services/sorting/move_journal.py). (tests: `test_batch_move_undo.py`, `test_batch_move_undo_retry.py`)
- `library.py`: Library-level operations: roots, analytics/stats, drop resolution, (tests: `test_library_health_attention_reasons.py`, `test_library_health_cache.py`, `test_library_health_caption_only_rows.py` and 5 more)
- `move.py`: File operations, readability triage, and gallery move/copy flows. (tests: `test_move_failure_reporting.py`, `test_move_onto_stale_record.py`, `test_move_progress_keys.py` and 3 more)
- `move_journal.py`: What a batch move/copy run did, so the run can be undone later.
- `move_runs.py`: The recent move and copy runs, so one can be undone after its toast is gone. (tests: `test_move_runs.py`)
- `scan.py`: start_scan: folder-scan orchestration (worker closure, heartbeat, progress). (tests: `test_scan_error_codes.py`, `test_scan_metadata_coverage.py`, `test_scan_other_library_paths.py` and 3 more)
- `scope.py`: Which pictures a Manual Sort session queues, and which were already sorted.
- `session.py`: Manual slot-sort session: start, current image, WASD actions, folders.
- `session_run.py`: An ended manual sort becomes a run like any other, so it can be taken back later.
- `session_state.py`: Sort-session state coercion + persisted-session restore.
- `state.py`: Progress state machines: scan / batch-move / move-job + session accessors. (tests: `test_state_compat.py`)
- `workbench.py`: Workbench sort modes: A/B bracket + keep/reject cull (v3.3.2).

### `backend/services/tag_export/`: Decomposed tag-export helper modules (split from services/tag_export_service.py).

- `captions.py`: Caption/sidecar content rendering core (split from services/tag_export_service.py).
- `preview.py`: Export preview rendering (split from services/tag_export_service.py).
- `selection.py`: Selection-token decode + filtered-ID fan-out (split from services/tag_export_service.py). (tests: `test_selection_token_library.py`)
- `sidecars.py`: Sidecar allocation + batch/combined export writers (split from services/tag_export_service.py).

### `backend/services/tagging/`: AI tagging pipeline: catalog, validation, runtime plan, worker, exports.

- `catalog.py`: Tagger model catalog: custom-ONNX profile tables, model hints, catalog assembly.
- `default_model.py`: The tagger the UI preselects on this computer: Haruka-Tagger.
- `exports.py`: Tag export surface: batch/combined/preview exports and export-job progress.
- `filters.py`: Pre-write tag filtering and batch-iteration helpers for the tagging worker.
- `jobs.py`: Tagging job supervision: worker-process lifecycle and start_tagging.
- `library_io.py`: Library read surface and backup import/export for the tagging service.
- `progress.py`: Tagging progress state: canonical payload builder and service-side machinery.
- `request.py`: Request models and validation constants for the tagging service.
- `runtime_plan.py`: Runtime planning: chunk-size constants and the adaptive runtime plan.
- `service.py`: TaggingService assembly: mixin composition, shared state, tagger getter. (tests: `test_service_provider.py`)
- `validation.py`: Tag-request validation: custom-ONNX profiles, model names, hardware floors.
- `worker.py`: Tagging worker process: the multiprocessing spawn target and its helpers.

## Frontend JavaScript (`frontend/js/`)

Classic scripts loaded by `frontend/index.html`: no bundler, one shared global scope, load order is the order of the script tags. `vendor/` (third-party) and `lang/` (translation tables) are not listed. A `tests` entry means Playwright specs in `tests/e2e/specs/` whose file name starts with the folder name.

### `frontend/js/`

- `api-error-text.js`: SD Image Sorter - say an API error in the UI language.
- `app.js`: SD Image Sorter - application boot.
- `artist-ident.js`: SD Image Sorter - Artist Identification Module (decomposed shim)
- `audio.js`: SD Image Sorter - Audio Manager
- `auto-refresh.js`: SD Image Sorter - Idle library auto-refresh (v3.3.2 Library Navigation, Phase C)
- `autosep.js`: SD Image Sorter - Auto-Separate module (servable shim).
- `background-models-ui.js`: SD Image Sorter - "Background" line in Settings > General.
- `browser-extension.js`: SD Image Sorter - Browser extension, the program's side.
- `caption-autocomplete.js`: Tag autocomplete (v3.5.0 — upgraded from the v3.2.2 single-surface version).
- `clip-tools.js`: CLIP tools — two-image compare (point 6) + one-click near-duplicates (point 5).
- `collect.js`: SD Image Sorter - Collect pictures inside the program.
- `collections-tree.js`: collections-tree.js - collections inside collections in the classic sidebar.
- `collections-ui.js`: SD Image Sorter - Collections / Favorites browsing & management UI
- `color-backfill.js`: SD Image Sorter — Color backfill UX (v3.2.1+)
- `comfort-app.js`: Comfort-app (Comfort-3) — whole-app "studio room" shell.
- `dataset-confidence-pills.js`: Dataset Maker — tag confidence pills (v3.2.2 T-power-PR2 / C).
- `dataset-maker-caption-split.js`: Dataset Maker — two-box caption editor (points 2 & 3).
- `desktop-bridge.js`: SD Image Sorter - desktop shell bridge (classic interface).
- `desktop-settings.js`: Settings > Desktop (classic): only inside the desktop shell. Start at login,
- `entry-page.js`: Entry page — v4.0 Aurora shell, Phase 2 (spec: canvas #11a + #12a flow map).
- `error-fallback.js`: Whole-interface error fallback (owner baseline, docs/DESIGN.md
- `folder-browser.js`: Folder Browser Widget + System Info Display
- `folder-tree-actions.js`: What can be done to a folder of the library, from its row in the sidebar.
- `folder-tree-drop.js`: Drop pictures on a folder in the sidebar to move their files there.
- `folder-tree.js`: SD Image Sorter - Library folder-tree navigation (gallery subset filter)
- `folder-watch.js`: SD Image Sorter - Folder watching client.
- `gallery-pin.js`: Gallery pin: "show only these pictures" (a box drawn on the Style Map, what
- `gallery.js`: SD Image Sorter - Gallery Module (decomposed shim)
- `guide-translations.js`
- `guide.js`: SD Image Sorter - Contextual Guide System (servable shim).
- `i18n.js`: SD Image Sorter - Internationalization (i18n) Engine
- `image-disguise.js`: SD Image Sorter - Chat disguise mode of the Privacy Tools page.
- `image-obfuscate.js`: SD Image Sorter - Image Obfuscation Workspace
- `image-reader.js`: SD Image Sorter - Image Reader Tab (decomposed shim)
- `library-health.js`
- `library-roots-ui.js`: SD Image Sorter - Library roots management modal (v3.3.2 Library Navigation, Phase D)
- `library-workspace.js`: Long-lived multi-library workspaces (DESIGN.md §product-narrative).
- `logger.js`: SD Image Sorter - Logger Utility
- `look.js`: look.js - which look the classic interface wears, set before the page paints.
- `manual-sort.js`: SD Image Sorter - Manual Sort module (servable shim).
- `mass-tag-editor.js`: SD Image Sorter — Mass Tag Editor (v3.2.1+)
- `mass-tag-result.js`: mass-tag-result.js - what the batch tag window says about a run: how many
- `media-censor.js`: SD Image Sorter - GIF / video auto-censor dialog (Censor page).
- `nav-history.js`: Browser Back and the mouse back button go up one level, like Esc: the
- `obfuscate-engine.js`: Client-side image obfuscation engine.
- `page-files.js`: page-files.js - a file of the page that was lost on its way is fetched again, and never missing without a...
- `prompt-lab.js`: SD Image Sorter - Prompt Lab (decomposed shim)
- `queue-solitaire.js`: Queue Manager Solitaire — multi-section image sorting workspace.
- `quick-collect.js`: Quick collect: a small window that takes dropped (or pasted, or chosen)
- `send-to-generator.js`: SD Image Sorter - Send to generator.
- `settings-about.js`: Settings > About (classic): the version, Check for updates, and the two
- `sidebar-scroll-cue.js`: sidebar-scroll-cue.js - the gallery sidebar says when more is below.
- `sidebar-sections.js`: SD Image Sorter - Collapsible gallery sidebar sections
- `similar.js`: SD Image Sorter - Similar Images Module (decomposed shim)
- `smart-tag.js`: SD Image Sorter - Smart Tag module (servable shim).
- `tag-category-copy.js`: Shared tag-category copy menu.
- `tag-complete-notification.js`: Tag completion notification (v3.2.2 T-power-PR3 / G).
- `tag-power.js`: Tag Images modal: Pre-tag filter wiring (v3.2.2 T-power-PR1).
- `tag-stats-modal.js`: Tag completion stats modal (v3.2.2 T-power-PR2 / H).
- `ui-refresh.js`
- `ui-scale.js`: ui-scale.js — adaptive interface scaling for large / high-resolution desktops.
- `unreadable-banner.js`: Gallery banner for rows whose image files are not on disk.
- `v321-ui.js`: SD Image Sorter - v3.2.1 UI integration (decomposed shim)
- `video-support.js`: SD Image Sorter - video support (ffmpeg) status and one-click install.
- `view-memory.js`: Reload keeps the page the user was on. The current page (or the entry page)
- `virtual-gallery.js`: SD Image Sorter - Virtual Scrolling Gallery (legacy helper)
- `vlm-caption.js`: SD Image Sorter - VLM Captioning Module (decomposed shim)
- `whats-new.js`: After an update, say once what changed: the running version's summary from

### `frontend/js/app/` (tests: `app-core-pins.spec.ts`)

- `analytics-export.js`: app/analytics-export.js — app.js decomposition, stage 2 (leaf sections).
- `api-features.js`: app/api-features.js — app.js decomposition, stage 3 (API object, part 2).
- `api.js`: app/api.js — app.js decomposition, stage 3 (the API object, part 1 of 2).
- `boot-listeners-gallery.js`: App boot listeners, part 2 (gallery): random button, grid size,
- `boot-listeners-shell.js`: App boot listeners, part 1 (shell): nav tabs/tools, scan + reconnect
- `constants-prefs.js`: app/constants-prefs.js — app.js decomposition, stage 2 (leaf sections).
- `disk-usage.js`: app/disk-usage.js — app.js decomposition, stage 5 (feature flows).
- `dropzone-keyboard.js`: app/dropzone-keyboard.js — app.js decomposition, stage 5 (feature flows).
- `ensure-model.js`: First-use model install: the core app starts without AI weights.
- `filter-modal-data.js`: app/filter-modal-data.js — app.js decomposition, stage 5 (feature flows).
- `filter-state.js`: app/filter-state.js — app.js decomposition, stage 2 (leaf sections).
- `filter-summary.js`: app/filter-summary.js — app.js decomposition, stage 5 (feature flows).
- `filters-apply.js`: app/filters-apply.js — app.js decomposition, stage 5 (feature flows).
- `gallery-arrivals.js`: app/gallery-arrivals.js — new pictures that come into the library on their own.
- `gallery-bulk-actions.js`: app/gallery-bulk-actions.js — app.js decomposition, stage 5 (feature flows).
- `gallery-bulk-jobs.js`: app/gallery-bulk-jobs.js — app.js decomposition, stage 5 (feature flows).
- `gallery-filter-helpers.js`: app/gallery-filter-helpers.js — app.js decomposition, stage 2 (leaf sections).
- `gallery-load.js`: app/gallery-load.js — app.js decomposition, stage 5 (feature flows).
- `gallery-move-undo.js`: Undo for a move or copy started from the gallery selection.
- `handoffs.js`: app/handoffs.js — app.js decomposition, stage 2 (leaf sections).
- `library-modelselect.js`: app/library-modelselect.js — app.js decomposition, stage 5 (feature flows).
- `model-card-setup.js`: Model Center: a model set up from its card.
- `model-manager-render.js`: Model Manager status and preparation card rendering.
- `model-manager.js`: Model Manager opener and bulk download flows.
- `model-network-settings.js`: Model Center: the download source, the model-source folders and the network
- `model-restart.js`: One-click restart after a proven dependency install, plus a resume queue
- `model-setup-guide.js`: Model setup recovery guide and shared byte formatting.
- `model-sources.js`: Model Center: the folders models may be read from (a ComfyUI install, a
- `nav-mobile.js`: app/nav-mobile.js — app.js decomposition, stage 5 (feature flows).
- `nav-toolbar.js`: app/nav-toolbar.js — app.js decomposition, stage 5 (feature flows).
- `network-proxy.js`: Model Center: one proxy for model downloads, package installs and update
- `progress-trackers.js`: app/progress-trackers.js — app.js decomposition, stage 2 (leaf sections).
- `reconnect-flow.js`: app/reconnect-flow.js — app.js decomposition, stage 5 (feature flows).
- `scan-diagnostics.js`: app/scan-diagnostics.js — app.js decomposition, stage 5 (feature flows).
- `scan-flow.js`: app/scan-flow.js — app.js decomposition, stage 5 (feature flows).
- `scan-progress-lifecycle.js`: app/scan-progress-lifecycle.js — scan-diagnostics.js decomposition (2/3).
- `scan-progress-poller.js`: app/scan-progress-poller.js — scan-diagnostics.js decomposition (3/3).
- `selection-ui.js`: app/selection-ui.js — app.js decomposition, stage 5 (feature flows).
- `selection.js`: app/selection.js — app.js decomposition, stage 5 (feature flows).
- `settings.js`: app/settings.js — app.js decomposition, stage 5 (feature flows).
- `state-core.js`: app/state-core.js — app.js decomposition, stage 4 (the state core).
- `stats-aesthetic.js`: app/stats-aesthetic.js — app.js decomposition, stage 5 (feature flows).
- `stuck-job-reset.js`: app/stuck-job-reset.js — the shared recovery control for a job stranded in
- `tagger-defaults.js`: app/tagger-defaults.js — app.js decomposition, stage 5 (feature flows).
- `tagger-model-ui.js`: app/tagger-model-ui.js — app.js decomposition, stage 5 (feature flows).
- `tagging-flow.js`: app/tagging-flow.js — app.js decomposition, stage 5 (feature flows).
- `toasts-modals.js`: app/toasts-modals.js — app.js decomposition, stage 2 (leaf sections).
- `update-auto-check.js`: app/update-auto-check.js — the automatic update check of the classic interface.
- `update-popup.js`: app/update-popup.js — app.js decomposition, stage 2 (leaf sections).
- `view-switch.js`: app/view-switch.js — app.js decomposition, stage 5 (feature flows).

### `frontend/js/artist/` (tests: `artist-ident-pins.spec.ts`)

- `boot.js`: artist/boot.js — artist-ident.js decomposition (verbatim; LOADS LAST).
- `core.js`: artist/core.js — artist-ident.js decomposition (family base; MUST LOAD FIRST).
- `detail.js`: artist/detail.js — artist-ident.js decomposition (verbatim Object.assign mixin).
- `diagnostics.js`: artist/diagnostics.js — artist-ident.js decomposition (verbatim Object.assign mixin).
- `events.js`: artist/events.js — artist-ident.js decomposition (verbatim Object.assign mixin).
- `identify.js`: artist/identify.js — artist-ident.js decomposition (verbatim Object.assign mixin).
- `preferences.js`: artist/preferences.js — artist-ident.js decomposition (verbatim Object.assign mixin).
- `stats-grid.js`: artist/stats-grid.js — artist-ident.js decomposition (verbatim Object.assign mixin).
- `vocabulary.js`: artist/vocabulary.js — "is my artist supported?" lookup (GET /api/artists/vocabulary).

### `frontend/js/assistant/` (tests: `assistant-panel.spec.ts`)

- `client.js`: The assistant's connection to the program: starting a run, reading its
- `panel.js`: The assistant's panel: a chat on the right side of the window.

### `frontend/js/autosep/` (tests: `autosep-move-ends.spec.ts`, `autosep-pins.spec.ts`, `autosep-split.spec.ts`)

- `configs.js`: autosep/configs.js — autosep.js decomposition.
- `filters-scope.js`: autosep/filters-scope.js — autosep.js decomposition.
- `init.js`: autosep/init.js — autosep.js decomposition.
- `move-progress.js`: autosep/move-progress.js — autosep.js decomposition.
- `operation-mode.js`: autosep/operation-mode.js — autosep.js decomposition.
- `preview.js`: autosep/preview.js — autosep.js decomposition.
- `serialize.js`: autosep/serialize.js — autosep.js decomposition (from frontend/js/autosep.js,
- `settings.js`: autosep/settings.js — autosep.js decomposition.
- `split-preview.js`: autosep/split-preview.js - "Split into subfolders" of "By rule" says which folders come of it and how many...
- `state-constants.js`: autosep/state-constants.js — autosep.js decomposition (the base).
- `summary-chips.js`: autosep/summary-chips.js - the conditions of "By rule": what each one says, its x, and the way to change it.

### `frontend/js/censor/` (tests: `censor-anime-pair.spec.ts`, `censor-auto-block-size.spec.ts`, `censor-batch-stops.spec.ts` and 14 more)

- `anime-pair.js`: Censor Editor - the anime pair: the detector that leaves out the least, offered where a detection starts.
- `canvas-loader.js`: Censor Editor - canvas loading (split VERBATIM from censor-edit.js; god-file decomposition).
- `detect-models.js`: Censor Editor - detection model UI (split VERBATIM from censor-edit.js; god-file decomposition).
- `detect.js`: Censor Editor - detection flows (split VERBATIM from censor-edit.js; god-file decomposition).
- `events.js`: Censor Editor - init + event wiring (split VERBATIM from censor-edit.js; god-file decomposition).
- `filters.js`: Censor Editor - image filters (adjust tab) (split VERBATIM from censor-edit.js; god-file decomposition).
- `history.js`: Censor Editor - undo/redo history (split VERBATIM from censor-edit.js; god-file decomposition).
- `kept-work.js`: Censor Editor - censoring that is not saved yet outlives the window.
- `ops-engine.js`: Censor Editor - edit-operation engine (split VERBATIM from censor-edit.js; god-file decomposition).
- `queue-render.js`: Censor Editor - queue rendering (split VERBATIM from censor-edit.js; god-file decomposition).
- `queue.js`: Censor Editor - queue composition (split VERBATIM from censor-edit.js; god-file decomposition).
- `remove-bg.js`: censor/remove-bg.js - the window that cuts the background out of the open picture (tool "Remove BG", key R).
- `rename.js`: Censor Editor - batch rename (split VERBATIM from censor-edit.js; god-file decomposition).
- `review.js`: Censor Editor - review conveyor (split VERBATIM from censor-edit.js; god-file decomposition).
- `save.js`: Censor Editor - saving (split VERBATIM from censor-edit.js; god-file decomposition).
- `state.js`: Censor Editor - shared state (split VERBATIM from censor-edit.js; god-file decomposition).
- `tools.js`: Censor Editor - drawing tools (split VERBATIM from censor-edit.js; god-file decomposition).
- `zoom-pan.js`: Censor Editor - zoom + pan (split VERBATIM from censor-edit.js; god-file decomposition).

### `frontend/js/dataset/` (tests: `dataset-add-tag-field-width.spec.ts`, `dataset-add-tag-selected.spec.ts`, `dataset-audit-hints.spec.ts` and 33 more)

- `active-editor.js`: Dataset Maker — active-image editor: _setActive dispatch + gallery branch, full-res bar, remove/revert,...
- `annotation-ledger.js`: Dataset Project training-caption revisions.
- `audit-hints.js`: Dataset Maker — the two hint checks of the Quality Audit that need more than
- `audit-run.js`: Dataset Maker — audit execution: runAudit (POST /api/dataset/audit), report download, bindAudit +...
- `audit.js`: Dataset Maker — pipeline tabs + audit engine: state/badges/filters, select/remove matches, next steps,...
- `caption-fetch.js`: Dataset Maker — caption fetch/render: scope + option builders, dedupe,...
- `caption-tokens.js`: Dataset Maker — exact caption token counts for the chosen base model.
- `core.js`: Dataset Maker — core: shared state, session persistence, lifecycle (init), the ordered async=false module...
- `custom-dropdown.js`: Dataset Maker — custom dark dropdown wrapper for native selects in the dataset panes (own IIFE; shared...
- `defaults-pairchip.js`: Dataset Maker — anime starter defaults + renamed-pair preview chip (+ .txt preview popover).
- `earlier-export.js`: dataset/earlier-export.js - the way out of two sets in one folder: the earlier export goes to the Recycle Bin.
- `events.js`: Dataset Maker — event wiring: toolbar / caption editor / preset / output / export button bindings...
- `export-preview.js`: Dataset Maker — server export preview (POST /api/dataset/export-preview): caption review rows, translate,...
- `export-run.js`: Dataset Maker — export flow: confirm modal, busy/progress UI, background job start/poll/cancel/resume,...
- `folder-import-ui.js`: Dataset Maker — folder-import UI: paged folder scan (POST /api/dataset/folder-scan), dropzone + browser...
- `gallery-import.js`: Dataset Maker — gallery import: _importFromGallery, addImageIds, selection-token resolve,...
- `local-import.js`: Dataset Maker — local folder-import core: negative ids, path-keyed caption persistence, manifests,...
- `lora-prune.js`: Dataset Maker — LoRA-type tag pruning (non-destructive blacklist append; wraps DM.init — the ONLY module...
- `multiselect.js`: Dataset Maker — queue multi-select: selection summary, toggle/select-all/clear, remove-selected,...
- `output-naming.js`: Dataset Maker — output-mode gating (folder vs beside_image) + naming preset/preview + export readiness.
- `project-settings.js`: Strict Dataset Project settings serialization and restoration.
- `project-store.js`: Dataset Maker named-project persistence and optimistic concurrency UI.
- `queue-filter.js`: Dataset Maker — queue filters: caption status (All / No caption / Has caption)
- `queue-render.js`: Dataset Maker — queue + import-gallery rendering: virtual renderers, _buildQueueItem, queue view mode,...
- `readiness.js`: Dataset Maker readiness: exact-payload preflight, shared bulk-job polling,
- `split-view.js`: Dataset Maker — compare-captions split view (+ its _activeChangedHooks push and the shared...
- `tag-all.js`: Dataset Maker — Tag all (_tagAll via POST /api/tag/start + AI job queue
- `tag-autocomplete.js`: Dataset Maker — right-pane tag-add autocomplete (wraps DM.addImageIds to invalidate the vocab cache).
- `tags.js`: Dataset Maker — tag tooling: category classification (+/api/prompts/categorize cache), category reorder,...
- `trainer-selector.js`: Dataset Maker verified trainer contract selector.
- `vocab.js`: Dataset Maker — tag vocabulary panel (POST /api/dataset/vocab): render, refresh, common/blacklist toggles,...

### `frontend/js/gallery/` (tests: `gallery-arrivals.spec.ts`, `gallery-banner-keeps-reader.spec.ts`, `gallery-closest-sight.spec.ts` and 30 more)

- `base.js`: gallery/base.js — gallery.js decomposition (family base; MUST LOAD FIRST).
- `card-markup.js`: gallery/card-markup.js — gallery.js decomposition (verbatim Object.assign mixin).
- `color-histogram.js`: gallery/color-histogram.js — gallery.js decomposition (verbatim Object.assign mixin).
- `comfort.js`: Gallery Comfort — make the Library feel like a room, not a control panel.
- `context-menu.js`: gallery/context-menu.js — gallery.js decomposition (verbatim Object.assign mixin).
- `favorites-rating.js`: gallery/favorites-rating.js — gallery.js decomposition (verbatim Object.assign mixin).
- `generator-note.js`: gallery/generator-note.js — gallery.js decomposition (verbatim Object.assign mixin).
- `lifecycle-a11y.js`: gallery/lifecycle-a11y.js — gallery.js decomposition (verbatim Object.assign mixin).
- `list-render.js`: gallery/list-render.js — gallery.js decomposition (verbatim Object.assign mixin).
- `metadata-editor.js`: gallery/metadata-editor.js — change the info inside a picture file from the large view, with an exact undo.
- `metadata-parse.js`: gallery/metadata-parse.js — gallery.js decomposition (verbatim Object.assign mixin).
- `modal-analysis.js`: gallery/modal-analysis.js — gallery.js decomposition (verbatim Object.assign mixin).
- `modal-changes.js`: The viewer's "Changed since the last try" section.
- `modal-edit.js`: gallery/modal-edit.js — gallery.js decomposition (verbatim Object.assign mixin).
- `modal-note.js`: The viewer's Note: a few words the user writes on a picture (why it was
- `modal-preview.js`: gallery/modal-preview.js — gallery.js decomposition (verbatim Object.assign mixin).
- `modal-sections.js`: gallery/modal-sections.js — gallery.js decomposition (verbatim Object.assign mixin).
- `prompt-convert.js`: gallery/prompt-convert.js — gallery.js decomposition (verbatim Object.assign mixin).
- `run-groups.js`: gallery/run-groups.js - pictures from one generation run, as one stack.
- `run-stack-view.js`: gallery/run-stack-view.js - the "Group runs" view of the classic gallery.
- `selection.js`: gallery/selection.js — gallery.js decomposition (verbatim Object.assign mixin).
- `thumb-gate.js`: gallery/thumb-gate.js - thumbnails wait while the gallery is flung.
- `thumb-retry.js`: gallery/thumb-retry.js - a picture that did not come is asked for again before anybody is told that it is...
- `video-cards.js`: gallery/video-cards.js - video cards in the gallery grid.
- `video-viewer.js`: gallery/video-viewer.js - plays a video in the picture preview.
- `virtual-layout.js`: gallery/virtual-layout.js — gallery.js decomposition (verbatim Object.assign mixin).

### `frontend/js/guide/` (tests: `guide-pins.spec.ts`)

- `boot.js`: guide/boot.js — guide.js decomposition (LOADS LAST).
- `copy.js`: guide/copy.js — guide.js decomposition (pure data; loads FIRST).
- `engine.js`: guide/engine.js — guide.js decomposition (the runtime; loads

### `frontend/js/image-reader/` (tests: `image-reader-pins.spec.ts`)

- `boot.js`: image-reader/boot.js — image-reader.js decomposition (verbatim; LOADS LAST).
- `category-tags.js`: image-reader/category-tags.js — image-reader.js decomposition (verbatim Object.assign mixin).
- `color.js`: image-reader/color.js — image-reader.js decomposition (verbatim Object.assign mixin).
- `core.js`: image-reader/core.js — image-reader.js decomposition (family base; MUST LOAD FIRST).
- `extract.js`: image-reader/extract.js — image-reader.js decomposition (verbatim Object.assign mixin).
- `ingest.js`: image-reader/ingest.js — image-reader.js decomposition (verbatim Object.assign mixin).
- `metadata-editor.js`: image-reader/metadata-editor.js — image-reader.js decomposition (verbatim Object.assign mixin).
- `model-assets.js`: image-reader/model-assets.js — image-reader.js decomposition (verbatim Object.assign mixin).
- `render.js`: image-reader/render.js — image-reader.js decomposition (verbatim Object.assign mixin).
- `sections-scroll.js`: image-reader/sections-scroll.js — image-reader.js decomposition (verbatim Object.assign mixin).

### `frontend/js/make-set/` (tests: `make-set.spec.ts`)

- `cover.js`: make-set/cover.js - step 2: every kept picture with its mosaic, fix the ones that need it.
- `dom.js`: make-set/dom.js - small helpers the "Make a set" steps share: elements, words, pictures.
- `finish.js`: make-set/finish.js - steps 3 and 4: put the set in order, then write it out.
- `pick.js`: make-set/pick.js - step 1: pictures of one prompt side by side, keep the best.
- `state.js`: make-set/state.js - what "Make a set" knows: pictures, choices, covered areas, order.
- `view.js`: make-set/view.js - "Make a set": new pictures to a finished set in four steps on one page.

### `frontend/js/manual-sort/` (tests: `manual-sort-library.spec.ts`, `manual-sort-pins.spec.ts`, `manual-sort-quick-keys.spec.ts` and 4 more)

- `boot-touch.js`: manual-sort/boot-touch.js — manual-sort.js decomposition (the boot).
- `bracket.js`: manual-sort/bracket.js — manual-sort.js decomposition.
- `collection-slots.js`: manual-sort/collection-slots.js — manual-sort.js decomposition.
- `cull.js`: manual-sort/cull.js — manual-sort.js decomposition.
- `filters-scope.js`: manual-sort/filters-scope.js — manual-sort.js decomposition.
- `i18n-helpers.js`: manual-sort/i18n-helpers.js — manual-sort.js decomposition.
- `init.js`: manual-sort/init.js — manual-sort.js decomposition.
- `keys.js`: manual-sort/keys.js — manual-sort.js decomposition.
- `mode-operation.js`: manual-sort/mode-operation.js — manual-sort.js decomposition.
- `presets-zen-enh.js`: manual-sort/presets-zen-enh.js — manual-sort.js decomposition.
- `slot-actions.js`: manual-sort/slot-actions.js — manual-sort.js decomposition.
- `slot-start.js`: manual-sort/slot-start.js — manual-sort.js decomposition.
- `state-constants.js`: manual-sort/state-constants.js — manual-sort.js decomposition (the base).

### `frontend/js/modules/`

- `ai-busy.js`: The shared AI runtime, made visible.
- `caption-core.js`: CaptionCore — single source of truth for the per-image caption-type
- `catalog-search.js`: catalog-search.js - type to find a feature in the "All features" list.
- `character-purity.js`: Character Purity (CCIP) — Dataset Maker health card (roadmap #9, v1).
- `compare-two.js`: "Compare these two" for a Gallery selection of exactly two pictures.
- `confirm-details.js`: confirm-details.js - an optional list, a body of its own and a small note
- `dataset-estimator.js`: Dataset size + training-step estimator (standing optimize directive;
- `dataset-next-step.js`: Dataset Maker: one line that says what is left and where to do it.
- `drawn-preview.js`: modules/drawn-preview.js - a small picture the server draws while somebody changes the settings of it.
- `dup-cleaner.js`: Duplicate Cleanup workflow (v3.5.0 Tier 1).
- `eagle-import.js`: "From an Eagle library…": bring an Eagle library in without copying it.
- `entry-catalog.js`: Function catalog — the "what can this app actually do?" listing.
- `folder-choices.js`: folder-choices.js - a visible list of folders to pick from under a path
- `gallery-closest.js`: The closest pictures, after the last exact result of a Gallery search.
- `gallery-describe.js`: "Search by meaning instead": when the Gallery's word search finds nothing.
- `gallery-quick-keys.js`: gallery-quick-keys.js - three keys a keyboard user expects in the gallery.
- `gallery-reshuffle.js`: Random sort that can be re-rolled.
- `gallery-scope.js`: What the Gallery shows, for a page that takes its pictures from there.
- `gallery-search-partial.js`: Partial names for lora: and checkpoint: search terms.
- `gallery-search-plain.js`: When, which shape and from which program, said in plain words in the Gallery search.
- `gallery-search-query.js`: Gallery search query language (owner request 2026-07-05, "killer function").
- `gallery-search-words.js`: Chinese and Japanese words in the Gallery search, read as tags.
- `gallery-selection-badges.js`: Aurora Phase 3 — pick-order badges for gallery selection.
- `gallery-toolbar.js`: Aurora Phase 3 — Gallery toolbar (#25a): key:value search, quick filter
- `last-cull.js`: The last Keep / Reject result, kept after its message is gone.
- `library-views.js`: library-views.js - the Professional look's "Quick views" list at the top of
- `mask-editor.js`: Masked-training mask editor (Phase 4).
- `model-picker.js`: modules/model-picker.js - "Choose models to download": one list of what can
- `nav-missions.js`: Mission-scoped smart nav bar + customizable tab visibility.
- `nav-more-proxies.js`: nav-more-proxies.js - "More" menu entries that press a top-bar button.
- `nav-rail.js`: Navigation brand behavior.
- `new-pictures.js`: New pictures: only what was made since the last cull.
- `pick-varied.js`: "Pick the most different N" for a Gallery selection.
- `pose-view-chooser.js`: Find by pose or camera angle.
- `pro-filter-popover.js`: pro-filter-popover.js - the pro look's one labelled Filter button.
- `pro-fold-menu.js`: pro-fold-menu.js - proposal B folds a few gallery buttons into a labelled
- `pro-inspector-overview.js`: pro-inspector-overview.js - what the pro look's details panel shows while no
- `pro-inspector.js`: pro-inspector.js - the pro look's details panel beside the gallery grid.
- `pro-toolbar.js`: pro-toolbar.js - the pro look's gallery toolbar in one row when it fits.
- `publish-set.js`: SD Image Sorter — Publish Set workbench (v3.5.0 Tier 1, Pixiv 成套發布).
- `publish-watermark.js`: modules/publish-watermark.js - what the watermark will look like: a picture of the set, marked as the...
- `recent-moves.js`: Recent moves: undo a move or copy after its toast is gone.
- `reference-window.js`: "Float as reference": keep one picture in a small window above other work.
- `repair-review.js`: Aurora Phase 3 / Roadmap-C — review UI for AMBIGUOUS reconnect matches.
- `separation-console.js`: Separation Console (SEP-1) — decomposed shim.
- `server-watch.js`: Server watch: says so when the program's own server has stopped.
- `settings-tabs.js`: Settings & Models modal — section tabs (v3.5.0 audit, design rule 6).
- `smart-folders.js`: Smart Folders v1 — pinned filter presets as live sidebar entries.
- `sorting-sub.js`: The two halves of the Organize page: Auto-Separate and Manual Sort.
- `subject-fixes.js`: Subject-count fixes in the Dataset Maker health check.
- `target-model.js`: Target base-model profiles for LoRA dataset prep (standing optimize
- `trait-pruner.js`: TraitPruner (P1-17) — reviewable character-trait pruning checklist.
- `ui-icon.js`: ui-icon.js - one icon style everywhere: the line icons of the page's sprite.
- `viewer-favorite.js`: viewer-favorite.js - favourite and rate the picture that is open.

### `frontend/js/modules/components/`

- `keyboard-shortcuts.js`: SD Image Sorter - Keyboard Shortcuts Panel
- `onboarding.js`: SD Image Sorter - Onboarding Tour
- `skeleton.js`: Skeleton Loading Components
- `virtual-list-waterfall.js`: modules/components/virtual-list-waterfall.js — virtual-list.js decomposition.
- `virtual-list.js`: SD Image Sorter - VirtualList Component

### `frontend/js/modules/core/`

- `drop-enter.js`: modules/core/drop-enter.js - who takes what is dragged over it takes it in the moment it comes in, too.
- `key-guard.js`: Keys that belong to the browser. A single-letter shortcut must not fire while
- `library-words.js`: library-words.js: the words of library pictures (tags, descriptions) were changed somewhere.
- `local-picture.js`: SD Image Sorter - pictures that arrive as a file location.
- `not-read.js`: modules/core/not-read.js - what a list says while nobody knows yet what is in it: it is being read, or it...
- `path-input.js`: Pasted Windows paths: Explorer's "Copy as path" wraps them in quotes, which
- `request-manager.js`
- `storage-utils.js`

### `frontend/js/modules/separation-console/` (tests: `separation-console-pins.spec.ts`)

- `actions.js`: separation-console/actions.js — separation-console.js decomposition
- `boot.js`: separation-console/boot.js — separation-console.js decomposition
- `core.js`: separation-console/core.js — separation-console.js decomposition (family
- `health.js`: separation-console/health.js — separation-console.js decomposition
- `insights.js`: separation-console/insights.js — separation-console.js decomposition
- `issues.js`: Review Cockpit issue queue. This module reads the current Dataset Maker
- `render.js`: separation-console/render.js — separation-console.js decomposition
- `rethreshold.js`: separation-console/rethreshold.js — separation-console.js decomposition
- `tipo.js`: separation-console/tipo.js — separation-console.js decomposition

### `frontend/js/modules/utils/`

- `a11y.js`: SD Image Sorter - Accessibility Utilities
- `click-guard.js`: Global button click guard — prevents double-click / rapid-fire issues.
- `color-swatches.js`: A picture's main colours as small buttons; pressing one copies its code.
- `dom.js`: @fileoverview DOM utilities for element selection and manipulation
- `errors.js`: @fileoverview User-friendly error message utilities
- `exact-json.js`: modules/utils/exact-json.js - seeds keep every digit.
- `filter-others.js`: modules/utils/filter-others.js - conditions without a row of their own in the short lists of "Sort with...
- `filters.js`: SD Image Sorter - Filter Summary Utilities
- `hsv-palette.js`: The program's one way to find a picture's main colours, in HSV.
- `model-source.js`: Where the model and the LoRAs of a picture were found, in words for the screen.
- `popup-position.js`: Viewport-safe positioning for fixed popups under the app's root UI zoom.
- `redraw-field.js`: A card that is drawn anew as answers come in, while somebody types in its text field.
- `refusals-zh.js`: modules/utils/refusals-zh.js - what the program refuses, in Chinese.
- `scroll-cue.js`: "More below" cue for fixed-height side panels, "more to the right" for rows.

### `frontend/js/prompt-lab/` (tests: `prompt-lab-empty-reasons.spec.ts`, `prompt-lab-fixed-note.spec.ts`, `prompt-lab-picker-paging.spec.ts` and 1 more)

- `base.js`: prompt-lab/base.js - prompt-lab.js decomposition (family base; MUST LOAD FIRST).
- `boot.js`: prompt-lab/boot.js - prompt-lab.js decomposition (verbatim; LOADS LAST).
- `build.js`: prompt-lab/build.js - prompt-lab.js decomposition (verbatim Object.assign mixin).
- `builder-state.js`: prompt-lab/builder-state.js - prompt-lab.js decomposition (verbatim Object.assign mixin).
- `category-board.js`: prompt-lab/category-board.js - prompt-lab.js decomposition (verbatim Object.assign mixin).
- `compare.js`: prompt-lab/compare.js - prompt-lab.js decomposition (verbatim Object.assign mixin).
- `events.js`: prompt-lab/events.js - prompt-lab.js decomposition (verbatim Object.assign mixin).
- `gallery-copy.js`: prompt-lab/gallery-copy.js - prompt-lab.js decomposition (verbatim Object.assign mixin).
- `generate.js`: prompt-lab/generate.js - prompt-lab.js decomposition (verbatim Object.assign mixin).
- `image-picker.js`: prompt-lab/image-picker.js - prompt-lab.js decomposition (verbatim Object.assign mixin).
- `lifecycle.js`: prompt-lab/lifecycle.js - prompt-lab.js decomposition (verbatim Object.assign mixin).
- `render.js`: prompt-lab/render.js - prompt-lab.js decomposition (verbatim Object.assign mixin).
- `slots-conflicts.js`: prompt-lab/slots-conflicts.js - prompt-lab.js decomposition (verbatim Object.assign mixin).
- `stats.js`: prompt-lab/stats.js - prompt-lab.js decomposition (verbatim Object.assign mixin).

### `frontend/js/reference-view/`

- `page.js`: reference.html: the reference view in a window of its own.
- `view.js`: The reference view: one picture to keep beside other work.

### `frontend/js/reverse-prompt/` (tests: `reverse-prompt.spec.ts`)

- `adapter.js`: The mode adapter: one `await` for three modes that do not share a transport.
- `boot.js`: reverse-prompt/boot.js — wiring; LOADS LAST in the family.
- `core.js`: Reverse Prompt — drop one image, get a prompt, and always say where it came
- `intake.js`: Intake — one file in, one retained path out, metadata read on the way.
- `render.js`: Telling a record apart from a guess, on screen, without ambiguity.
- `tipo.js`: TIPO's home — prompt expansion, where somebody writing a prompt will find it.

### `frontend/js/similar/` (tests: `similar-pins.spec.ts`)

- `boot.js`: similar/boot.js — similar.js decomposition (verbatim; LOADS LAST).
- `core.js`: similar/core.js — similar.js decomposition (family base; MUST LOAD FIRST).
- `duplicates.js`: similar/duplicates.js — similar.js decomposition (verbatim Object.assign mixin).
- `embedding.js`: similar/embedding.js — similar.js decomposition (verbatim Object.assign mixin).
- `events.js`: similar/events.js — similar.js decomposition (verbatim Object.assign mixin).
- `render.js`: similar/render.js — similar.js decomposition (verbatim Object.assign mixin).
- `scope.js`: similar/scope.js — similar.js decomposition (verbatim Object.assign mixin).
- `search.js`: similar/search.js — similar.js decomposition (verbatim Object.assign mixin).
- `status.js`: similar/status.js — similar.js decomposition (verbatim Object.assign mixin).
- `to-gallery.js`: Find Similar results as a Gallery view.
- `wander.js`: Wander: look around the library batch by batch.

### `frontend/js/smart-tag/` (tests: `smart-tag-own-texts.spec.ts`, `smart-tag-pins.spec.ts`)

- `boot.js`: smart-tag/boot.js — smart-tag.js decomposition (LOADS LAST).
- `captioner-choice.js`: smart-tag/captioner-choice.js — which model writes the descriptions, and
- `form.js`: smart-tag/form.js — smart-tag.js decomposition.
- `modal.js`: smart-tag/modal.js — smart-tag.js decomposition.
- `own-texts.js`: smart-tag/own-texts.js — texts that were in the training set before a run.
- `progress-ui.js`: smart-tag/progress-ui.js — smart-tag.js decomposition.
- `run.js`: smart-tag/run.js — smart-tag.js decomposition.
- `runs.js`: smart-tag/runs.js — which training set a run writes for.
- `sources.js`: smart-tag/sources.js — smart-tag.js decomposition.
- `state.js`: smart-tag/state.js — smart-tag.js decomposition (the base; loads FIRST).
- `taggers.js`: smart-tag/taggers.js — smart-tag.js decomposition.
- `vote-ui.js`: smart-tag/vote-ui.js — smart-tag.js decomposition.

### `frontend/js/stores/`

- `filter-store.js`
- `selection-store.js`

### `frontend/js/style-map/` (tests: `style-map-axes.spec.ts`, `style-map-csd.spec.ts`, `style-map-custom-axes.spec.ts` and 5 more)

- `axes-panel.js`: The "what the axes mean" card of the Style Map (S4e): a floating card on the
- `axes.js`: Axis meanings (slice S4e): what the two ends of each axis stand for.
- `boot.js`: Style Map boot (the app's first ES module; three.js is only importable as
- `colors.js`: Dot colours (slice S4a): the user picks a data field in the toolbar and
- `custom-axes-view.js`: The "my axes" tab of the axis card (slice S4g): per axis two ends, each with
- `custom-axes.js`: Custom axes of the Style Map (slice S4g): the user decides what an axis
- `index-job.js`: The "Build style index" job: POST /api/style-map/vectors/start scoped to
- `lasso.js`: Box selection on the point cloud. Everything is done in normalised canvas
- `locate.js`: "Locate a picture" search box of the Style Map toolbar (S4f).
- `neighbours.js`: "Drop a picture, find the nearest" card of the Style Map side column (S4c).
- `panel.js`: The Style Map page chrome: toolbar (space, layout status, index job),
- `regions.js`: Region landmarks (slice S3b.2): what a corner of the map stands for. The
- `rings.js`: Marker rings for the nearest-picture lookup (S4c): a pool of camera-facing
- `scene.js`: The 3-D point cloud: one THREE.Points draw call fed by typed arrays built
- `selection.js`: Style Map picks -> the app's own selection. A box on the map picks dots
- `state.js`: Style Map controller. Owns the page state: the Gallery filter token, the
- `text.js`: Text helpers shared by the Style Map modules: i18n through the app's appT.

### `frontend/js/v321/` (tests: `v321-ui-pins.spec.ts`)

- `base.js`: v321/base.js - v321-ui.js decomposition (family base; MUST LOAD FIRST).
- `boot.js`: v321/boot.js - v321-ui.js decomposition (verbatim Object.assign mixin).
- `caption-model.js`: v321/caption-model.js - v321-ui.js decomposition (verbatim Object.assign mixin).
- `combined-export.js`: v321/combined-export.js - v321-ui.js decomposition (verbatim Object.assign mixin).
- `export-presets.js`: v321/export-presets.js - v321-ui.js decomposition (verbatim Object.assign mixin).
- `preview-core.js`: v321/preview-core.js - v321-ui.js decomposition (verbatim Object.assign mixin).
- `preview-panels.js`: v321/preview-panels.js - v321-ui.js decomposition (verbatim Object.assign mixin).
- `preview-queue.js`: v321/preview-queue.js - v321-ui.js decomposition (verbatim Object.assign mixin).
- `shell.js`: v321/shell.js - v321-ui.js decomposition (verbatim Object.assign mixin).
- `tagger-picker.js`: v321/tagger-picker.js - v321-ui.js decomposition (verbatim Object.assign mixin).
- `tagger-tabs.js`: v321/tagger-tabs.js - v321-ui.js decomposition (verbatim Object.assign mixin).

### `frontend/js/vlm-caption/` (tests: `vlm-caption-pins.spec.ts`)

- `batch.js`: vlm-caption/batch.js — vlm-caption.js decomposition (verbatim Object.assign mixin).
- `boot.js`: vlm-caption/boot.js — vlm-caption.js decomposition (verbatim mixin + boot tail; LOADS LAST).
- `connection-models.js`: vlm-caption/connection-models.js — vlm-caption.js decomposition (verbatim Object.assign mixin).
- `core.js`: vlm-caption/core.js — vlm-caption.js decomposition (family base; MUST LOAD FIRST).
- `debug-chat.js`: vlm-caption/debug-chat.js — vlm-caption.js decomposition (verbatim Object.assign mixin).
- `prompt-presets.js`: vlm-caption/prompt-presets.js — the prompt presets of the VLM settings
- `settings-form.js`: vlm-caption/settings-form.js — vlm-caption.js decomposition (verbatim Object.assign mixin).
- `workflow-ui.js`: vlm-caption/workflow-ui.js — vlm-caption.js decomposition (verbatim Object.assign mixin).

## Frontend CSS (`frontend/css/`)

`tokens.css` loads last and owns the palette; the order is set by the link tags in `frontend/index.html`.

- `ai-busy.css`: SD Image Sorter — shared AI runtime status chip (GET /api/system/ai-jobs).
- `assistant.css`: The built-in assistant: a chat panel docked to the right edge, under the top
- `caption-autocomplete.css`: SD Image Sorter — Caption autocomplete dropdown (v3.2.2 T-power-PR3 / I).
- `catalog-key.css`: The top-bar entrance to the feature catalog. On laptop widths it is an icon
- `censor-v2.css`: ===== Censor Edit V2 — Graphite workbench =====
- `collect.css`: Collecting pictures: browser extension settings, Paste picture, source line
- `color-backfill.css`: SD Image Sorter — Color backfill UI (v3.2.1+)
- `dataset-checks.css`: Dataset checks: the subject-count fix preview in the health check, the
- `dataset-maker.css`: Dataset Maker — v3.2.2 follow-up to issue #5 points 5/6
- `dataset-pipeline.css`: SD Image Sorter — Dataset Maker pipeline (5-step stepper + Audit panel) v3.2.2
- `dup-cleaner.css`: SD Image Sorter — Duplicate Cleanup workflow (v3.5.0 Tier 1).
- `entry.css`: Entry page — v4.0 Aurora shell, Phase 2 (spec: canvas #11a, recolored to
- `gallery-arrivals.css`: The button for new pictures that wait while the gallery is read
- `gallery-closest.css`: The closest pictures under the Gallery's exact results (js/modules/gallery-closest.js).
- `image-obfuscate.css`: ============== Image Obfuscation Tab ==============
- `image-reader.css`: ============== Image Reader Tab ==============
- `look-pro-b.css`: look-pro-b.css - identity proposal B, worn on top of the pro look.
- `look-pro-pages.css`: look-pro-pages.css - the pro look on every page beside the gallery.
- `look-pro.css`: look-pro.css - the "pro" look of the classic interface (opt-in sample).
- `make-set.css`: Make a set (js/make-set/): pick, cover, order, export on one page.
- `mass-tag-editor.css`: SD Image Sorter — Mass Tag Editor (v3.2.1+)
- `model-picker.css`: "Choose models to download" (js/modules/model-picker.js) in the shared confirm dialog.
- `new-views.css`: SD Image Sorter - New View Styles
- `publish-set.css`: SD Image Sorter — Publish Set workbench (v3.5.0 Tier 1, Pixiv publishing).
- `queue-solitaire.css`: ============== Queue Manager Solitaire ==============
- `quick-collect.css`: Quick collect: the small always-on-top drop window (desktop shell, or a
- `reference.css`: The reference window: one picture, nothing else. Loaded by reference.html
- `reverse-prompt.css`: Reverse Prompt — Graphite.
- `send-to-generator.css`: Send to generator panel (frontend/js/send-to-generator.js).
- `server-watch.css`: The banner that says the program's server stopped (modules/server-watch.js).
- `smart-tag-hint.css`: SD Image Sorter — Smart Tag hint banner inside the Tag Images modal (v3.2.2 T5)
- `style-map-axes.css`: Style Map axis meanings (slice S4e): the labels on the floor grid of the
- `style-map-locate.css`: Style Map: find one picture on the map (S4f).
- `style-map.css`: Style Map (画风地图) — feature stylesheet. Layout and controls of the
- `styles.css`: SD Image Sorter - Stylesheet
- `tag-power.css`: SD Image Sorter — Tag modal pre-tag filters card (v3.2.2 T-power-PR1).
- `tag-stats-modal.css`: SD Image Sorter — Post-tag stats modal (v3.2.2 T-power-PR2 / H).
- `tokens.css`: "Graphite" Design Tokens — cascade override loaded LAST.
- `ui-refresh.css`: UI Refresh Theme Override
- `video.css`: Videos in the library (S5): card badge, hover preview, viewer, banner.
- `vlm.css`: VLM Captioning UI — status chips use the Aurora semantic tokens.

## Where tests live

- `backend/tests/test_*.py`: 606 pytest files, flat, named after the module or the rule they pin (`*_pins.py` pin a facade's names; `test_*_contract.py` and `test_public_docs_contract.py` pin docs and release files).
- `backend/tests/test_routers/`: 19 pytest files that call one router through the app.
- `tests/e2e/specs/*.spec.ts`: 288 Playwright specs, named after the feature; run with `tests/e2e`'s own `package.json`.
- `desktop/test/`: 4 files for the Electron shell.
- `tests/e2e-smoke.js`: one quick browser smoke run.
- Full gate: `python scripts/run_ci.py`. A focused backend run: `python -m pytest backend/tests/<file> -q`.
