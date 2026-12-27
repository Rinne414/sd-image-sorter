"""WD14/ONNX tagger-model catalog (split from config.py, 2026-07).

``TAGGER_MODELS`` moved VERBATIM from config.py lines 455-637
(split leaf #1): a pure literal with
zero config dependencies. config.py re-exports it BY REFERENCE
(``from tagger_models import TAGGER_MODELS``) so the ~20 historical
``from config import TAGGER_MODELS`` consumers (three alias it as ``MODELS``)
and the ``monkeypatch.setitem`` seam (tests/test_tagging_pins_service.py)
keep sharing the SAME dict object at clean import -- pinned by
tests/test_config_pins.py Groups H and I. After an ``importlib.reload(config)``
(tests/test_artist_gpu_toggle.py, tests/test_main_logging.py) the facade now
rebinds to this module's unchanged object, so the pre-split reload divergence
(report finding F1) is reduced, not worsened.

Every entry pins ``revision`` to a 40-character commit hash. An unpinned entry
resolves the repo's ``main``, which means an upstream re-upload silently changes
what a user's tagger produces and can invalidate the measured operating points
recorded in the comments below. The 2026-08-17 pinning pass took each hash from
the installed copy where one exists (the commit is recorded in
``data/models/**/.cache/huggingface/download/*.metadata``) and cross-checked it
against the HuggingFace model API; entries with no local copy were pinned to the
upstream head, i.e. exactly what ``main`` already resolved to, so no model
version changed. When bumping a model, benchmark the new revision before
changing the hash - the thresholds here were tuned against these weights.

``size_bytes`` / ``sha256`` (model file), ``tags_sha256`` (tags file) and
``external_data_pins`` were read from Hugging Face HTTP HEAD responses on
the pinned revision (X-Linked-Size / X-Linked-ETag, 2026-10-01) and the
installed copies' sha256; ``model_matchers`` uses them to recognise the
same file inside a ComfyUI install or a Hugging Face cache without
downloading it again. Only entries on the WD14 runtime (no
``runtime_backend``) with a ``size_bytes`` are matched externally; OppaiOracle
and the other backends are not, see ``model_matchers``.
"""

