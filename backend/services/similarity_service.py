"""
Similarity service for SD Image Sorter.

Handles business logic for image embedding, similarity search, and duplicate detection.
"""
import io
from typing import Callable, List, Optional

from fastapi import HTTPException, UploadFile, BackgroundTasks
from starlette.concurrency import run_in_threadpool

import database as db
import siglip2
from PIL import Image, UnidentifiedImageError
from services import sight
from services.sight_index import get_sight_index
from utils.source_paths import resolve_existing_indexed_image_path
from ai_runtime_guard import AiRuntimeBusyError
from library_context import current_library_sql, get_current_library_id
from model_health import get_model_health
from similarity import (
    SimilarityEmbeddingMissingError,
    SimilarityImageNotFoundError,
    SimilarityInsufficientEmbeddingsError,
    SimilarityInvalidImageError,
    SimilarityDuplicateSearchTooLargeError,
    SimilaritySearchWindowTooLargeError,
    bytes_to_embedding,
    cosine_similarity,
    embed_image_pil,
    ensure_clip_model_ready,
    get_similarity_index,
)


class SimilarityService:
    """Service for image similarity search and duplicate detection."""

    def embed_images(
        self,
        background_tasks: BackgroundTasks,
        image_ids: Optional[List[int]] = None,
    ) -> dict:
        """
        Start embedding images in the background.

        Generates CLIP embeddings for images to enable similarity search
        and duplicate detection. Without image_ids: the pictures of the open
        library that wait, the ones the page has just counted.
        """
        index = get_similarity_index(db)
        progress = index.get_progress()
        if progress["running"]:
            return {
                "status": "already_running",
                "progress": progress,
            }

        try:
            ensure_clip_model_ready()
        except AiRuntimeBusyError:
            # CLIP is not unavailable, it is queued behind another AI job.
            # main.py maps this to a 409 naming the blocker; 503 would read as
            # "the model is broken" and send the user to the Model Center.
            raise
        except Exception as exc:
            raise HTTPException(status_code=503, detail=str(exc)) from exc

        if image_ids:
            background_tasks.add_task(index.embed_batch, image_ids)
        else:
            background_tasks.add_task(index.embed_batch, None, get_current_library_id())

        return {"status": "started", "message": "Embedding started in background"}

    def get_embed_progress(self) -> dict:
        """Get current embedding progress."""
        index = get_similarity_index(db)
        return index.get_progress()

    def cancel_embedding(self) -> bool:
        index = get_similarity_index(db)
        return index.request_cancel()

    def _resolve_scope_ids(self, collection_id: Optional[int], scope: Optional[str] = None) -> Optional[set]:
        """Resolve a collection scope into a set of allowed image ids.

        Returns ``None`` when no scope is requested (whole-library search, the
        default). Returns a (possibly empty) set of source image ids when a
        collection is requested. An empty set means "scope exists but has no
        members" — callers short-circuit to an empty result without touching the
        index.
        """
        if scope not in (None, "current_session", "library"):
            raise HTTPException(status_code=400, detail="scope must be current_session or library")
        session_ids = set(db.get_gallery_session_image_ids()) if scope == "current_session" else None
        collection_ids = (
            set(db.get_collection_image_ids(collection_id))
            if collection_id and collection_id > 0
            else None
        )
        if session_ids is None:
            return collection_ids
        if collection_ids is None:
            return session_ids
        return session_ids & collection_ids

    @staticmethod
    def _empty_search_result(image_id: Optional[int], limit: int, offset: int) -> dict:
        """Build a well-formed empty search envelope for an empty scope."""
        page_limit = max(1, int(limit))
        page_offset = max(0, int(offset))
        result = {
            "results": [],
            "count": 0,
            "total": 0,
            "has_more": False,
            "offset": page_offset,
            "limit": page_limit,
        }
        if image_id is not None:
            result["query_image_id"] = image_id
        return result

    def search_similar(
        self,
        image_id: int,
        limit: int = 100,
        threshold: float = 0.5,
        offset: int = 0,
        collection_id: Optional[int] = None,
        scope: Optional[str] = None,
    ) -> dict:
        """
        Find images similar to a given image ID.

        Uses pre-computed CLIP embeddings to find visually and semantically
        similar images. When ``collection_id`` is provided, results are scoped to
        that collection's members (e.g. Favorites); ``None`` searches the whole
        library.
        """
        allowed_ids = self._resolve_scope_ids(collection_id, scope)
        if allowed_ids is not None and not allowed_ids:
            return self._empty_search_result(image_id, limit, offset)

        looked = self._by_looking(image_id, threshold, limit, offset, allowed_ids)
        if looked is not None:
            return looked

        index = get_similarity_index(db)
        try:
            result = index.search_by_id(
                image_id,
                limit=limit,
                threshold=threshold,
                offset=offset,
                allowed_ids=allowed_ids,
            )
        except SimilarityImageNotFoundError as exc:
            raise HTTPException(status_code=404, detail=str(exc)) from exc
        except SimilarityEmbeddingMissingError as exc:
            raise HTTPException(status_code=409, detail=str(exc)) from exc
        except SimilaritySearchWindowTooLargeError as exc:
            raise HTTPException(status_code=413, detail=str(exc)) from exc
        return {
            "query_image_id": image_id,
            "results": result["results"],
            "count": len(result["results"]),
            "total": result["total"],
            "has_more": result["has_more"],
            "offset": result["offset"],
            "limit": result["limit"],
        }

    def _by_looking(
        self,
        image_id: int,
        threshold: float,
        limit: int,
        offset: int,
        allowed_ids: Optional[set],
    ) -> Optional[dict]:
        """The answer of the model that looks at the pictures (``services.sight``), or None.

        It needs no similarity index. The index answers instead while it holds
        this picture and more of the library than that model has seen.
        """
        if not siglip2.is_installed():
            return None
        indexed = self._pictures_indexed(image_id)
        if indexed > sight.pictures_seen(image_id):
            return None
        looking = get_sight_index().status()
        if looking["waiting"]:
            get_sight_index().start()
        found = sight.alike(image_id)
        if found is None:
            return None
        return {
            "query_image_id": image_id,
            **self._looked_page(found, threshold, limit, offset, allowed_ids),
            # Pictures it has not seen yet, which can therefore not be among the results.
            "waiting": looking["waiting"],
        }

    def _from_outside(
        self,
        find: Callable[[], Optional[tuple]],
        threshold: float,
        limit: int,
        offset: int,
        allowed_ids: Optional[set],
    ) -> Optional[dict]:
        """The same for words or a picture that is not in the library; None when the index answers.

        ``find`` asks ``services.sight``. Both searches of the program that go by
        what a picture shows (this one and the closest pictures under the Gallery's
        search) then know the same pictures.
        """
        if not siglip2.is_installed():
            return None
        if self._pictures_indexed() > sight.pictures_seen() and self._is_clip_there():
            return None
        looking = get_sight_index().status()
        if looking["waiting"]:
            get_sight_index().start()
        found = find()
        if found is None and sight.pictures_seen():
            return None  # no words, or the model failed: the index may still know
        page = (
            self._empty_search_result(None, limit, offset)
            if found is None
            else self._looked_page(found, threshold, limit, offset, allowed_ids)
        )
        return {**page, "waiting": looking["waiting"]}

    @staticmethod
    def _is_clip_there() -> bool:
        clip = get_model_health()["clip"]
        return bool(clip.get("available") or clip.get("runtime_loaded"))

    @staticmethod
    def _looked_page(found: tuple, threshold: float, limit: int, offset: int, allowed_ids: Optional[set]) -> dict:
        """One page of (picture ids, likeness), the best first, as the similarity index gives it."""
        likeness = {
            int(other): float(value)
            for other, value in zip(*found)
            if value >= threshold and (allowed_ids is None or int(other) in allowed_ids)
        }
        page_offset, page_limit = max(0, int(offset)), max(1, int(limit))
        page = list(likeness)[page_offset : page_offset + page_limit]
        with db.get_db() as conn:
            rows = {
                row["id"]: row
                for row in conn.execute(
                    f"SELECT id, path, filename FROM images WHERE id IN ({','.join('?' * len(page))})",
                    page,
                )
            }
        results = [
            {
                "id": other,
                "path": rows[other]["path"],
                "filename": rows[other]["filename"],
                "similarity": round(likeness[other], 4),
            }
            for other in page
            if other in rows
        ]
        return {
            "results": results,
            "count": len(results),
            "total": len(likeness),
            "has_more": page_offset + len(page) < len(likeness),
            "offset": page_offset,
            "limit": page_limit,
        }

    @staticmethod
    def _pictures_indexed(image_id: Optional[int] = None) -> int:
        """How many pictures of the open library the similarity index holds; 0 when ``image_id`` is given and not among them."""
        lib_sql, lib_params = current_library_sql()
        with db.get_db() as conn:
            if image_id is not None and conn.execute(
                "SELECT 1 FROM images WHERE id = ? AND embedding IS NOT NULL", (image_id,)
            ).fetchone() is None:
                return 0
            return conn.execute(
                f"SELECT COUNT(*) FROM images WHERE embedding IS NOT NULL AND {lib_sql}", lib_params
            ).fetchone()[0]

    @staticmethod
    def _query_embedding(image_id: int, row) -> "object":
        """The stored vector, or one computed on the spot for an image not indexed yet.

        Nothing is written back: indexing stays the Similar tab's job, but a
        single "find similar" no longer sends the user there first.
        """
        if row["embedding"] is not None:
            return bytes_to_embedding(row["embedding"])
        source = resolve_existing_indexed_image_path(row["path"] or "", backend_file=__file__)
        if not source:
            raise HTTPException(status_code=404, detail=f"Image {image_id} file is missing")
        clip = get_model_health()["clip"]
        if not (clip.get("available") or clip.get("runtime_loaded")):
            # Never start the ~580 MB CLIP download inside a search request;
            # installing asks first and shows progress (Model Center / Similar).
            raise HTTPException(
                status_code=503,
                detail=(
                    f"Image {image_id} is not in the similarity index and CLIP is not installed yet. "
                    "Install CLIP in Model Center, or build the similarity index."
                ),
            )
        with Image.open(source) as src:
            src.load()
            pixels = src.convert("RGB")
        embedding = embed_image_pil(pixels)
        if embedding is None:
            raise HTTPException(status_code=503, detail="CLIP could not read this image")
        return embedding

    def compare_pair(self, id_a: int, id_b: int) -> dict:
        """Compute the CLIP cosine similarity between two stored images.

        Read-only. Raises 404 if either image is missing; an image that is not
        indexed yet is embedded on the spot. Backs the two-image compare UI.
        """
        rows: dict = {}
        with db.get_db() as conn:
            cursor = conn.execute(
                "SELECT id, embedding, filename, path FROM images WHERE id IN (?, ?)",
                (id_a, id_b),
            )
            for row in cursor.fetchall():
                rows[int(row["id"])] = row
        for image_id in (id_a, id_b):
            if image_id not in rows:
                raise HTTPException(status_code=404, detail=f"Image {image_id} not found")
        emb_a = self._query_embedding(id_a, rows[id_a])
        emb_b = self._query_embedding(id_b, rows[id_b])
        return {
            "id_a": id_a,
            "id_b": id_b,
            "similarity": round(float(cosine_similarity(emb_a, emb_b)), 4),
            "filename_a": rows[id_a]["filename"] or "",
            "filename_b": rows[id_b]["filename"] or "",
        }

    def find_near(
        self,
        image_id: int,
        limit: int = 24,
        collection_id: Optional[int] = None,
        scope: Optional[str] = None,
    ) -> dict:
        """Return the top-K nearest images to ``image_id`` (no threshold).

        Wraps the ANN-accelerated ``top_k_similar`` for a one-click
        "near-duplicates / most-similar" action. Scoped to a collection when
        ``collection_id`` is given.
        """
        allowed_ids = self._resolve_scope_ids(collection_id, scope)
        if allowed_ids is not None and not allowed_ids:
            return {"query_image_id": image_id, "results": [], "count": 0}
        with db.get_db() as conn:
            row = conn.execute(
                "SELECT embedding, path FROM images WHERE id = ?", (image_id,)
            ).fetchone()
        if row is None:
            raise HTTPException(status_code=404, detail=f"Image {image_id} not found")
        looked = self._by_looking(image_id, -1.0, limit, 0, allowed_ids)
        if looked is not None:
            return {name: looked[name] for name in ("query_image_id", "results", "count", "waiting")}
        index = get_similarity_index(db)
        query_emb = self._query_embedding(image_id, row)
        results = index.top_k_similar(
            query_emb, max(1, int(limit)), exclude_id=image_id, allowed_ids=allowed_ids
        )
        return {
            "query_image_id": image_id,
            "results": results,
            "count": len(results),
        }

    async def search_by_upload(
        self,
        file: UploadFile,
        limit: int = 100,
        threshold: float = 0.5,
        offset: int = 0,
        collection_id: Optional[int] = None,
        scope: Optional[str] = None,
    ) -> dict:
        """
        Find images similar to an uploaded image.

        Generates an embedding for the uploaded image and searches
        the database for visually/semantically similar images. When
        ``collection_id`` is provided, results are scoped to that collection's
        members (e.g. Favorites); ``None`` searches the whole library.
        """
        MAX_UPLOAD_SIZE = 50 * 1024 * 1024  # 50 MB
        image_data = bytearray()
        while True:
            chunk = await file.read(1024 * 1024)
            if not chunk:
                break
            image_data.extend(chunk)
            if len(image_data) > MAX_UPLOAD_SIZE:
                raise HTTPException(status_code=413, detail="File too large (max 50MB)")
        if not image_data:
            raise HTTPException(status_code=400, detail="Empty file uploaded")

        allowed_ids = self._resolve_scope_ids(collection_id, scope)
        if allowed_ids is not None and not allowed_ids:
            await file.close()
            return self._empty_search_result(None, limit, offset)

        def find():
            return sight.alike_outside(self._open_upload(bytes(image_data)))

        index = get_similarity_index(db)
        try:
            looked = await run_in_threadpool(self._from_outside, find, threshold, limit, offset, allowed_ids)
            if looked is not None:
                return looked
            result = await run_in_threadpool(
                index.search_by_upload,
                bytes(image_data),
                limit,
                threshold,
                offset,
                allowed_ids,
            )
        except SimilarityInvalidImageError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        except SimilaritySearchWindowTooLargeError as exc:
            raise HTTPException(status_code=413, detail=str(exc)) from exc
        finally:
            await file.close()
        return {
            "results": result["results"],
            "count": len(result["results"]),
            "total": result["total"],
            "has_more": result["has_more"],
            "offset": result["offset"],
            "limit": result["limit"],
        }

    @staticmethod
    def _open_upload(image_data: bytes) -> Image.Image:
        try:
            with Image.open(io.BytesIO(image_data)) as picture:
                return picture.convert("RGB")
        except (UnidentifiedImageError, OSError) as exc:
            raise SimilarityInvalidImageError() from exc

    async def search_by_text(
        self,
        query: str,
        limit: int = 100,
        threshold: float = 0.0,
        offset: int = 0,
        collection_id: Optional[int] = None,
        scope: Optional[str] = None,
    ) -> dict:
        """Pictures that show what ``query`` says (same scope and pages as the
        upload search). The model that looks at the pictures answers when it can;
        else the stored CLIP embeddings do, and RuntimeError from a text tower
        that is not downloaded yet maps to 503 so the UI can explain."""
        allowed_ids = self._resolve_scope_ids(collection_id, scope)
        if allowed_ids is not None and not allowed_ids:
            return self._empty_search_result(None, limit, offset)

        # No threshold: every picture, however little it fits (its likeness to words can be below 0).
        looked = await run_in_threadpool(
            self._from_outside,
            lambda: sight.fitting(query),
            threshold if threshold > 0 else -1.0,
            limit,
            offset,
            allowed_ids,
        )
        if looked is not None:
            return {
                "query": query,
                **looked,
                # It reads every language.
                "text_model": "siglip2",
                "needs_multilingual": False,
                "multilingual_download_mb": 0,
            }

        index = get_similarity_index(db)
        try:
            result = await run_in_threadpool(
                index.search_by_text,
                query,
                limit,
                threshold,
                offset,
                allowed_ids,
            )
        except RuntimeError as exc:
            raise HTTPException(status_code=503, detail=str(exc)) from exc
        import clip_multilingual

        other_script = clip_multilingual.needs_multilingual(query)
        multilingual_ready = clip_multilingual.is_installed()
        return {
            "query": query,
            "results": result["results"],
            "count": len(result["results"]),
            "total": result["total"],
            "has_more": result["has_more"],
            "offset": result["offset"],
            "limit": result["limit"],
            # A query the English text model cannot read, answered without the
            # multilingual one: the results are not about the query.
            "text_model": "multilingual" if other_script and multilingual_ready else "english",
            "needs_multilingual": other_script and not multilingual_ready,
            "multilingual_download_mb": round(clip_multilingual.download_bytes() / (1024 * 1024)),
        }

    def find_duplicates(
        self,
        threshold: float = 0.95,
        limit: int = 500,
        offset: int = 0,
    ) -> dict:
        """
        Find near-duplicate image pairs above similarity threshold.

        Performs an all-to-all comparison of embedded images to find
        visually similar pairs.
        """
        index = get_similarity_index(db)
        try:
            result = index.find_duplicates(threshold=threshold, limit=limit, offset=offset)
        except SimilarityInsufficientEmbeddingsError as exc:
            return {
                "duplicates": [],
                "count": 0,
                "total": 0,
                "has_more": False,
                "offset": offset,
                "limit": limit,
                "threshold": threshold,
                "reason": "insufficient_embeddings",
                "embedded_count": exc.embedded_count,
                "minimum_required": exc.minimum_required,
            }
        except SimilarityDuplicateSearchTooLargeError as exc:
            return {
                "duplicates": [],
                "count": 0,
                "total": 0,
                "has_more": False,
                "offset": offset,
                "limit": limit,
                "threshold": threshold,
                "reason": "too_many_embeddings",
                "embedded_count": exc.embedded_count,
                "max_embeddings": exc.max_embeddings,
            }
        return {
            "duplicates": result["duplicates"],
            "count": len(result["duplicates"]),
            "total": result["total"],
            "has_more": result["has_more"],
            "offset": result["offset"],
            "limit": result["limit"],
            "threshold": result["threshold"],
        }

    def get_stats(self) -> dict:
        """Get statistics about embeddings."""
        lib_sql, lib_params = current_library_sql()
        with db.get_db() as conn:
            cursor = conn.cursor()
            cursor.execute(
                f"SELECT COUNT(*) FROM images WHERE COALESCE(is_readable, 1) = 1 AND {lib_sql}",
                lib_params,
            )
            total = cursor.fetchone()[0]
            cursor.execute(
                "SELECT COUNT(*) FROM images "
                f"WHERE embedding IS NOT NULL AND COALESCE(is_readable, 1) = 1 AND {lib_sql}",
                lib_params,
            )
            embedded = cursor.fetchone()[0]
            cursor.execute(
                f"SELECT COUNT(*) FROM images WHERE COALESCE(is_readable, 1) = 0 AND {lib_sql}",
                lib_params,
            )
            unreadable = cursor.fetchone()[0]
        return {
            "total_images": total,
            "embedded_images": embedded,
            "embedded_count": embedded,
            "pending": total - embedded,
            "pending_count": total - embedded,
            "unreadable_count": unreadable,
            "coverage": round(embedded / total * 100, 1) if total > 0 else 0,
            # Pictures like a given one are found without the index too.
            "finds_by_looking": siglip2.is_installed(),
        }

    def get_model_status(self) -> dict:
        """Expose the local CLIP model readiness for the frontend."""
        clip = get_model_health()["clip"]
        runtime_loaded = clip.get("runtime_loaded", False)
        effective_available = clip["available"] or runtime_loaded
        # message_key mirrors model_service's CLIP card branches so the
        # Similar view can localize instead of echoing backend English.
        if runtime_loaded and not clip["available"]:
            message_key = "models.clip.loaded"
        elif clip["available"]:
            message_key = "models.clip.ready"
        elif clip["model_path"]:
            message_key = "models.clip.missingRuntime"
        else:
            message_key = "models.clip.missingModel"
        return {
            "status": "ok",
            **clip,
            "available": effective_available,
            "message": clip["message"] if not runtime_loaded or clip["available"] else "CLIP model is loaded and ready.",
            "message_key": message_key,
        }