TAGGER_MODELS: dict = {
    "wd-eva02-large-tagger-v3": {
        "writer_family": "wd14",
        "repo_id": "SmilingWolf/wd-eva02-large-tagger-v3",
        "revision": "b25b82a03f7282e41aa2f257a52c7583b710bd1c",
        "model_file": "model.onnx",
        "tags_file": "selected_tags.csv",
        "size_bytes": 1_260_435_999,
        "sha256": "9e768793060c7939b277ccb382783e8670e8a042d29d77aa736be0c8cc898bfc",
        "tags_sha256": "298633d94d0031d2081c0893f29c82eab7f0df00b08483ba8f29d1e979441217",
        "runtime_safety_tier": "heavy",
        "default_threshold": 0.35,
        "default_character_threshold": 0.85,
        "default_copyright_threshold": 0.35,
        "default_max_tags_per_image": 60,
    },
    "wd-swinv2-tagger-v3": {
        "writer_family": "wd14",
        "repo_id": "SmilingWolf/wd-swinv2-tagger-v3",
        "revision": "627aef95638667ddcaa3ac8ae625e88ea5b02f51",
        "model_file": "model.onnx",
        "tags_file": "selected_tags.csv",
        "size_bytes": 467_460_978,
        "sha256": "e6774bff34d43bd49f75a47db4ef217dce701c9847b546523eb85ff6dbba1db1",
        "tags_sha256": "298633d94d0031d2081c0893f29c82eab7f0df00b08483ba8f29d1e979441217",
        "runtime_safety_tier": "balanced",
        "default_threshold": 0.35,
        "default_character_threshold": 0.85,
        "default_copyright_threshold": 0.35,
        "default_max_tags_per_image": 50,
    },
    "wd-convnext-tagger-v3": {
        "writer_family": "wd14",
        "repo_id": "SmilingWolf/wd-convnext-tagger-v3",
        "revision": "d39e46de298d27340111b64965e20b8185c407e6",
        "model_file": "model.onnx",
        "tags_file": "selected_tags.csv",
        "size_bytes": 394_990_732,
        "sha256": "1b8a7abf13d9b8368267df47501d523789c4aeae66b2296ad98483239dfa32eb",
        "tags_sha256": "298633d94d0031d2081c0893f29c82eab7f0df00b08483ba8f29d1e979441217",
        "runtime_safety_tier": "balanced",
        "default_threshold": 0.35,
        "default_character_threshold": 0.85,
        "default_copyright_threshold": 0.35,
        "default_max_tags_per_image": 50,
    },
    "wd-vit-tagger-v3": {
        "writer_family": "wd14",
        "repo_id": "SmilingWolf/wd-vit-tagger-v3",
        "revision": "7f6b584d0bd3f55c4531f14ba3d4761b2bccdc0f",
        "model_file": "model.onnx",
        "tags_file": "selected_tags.csv",
        "size_bytes": 378_536_310,
        "sha256": "35f23693620b668f4d53fd3c62bf65e40af739bc52c7eb0fbc49258b58d065b6",
        "tags_sha256": "298633d94d0031d2081c0893f29c82eab7f0df00b08483ba8f29d1e979441217",
        "runtime_safety_tier": "light",
        "default_threshold": 0.35,
        "default_character_threshold": 0.85,
        "default_copyright_threshold": 0.35,
        "default_max_tags_per_image": 40,
    },
    "wd-vit-large-tagger-v3": {
        "writer_family": "wd14",
        "repo_id": "SmilingWolf/wd-vit-large-tagger-v3",
        "revision": "ae469aa2e4706a3af08d3673cf73a11d1add314c",
        "model_file": "model.onnx",
        "tags_file": "selected_tags.csv",
        "size_bytes": 1_260_645_673,
        "sha256": "e4c8001b000a6c98f2db10794f7c406daa79873d071d6ca924330fa053fa1845",
        "tags_sha256": "298633d94d0031d2081c0893f29c82eab7f0df00b08483ba8f29d1e979441217",
        "runtime_safety_tier": "balanced",
        "default_threshold": 0.35,
        "default_character_threshold": 0.85,
        "default_copyright_threshold": 0.35,
        "default_max_tags_per_image": 55,
    },
    "camie-tagger-v2": {
        "writer_family": "camie",
        "repo_id": "Camais03/camie-tagger-v2",
        "revision": "7d40c1b85b86ab4f607b2caf26b1b50c99db743e",
        "model_file": "camie-tagger-v2.onnx",
        "tags_file": "camie-tagger-v2-metadata.json",
        "size_bytes": 788_983_561,
        "sha256": "ab0aaf253e3d546090001bec9bebc776c354ab6800f442ab9167af87b4a953ac",
        "tags_sha256": "de9f962eb0fd86b7e30d0af4e8c7990205200d70e955d8ecae60f87d14eae66b",
        "runtime_safety_tier": "heavy",
        "metadata_format": "camie_v2",
        "input_layout": "nchw",
        "input_normalization": "imagenet",
        "output_activation": "sigmoid",
        # Camie v2 ONNX has 3 outputs: initial_predictions(70527),
        # refined_predictions(70527), selected_candidates(256). The refined
        # head is the model's real output; index 0 (initial) is a coarse
        # intermediate that misses characters/halo/guitar-level content and
        # emits contradictions (open_mouth + closed_mouth). A/B on a real
        # image: initial had no character and guitar at 0.79; refined gave
        # kayoko_(blue_archive) 0.99, 1girl 1.00, halo 0.88.
        "output_index": 1,
        "pad_color": [124, 116, 104],
        "default_threshold": 0.62,
        "default_character_threshold": 0.78,
        "default_copyright_threshold": 0.62,
        "default_max_tags_per_image": 65,
        "supports_rating": True
    },
    "pixai-tagger-v0.9": {
        "writer_family": "pixai",
        "repo_id": "deepghs/pixai-tagger-v0.9-onnx",
        "revision": "d8cf666911a2c3d10d586d7823259192313c7eb7",
        "model_file": "model.onnx",
        "tags_file": "selected_tags.csv",
        "size_bytes": 1_271_365_854,
        "sha256": "a8d479098b5e23f253543c93df42391736abbb77c21c2efd3a513b9cda7b3657",
        "tags_sha256": "76b5dd39354a7a4d9baefb94d63b44a09a4934ee15303b7eb86c38f2128eb68a",
        "runtime_safety_tier": "heavy",
        "input_layout": "nchw",
        "input_normalization": "minus_one_to_one",
        "resize_mode": "stretch",
        # PixAI v0.9 ONNX has 3 outputs: embedding(1024), logits(13461),
        # prediction(13461). prediction = sigmoid(logits) and is the correct
        # probability vector for thresholding. We must use output index 2
        # (prediction), NOT index 0 (embedding). output_activation stays
        # identity because prediction is already in [0, 1].
        "output_index": 2,
        "output_activation": "identity",
        "default_threshold": 0.45,
        "default_character_threshold": 0.85,
        "default_copyright_threshold": 0.45,
        "default_max_tags_per_image": 65,
        "supports_rating": False,
        "rating_fallback_mode": "derive_from_tags"
    },
    "pixai-tagger-v1.0-light": {
        # The same model in half precision with fused attention (Mexes,
        # Apache-2.0). Measured 2026-12-27 on 200 pictures against the full file
        # below (RTX 3090, .plans/pixai-light-2026-12/README.md): no score
        # moved by more than 0.006; character, series, artist, meta and rating
        # tags were the same on every picture, 15 of 9,130 general tags crossed
        # their threshold. 0.125 s instead of 0.28 s per picture and 1.6 GB of
        # video memory instead of 11 GB.
        "writer_family": "pixai",
        "repo_id": "Mexes/pixai-tagger-v1.0-onnx-fp32-fp16-int8",
        "revision": "3b3ba424e3eff2ef07eb30ea145db22e594cea21",
        "model_file": "model_fp16_mha.onnx",
        "tags_file": "selected_tags.csv",
        "size_bytes": 992_412_978,
        "sha256": "fa21cf32be78bc5f6dd3f40f4e78caff59c44a14cef74793950f6fd893d6d766",
        "tags_sha256": "a9455cbf0a910d4a3890739f2f70bd986278f4594285ef1049121a03896e2a6d",
        "runtime_safety_tier": "heavy",
        # 320 MB per further picture of a batch (1, 2, 4 and 8 measured).
        "activation_mb_per_image": 450,
        # One picture on the CPU held 5.5 GB (about 38 s with four threads).
        "minimum_cpu_available_ram_gb": 6,
        "metadata_format": "pixai_v1_csv",
        "input_layout": "nchw",
        "input_normalization": "minus_one_to_one",
        "resize_mode": "rescale_pad",
        "pad_color": [0, 0, 0],
        "image_size": 1008,
        "output_index": 0,
        "output_activation": "identity",
        "default_threshold": 0.17,
        "default_character_threshold": 0.27,
        "default_copyright_threshold": 0.24,
        "default_max_tags_per_image": 80,
        "supports_rating": True,
    },
    "pixai-tagger-v1.0": {
        # Community ONNX export (noaione, Apache-2.0) of the official
        # pixai-labs/pixai-tagger-v1.0@9fe10ad (Apache-2.0). Fed the official
        # input tensor it reproduces the official PyTorch model on 120 real
        # images (tag-set Jaccard 0.9996; .plans/pixai-v1/fidelity_summary.json).
        # The graph is fixed at batch 1 x 3 x 1008 x 1008 and returns logits.
        # 30,877 tags: general, character, copyright, style (stored as artist),
        # meta, rating. Thresholds are the official per-category best values;
        # style tags use the general threshold (official 0.15).
        "writer_family": "pixai",
        "repo_id": "noaione/pixai-tagger-v1.0-onnx",
        "revision": "68e8f4f02dd56a5f40c1b7474489fa0f599dec34",
        "model_file": "model.onnx",
        "tags_file": "tags.json",
        "external_data_files": ["model.onnx.data"],
        "size_bytes": 2_633_225,
        "sha256": "563f4576c2668560c20f403b957f0ec4a7bd6a2275da2c2aa7f82f898ad34e5c",
        "tags_sha256": "0d34f2078016798808dc066dc206b18fb6ce7622f64241002ecd24172a4da068",
        "external_data_pins": {
            "model.onnx.data": {
                "size_bytes": 1_955_123_200,
                "sha256": "4de1c25a38d1f2a2172fbcb0d2485b5f02a058b6e67bedd7bbbcfdf4de9329dc",
            },
        },
        "runtime_safety_tier": "heavy",
        # Measured 2026-10-26 on 240 pictures (RTX 3090, batch 1): the
        # process held about 8.2 GB of video memory, far above the heavy
        # tier's 3 GB. With this figure the GPU check asks for weights +
        # this + the CUDA runtime (about 8.3 GB), so a busier card runs it on
        # the CPU instead of paging into RAM; the hard session limit
        # (gpu_headroom.tagger_cuda_options, weights + two pictures, ~13.4 GB)
        # only bites on cards larger than that. On the CPU
        # one picture peaked at 4.75 GB (weights 2 GB), hence the RAM floor.
        "activation_mb_per_image": 5800,
        "minimum_cpu_available_ram_gb": 6,
        # One picture per session call: only one picture's working memory is
        # live at a time, so batch planning keeps its (area-scaled) chunk.
        "graph_batch_size": 1,
        "metadata_format": "pixai_v1",
        "input_layout": "nchw",
        "input_normalization": "minus_one_to_one",
        # Official RescalePadProcessor: float bilinear (antialiased) resize to
        # fit, centred on black padding, then [-1, 1]. The 8-bit bicubic
        # letterbox changed 7% of tags (Jaccard 0.933).
        "resize_mode": "rescale_pad",
        "pad_color": [0, 0, 0],
        "image_size": 1008,
        "output_index": 0,
        "output_activation": "sigmoid",
        "default_threshold": 0.17,
        "default_character_threshold": 0.27,
        "default_copyright_threshold": 0.24,
        "default_max_tags_per_image": 80,
        "supports_rating": True,
    },
    # Haruka-Tagger (KaraKaraWitch, Apache-2.0, 2026-11): 98,782 danbooru tags
    # with characters, series and artists, a rating head and the year the
    # picture looks like (not used). ONNX: images [B, 3, 448, 448] -> raw
    # logits. Preprocessing from its model card: fit on white, ImageNet colours.
    # Compared 2026-12-27 on 885 pictures with SwinV2 and PixAI v1.0
    # (.plans/haruka-2026-12/README.md): 77 % of the characters the prompt
    # names (PixAI v1.0 75 %, SwinV2 42 %), at SwinV2's speed on a GPU.
    "haruka-tagger": {
        "writer_family": "haruka",
        "repo_id": "KaraKaraWitch/haruka-tagger",
        "revision": "a65f3de8a32da3a40eec6b41bd45b47ad1a1e7be",
        "model_file": "haruka-tagger.onnx",
        "tags_file": "haruka-tagger_metadata.json",
        "size_bytes": 822_251_226,
        "sha256": "b28b2297e3b17609ee4f1bb211f4f84906cfa9b35fad7f51a99bd492c774d2f5",
        "tags_sha256": "2cf9d93efb84c6c2fe253e444ae6b6b47caf5c4e426eb38aa1b7ac24d5f1b3fe",
        "runtime_safety_tier": "balanced",
        "metadata_format": "haruka_json",
        "input_layout": "nchw",
        "input_normalization": "imagenet",
        "resize_mode": "letterbox",
        "pad_color": [255, 255, 255],
        "image_size": 448,
        "output_index": 0,
        "output_activation": "sigmoid",
        # The card says 0.35 for everything. Checked by eye without knowing the
        # tagger (24 pictures): at 0.40 as many of its general tags are right
        # as of PixAI v1.0's (96 %), at 0.35 fewer (93.5 %).
        "default_threshold": 0.40,
        "default_character_threshold": 0.50,
        "default_copyright_threshold": 0.40,
        # Below this its artist names are guesses: at 0.35 36 of 374 stood in
        # the prompt.
        "artist_threshold": 0.60,
        "default_max_tags_per_image": 60,
        "supports_rating": True,
    },
    # DanbooruTagQuery (realphongha, issue #20): DINOv3 ViT backbone with a
    # cross-attention tag-query head, trained on danbooru2025 metadata (posts
    # up to 2025, tags seen at least 100 times). 11,424 tags: general,
    # character and copyright; no rating head, so the rating is derived from
    # the tags. ONNX: pixel_values [B, 3, 448, 448] -> raw logits [B, 11424].
    # Official preprocessing (deploy/danbooru_deploy/core.py): fit inside
    # 448 x 448 on black, /255, ImageNet mean/std. The tag names keep their
    # danbooru underscores. Weights are under Meta's DINOv3 License.
    "danbooru-tag-query-b16": {
        "writer_family": "danbooru_tag_query",
        "repo_id": "realphongha/danbooru-tag-query",
        "revision": "d2f8da27a23db4adf95c3e663af183b92784ad3e",
        "model_file": "models/DanbooruTagQuery_b16_448x448/model.onnx",
        "tags_file": "models/DanbooruTagQuery_b16_448x448/tag_to_id.json",
        "external_data_files": ["models/DanbooruTagQuery_b16_448x448/tag_category.json"],
        "size_bytes": 387_406_778,
        "sha256": "aef21a2a04605ba1b059e6a14471dbc6fec7589753afb92f352336ef60caa987",
        "tags_sha256": "00959521d85ff61574d6cd35ac909dc67cf68cb65ba6267cf27ff64785ee5935",
        "external_data_pins": {
            "models/DanbooruTagQuery_b16_448x448/tag_category.json": {
                "size_bytes": 246_458,
                "sha256": "32490933a3054325a6c9d941123fc5ace3fe1f535826756083ce201ef243b396",
            },
        },
        # Working memory per picture. The tag-query head attends 11,424
        # queries to every image patch. Measured 2026-10-25: 653 MB on CPU
        # (batch 1 vs 4; SwinV2 ~110 MB); on the GPU B/16 fit one picture but
        # not two under a 1.5 GB arena, so up to ~1.1 GB. Batches are sized
        # from this and the free memory (hardware_monitor.memory_bound_batch),
        # and the CUDA session gets a hard memory limit
        # (gpu_headroom.tagger_cuda_options), not the 448 px WD caps.
        "activation_mb_per_image": 1100,
        "runtime_safety_tier": "balanced",
        "metadata_format": "dtq_json",
        "input_layout": "nchw",
        "input_normalization": "imagenet",
        "resize_mode": "letterbox",
        # Official preprocessing resizes with BILINEAR; the default BICUBIC
        # letterbox changed 7% of tags (Jaccard 0.933 on 60 real images).
        "resize_resample": "bilinear",
        "pad_color": [0, 0, 0],
        "image_size": 448,
        "output_index": 0,
        "output_activation": "sigmoid",
        # Measured on 240 of the owner's own pictures against their prompts
        # (2026-10-25): at 0.35 it gives about as many tags as SwinV2 at its
        # default (median 36 vs 37). Character recall is flat from 0.20 to
        # 0.70 while precision rises, so characters sit higher. Series tags
        # stay at the general threshold: Mass Tag and single-picture tagging
        # pass no separate series threshold (it follows the general one), and
        # 0.35 found 80 of 116 prompt series. The model card's 0.20 is its
        # best macro-F1 on danbooru labels; here it gave 48 tags per picture.
        "default_threshold": 0.35,
        "default_character_threshold": 0.60,
        "default_copyright_threshold": 0.35,
        "default_max_tags_per_image": 60,
        "supports_rating": False,
        "rating_fallback_mode": "derive_from_tags",
    },
    "danbooru-tag-query-l16": {
        "writer_family": "danbooru_tag_query",
        "repo_id": "realphongha/danbooru-tag-query",
        "revision": "d2f8da27a23db4adf95c3e663af183b92784ad3e",
        "model_file": "models/DanbooruTagQuery_l16_448x448/model.onnx",
        "tags_file": "models/DanbooruTagQuery_l16_448x448/tag_to_id.json",
        "external_data_files": ["models/DanbooruTagQuery_l16_448x448/tag_category.json"],
        "size_bytes": 1_276_459_645,
        "sha256": "728ba1d2d8838c03b6e868b4d769c9de01f8ec76433748ed29962983c4dc3652",
        "tags_sha256": "00959521d85ff61574d6cd35ac909dc67cf68cb65ba6267cf27ff64785ee5935",
        "external_data_pins": {
            "models/DanbooruTagQuery_l16_448x448/tag_category.json": {
                "size_bytes": 246_458,
                "sha256": "32490933a3054325a6c9d941123fc5ace3fe1f535826756083ce201ef243b396",
            },
        },
        # Working memory per picture. Measured 2026-10-25: 600 MB on CPU
        # (batch 1 vs 4). The GPU figure is not measured (the PC crashed during
        # that test); the head has 16 attention heads to B/16's 12, so B/16's
        # ~1.1 GB GPU bound is scaled to 1400 MB. Batches are sized from this,
        # the weights and the free memory, and the CUDA session gets a hard
        # memory limit, so a low estimate only costs a halved batch.
        "activation_mb_per_image": 1400,
        "runtime_safety_tier": "heavy",
        "metadata_format": "dtq_json",
        "input_layout": "nchw",
        "input_normalization": "imagenet",
        "resize_mode": "letterbox",
        # Official preprocessing resizes with BILINEAR; the default BICUBIC
        # letterbox changed 7% of tags (Jaccard 0.933 on 60 real images).
        "resize_resample": "bilinear",
        "pad_color": [0, 0, 0],
        "image_size": 448,
        "output_index": 0,
        "output_activation": "sigmoid",
        # Same measurement as B/16: at 0.35 a median of 35 tags per picture
        # (EVA02 at its 0.35 default: 46) with better prompt precision.
        "default_threshold": 0.35,
        "default_character_threshold": 0.60,
        "default_copyright_threshold": 0.35,
        "default_max_tags_per_image": 60,
        "supports_rating": False,
        "rating_fallback_mode": "derive_from_tags",
    },
    "toriigate-0.5": {
        "repo_id": "Minthy/ToriiGate-0.5",
        # ToriiGate downloads via snapshot_download in toriigate_tagger.py
        # rather than the shared tagger download path, so the constant
        # TORIIGATE_COMMIT_HASH reads this value back instead of duplicating
        # it. Deliberately NOT the upstream head: trust_remote_code=True means
        # the repo can execute code on load, so the pin is a reviewed commit.
        "revision": "667e771497abcfa38637e1d308cb495beb68d803",
        "model_file": "config.json",
        "tags_file": "",
        "runtime_backend": "toriigate",
        "runtime_safety_tier": "vlm",
        # Owner decision (2026-07-06): ToriiGate is a captioner, not a
        # tagger. As a gallery tagger it produced 5-7 tags/image with
        # non-danbooru words ("buttocks") and invented anatomy — measured
        # unusable. It stays registered here for model download/prepare and
        # for Smart Tag's natural-language stage, but /api/tag rejects it
        # and the gallery tagger dropdown hides it.
        "captioner_only": True,
        # Hardware floors are calibrated to the actual ToriiGate-0.5
        # checkpoint (Qwen3.5-VL, ~9.6 GB BF16 weights, image capped to
        # 1 MP via TORIIGATE_MAX_IMAGE_PIXELS).
        #
        # Empirical measurement on RTX 3090 (24 GB): peak GPU memory
        # consumption hit 22.7 GB during a real inference (model weights
        # 9.6 GB + PyTorch caching allocator + KV cache + activations).
        # That puts the realistic floor at ~16 GB total VRAM and ~14 GB
        # free VRAM - 12 GB cards (3060, 4070) WILL OOM and must be
        # rejected, but 16 GB cards (4060 Ti 16 GB, A4000) and above
        # work after closing other GPU apps.
        #
        # Host RAM peak during load: ~3-5 GB (transformers uses
        # low_cpu_mem_usage=True which streams safetensors directly to
        # the GPU). The previous 48 GB / 12 GB-free numbers blocked any
        # 32 GB workstation - including the user's 32 GB / RTX 3090
        # setup that successfully tagged a real image at this revision.
        # Those numbers were never re-tuned for ToriiGate's BF16 + GPU
        # streaming loader.
        #
        # CPU mode peak: ~19.3 GB FP32 weights + ~3-5 GB working set =
        # ~24 GB. Keep a safety margin to 32 GB total / 20 GB free so
        # the OS and other apps don't get evicted to swap.
        "minimum_total_ram_gb": 16,
        "minimum_available_ram_gb": 4,
        "minimum_gpu_vram_mb": 16384,
        "minimum_gpu_available_vram_mb": 14000,
        "minimum_cpu_total_ram_gb": 32,
        "minimum_cpu_available_ram_gb": 20,
        "default_threshold": 1.0,
        "default_character_threshold": 1.0,
        "default_copyright_threshold": 1.0,
        "default_max_tags_per_image": 120,
        "supports_rating": True,
    },
    "oppai-oracle-v1.1": {
        # OppaiOracle is a from-scratch ViT (~247M params) anime tagger by
        # Grio43 with a 19,294-tag general-only vocabulary. The V1.1 ONNX
        # bundle lives in the V1.1_onnx/ subfolder of the HF repo and ships
        # two ONNX inputs (pixel_values + padding_mask) instead of the
        # WD14-style single input, so we route it through a dedicated
        # OppaiOracleTagger class via runtime_backend = "oppai-oracle".
        "repo_id": "Grio43/OppaiOracle",
        "revision": "96992fa30568c386e9fe7c8a1a68f798a3202c09",
        "repo_subfolder": "V1.1_onnx",
        "model_file": "model.onnx",
        "tags_file": "selected_tags.csv",
        "extra_files": ["preprocessing.json", "pr_thresholds.json", "config.json"],
        "runtime_backend": "oppai-oracle",
        "runtime_safety_tier": "heavy",
        "input_layout": "nchw",
        "input_normalization": "minus_one_to_one",
        "resize_mode": "letterbox",
        "pad_color": [114, 114, 114],
        "image_size": 448,
        # Output is already sigmoid'd inside the graph, so we read it as a
        # probability vector. Indices 0/1 are <PAD>/<UNK> and the last 4
        # entries are the rating:* tags. The tagger handles both quirks.
        "output_activation": "identity",
        "supports_rating": True,
        # 0.7927 is the model's published P=R global threshold (precision ==
        # recall == 0.699 on the held-out 296k val split). At this operating
        # point the model emits ~35-50 tags per image which matches our
        # smoke-test density on real anime images.
        "default_threshold": 0.7927,
        "default_copyright_threshold": 0.7927,
        "default_max_tags_per_image": 60,
        # OppaiOracle's vocabulary is general-only — there is no dedicated
        # character category. Setting the character threshold to 1.0 keeps
        # the existing tagging service shape working without forcing
        # character-tag splits that the model cannot supply.
        "default_character_threshold": 1.0,
    },
    "cl-tagger-v2": {
        "writer_family": "cl_tagger_v2",
        "repo_id": "cella110n/cl_tagger_v2",
        "revision": "b57909b8e9c63f71e208a26473e7aabdf45ed6b6",
        "model_file": "v2_00/model.onnx",
        "tags_file": "v2_00/model_vocabulary.json",
        "external_data_files": [
            "v2_00/model.onnx.data",
            "v2_00/model_metadata.json",
            "v2_00/model_tag_metrics.npz",
        ],
        "runtime_backend": "cl-tagger-v2",
        "runtime_safety_tier": "heavy",
        "metadata_format": "cl_tagger_v2",
        "input_layout": "nchw",
        "input_normalization": "minus_one_to_one",
        "resize_mode": "stretch",
        "image_size": 384,
        "output_activation": "sigmoid",
        "default_threshold": 0.55,
        "default_character_threshold": 0.55,
        "default_copyright_threshold": 0.55,
        "default_max_tags_per_image": 80,
        "supports_rating": True,
        "gated_download": True,
        "official_download_only": True,
    },
}
