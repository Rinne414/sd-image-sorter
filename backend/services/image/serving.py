"""File/thumbnail serving, metadata re-parse and edited-metadata save,
folder opening, Reader upload parsing, and thumbnail-cache admin.

Methods moved verbatim from services/image_service.py (decomposition 2026-07)
except the lines listed in the split manifest: the two indexed-path healing
calls pass the facade’s _BACKEND_FILE (utils/source_paths derives
backend_root from dirname(dirname(backend_file)); this mixin’s own
__file__ is one level too deep — the trap the
test_backend_file_argument_resolves_to_the_backend_root pin locks). The
bare-import seams (resolve_existing_indexed_image_path,
reparse_image_metadata, save_and_reconcile_checked, verify_image_readable,
parse_image, get_thumbnail_async) resolve through the facade so module-object
monkeypatches on services.image_service keep landing.
"""

import logging
import os
import subprocess
import uuid
from datetime import datetime, timezone
from email.utils import format_datetime
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional, Sequence, Tuple

from fastapi import HTTPException, UploadFile
from fastapi.responses import FileResponse, Response
from PIL import Image, UnidentifiedImageError
from starlette.concurrency import run_in_threadpool

from config import is_video_path
from services.video_tools import VideoToolsMissing

import database as db
from services.image_metadata_writer import (
    JPEG_LIMITATION_WARNING,
    OLD_PROMPT_STILL_READ_WARNING,
    PRESERVED_GENERATION_RECORD_WARNING,
    WEBP_LIMITATION_WARNING,
    build_exif_bytes,
    build_pnginfo,
    build_sd_parameters_text,
    collect_frames_for_save,
    dropped_parameter_settings_warning,
    exif_user_comment,
    harvest_source_text_chunks,
    has_generation_record,
    edited_field_names,
    normalize_edited_metadata,
    restore_file_atomically,
    uncarried_chunk_warning,
    warning_codes_for,
    write_image_atomically,
)
from services import edited_originals
from services.hidden_prompt import hidden_text_chunks, without_hidden_prompt
from services.image_metadata_records import (
    build_nai_pnginfo,
    edited_user_comment,
    keep_unshown_parameter_settings,
    with_unchanged_fields,
    nai_comment_record,
)
from thumbnail_cache import (
    generate_placeholder_thumbnail,
    clear_cache as clear_thumbnail_cache,
    cleanup_old_cache,
    enforce_cache_size_limit,
    get_cache_stats,
    SUPPORTED_SIZES,
)
from utils.path_validation import (
    ALLOWED_IMAGE_EXTENSIONS,
    PathValidationError,
    validate_file_path,
    validate_image_output_path,
)
from utils.reported_cause import describe_readability_failure

# The Reader's default place for an edited copy of a picture that has no folder
# of its own (dropped or pasted): ``<save folder>/reader``. The frontend fills
# the path field with it (image-reader/metadata-editor.js).
READER_OUTPUT_SUBFOLDER = "reader"


def ensure_reader_output_folder(output_path: str) -> None:
    """Create the program's own Reader save folder when a save targets it.

    Output validation refuses a path whose folder does not exist. That is right
    for a folder the user typed, but the default one is the program's to make:
    saving needs no setup. Any other folder is left to the validation.
    """
    import config

    try:
        requested_parent = Path(str(output_path)).expanduser().parent.resolve()
        default_folder = (config.output_root() / READER_OUTPUT_SUBFOLDER).resolve()
    except (OSError, ValueError):
        return
    if requested_parent == default_folder:
        default_folder.mkdir(parents=True, exist_ok=True)

# NOTE(decomposition): keep the historical logger channel so log routing and
# output stay byte-identical after the package split.
logger = logging.getLogger("services.image_service")


def _svc():
    """Resolve facade-owned seams/constants through services.image_service at call time.

    Tests patch module attributes on the facade; a ``from`` import here would
    freeze an independent binding those patches silently miss. The lazy import avoids a facade<->mixin load cycle.
    """
    import services.image_service as image_service

    return image_service


def resolve_existing_indexed_image_path(*args, **kwargs):
    """Facade-seam proxy (the pin suite patches services.image_service.resolve_existing_indexed_image_path)."""
    return _svc().resolve_existing_indexed_image_path(*args, **kwargs)


def reparse_image_metadata(*args, **kwargs):
    """Facade-seam proxy (latent seam)."""
    return _svc().reparse_image_metadata(*args, **kwargs)


def save_and_reconcile_checked(*args, **kwargs):
    """Facade-seam proxy (latent seam)."""
    return _svc().save_and_reconcile_checked(*args, **kwargs)


def verify_image_readable(*args, **kwargs):
    """Facade-seam proxy (latent seam)."""
    return _svc().verify_image_readable(*args, **kwargs)


def parse_image(*args, **kwargs):
    """Facade-seam proxy (latent seam)."""
    return _svc().parse_image(*args, **kwargs)


def get_thumbnail_async(*args, **kwargs):
    """Facade-seam proxy (latent seam; returns the facade coroutine, awaited at the call site)."""
    return _svc().get_thumbnail_async(*args, **kwargs)


def _prompt_in(path: str) -> str:
    """The prompt a file tells; a file that cannot be read tells none."""
    try:
        return str(parse_image(path).get("prompt") or "").strip()
    except Exception:  # noqa: BLE001 - only a check: the save has its own errors
        logger.debug("Could not read the prompt of the picture", exc_info=True)
        return ""


def _still_tells(old_prompt: str, path: str, edited_prompt: Any) -> bool:
    """Whether the saved file is read with the old prompt although it was changed."""
    wanted = str(edited_prompt or "").strip()
    return bool(old_prompt) and old_prompt != wanted and _prompt_in(path) == old_prompt


def _placeholder_response(size: int, label: str, reason: str) -> Response:
    """A no-cache placeholder thumbnail; ``reason`` tells the client why."""
    if label == "Video":
        from services.video_preview import video_placeholder_thumbnail

        body = video_placeholder_thumbnail(size)
    else:
        body = generate_placeholder_thumbnail(size, label=label)
    return Response(
        body,
        media_type="image/webp",
        headers={
            "Cache-Control": "no-cache",
            "X-Thumbnail-Cache": "MISS",
            "X-Thumbnail-Placeholder": reason,
        },
    )


def _cleanup_stale_reader_uploads(temp_dir: Path, ttl_seconds: int) -> None:
    """Best-effort cleanup for temporary Reader uploads kept for follow-up save actions."""
    try:
        temp_dir.mkdir(parents=True, exist_ok=True)
        cutoff = datetime.now(timezone.utc).timestamp() - ttl_seconds
        for candidate in temp_dir.iterdir():
            try:
                if candidate.is_file() and candidate.stat().st_mtime < cutoff:
                    candidate.unlink()
            except OSError:
                continue
    except OSError:
        logger.debug("Failed to prepare Reader temp directory", exc_info=True)


def _allocate_reader_upload_path(temp_dir: Path, filename: str) -> Path:
    suffix = Path(filename or "").suffix.lower() or ".png"
    if suffix not in {".png", ".jpg", ".jpeg", ".webp", ".bmp", ".gif", ".tif", ".tiff"}:
        suffix = ".png"
    temp_dir.mkdir(parents=True, exist_ok=True)
    return temp_dir / f"{uuid.uuid4().hex}{suffix}"


class ServingMixin:
    """File/thumbnail serving and metadata-save slice of ImageService (assembled in services/image_service.py)."""

    def resolve_image_source_path(self, image_id: int, primary_path: str) -> str:
        """
        Resolve the best available image source path.

        Args:
            image_id: Image ID for error messages
            primary_path: Primary path from database

        Returns:
            Resolved absolute path to the image file

        Raises:
            HTTPException 404: Image file not found on disk
        """
        resolved_path = resolve_existing_indexed_image_path(primary_path, backend_file=_svc()._BACKEND_FILE)
        if resolved_path:
            return resolved_path

        raise HTTPException(status_code=404, detail="Image file not found on disk")

    def reparse_image(self, image_id: int) -> Dict[str, Any]:
        """
        Re-parse metadata for a single image and update the database.

        Args:
            image_id: The unique identifier of the image

        Returns:
            Updated image data

        Raises:
            HTTPException 404: Image not found
            HTTPException 500: Failed to parse metadata
        """
        image = db.get_image_by_id(image_id)
        if not image:
            raise HTTPException(status_code=404, detail="Image not found")

        source_path = self.resolve_image_source_path(image_id, image["path"])

        try:
            reparse_image_metadata(image_id, source_path)
        except Exception as exc:
            raise HTTPException(status_code=500, detail="Failed to reparse metadata") from exc

        return self.get_image_by_id(image_id)

    def save_image_with_edited_metadata(
        self,
        source_path: str,
        output_path: str,
        image_format: str,
        metadata: Optional[Dict[str, Any]],
        allow_overwrite: bool = False,
        quality: Optional[int] = None,
        unchanged: Sequence[str] = (),
    ) -> Dict[str, Any]:
        """Save a copy of an image with edited SD metadata; the file keeps its own words for the ``unchanged`` fields."""
        is_valid, error = validate_file_path(source_path, ALLOWED_IMAGE_EXTENSIONS)
        if not is_valid:
            raise PathValidationError(error or "Invalid source image path")

        source = Path(source_path).resolve()
        ensure_reader_output_folder(output_path)
        output = validate_image_output_path(output_path, allow_overwrite=allow_overwrite)

        normalized_output_format = output.extension.lstrip(".").lower()
        if normalized_output_format == "jpeg":
            normalized_output_format = "jpg"

        requested_format = str(image_format or normalized_output_format).strip().lower()
        if requested_format == "jpeg":
            requested_format = "jpg"
        if requested_format not in {"png", "webp", "jpg"}:
            raise ValueError("Unsupported output format")
        if requested_format != normalized_output_format:
            raise ValueError("Output path extension does not match the selected format")

        if quality is not None and (quality < 1 or quality > 100):
            raise ValueError("Quality must be between 1 and 100")

        normalized_metadata = normalize_edited_metadata(metadata)
        kept_fields = edited_field_names(unchanged)
        old_prompt = _prompt_in(str(source))
        warnings: List[str] = []

        pil_format = "PNG"
        if requested_format == "webp":
            pil_format = "WEBP"
            warnings.append(WEBP_LIMITATION_WARNING)
        elif requested_format == "jpg":
            pil_format = "JPEG"
            warnings.append(JPEG_LIMITATION_WARNING)

        def _write_edited_image(final_output_path: str, _overwrite_requested: bool) -> None:
            # Everything the write needs is detached from the source inside this
            # block, so the source handle is released before the publish below.
            # An in-place overwrite replaces the very file just read, and
            # os.replace needs FILE_SHARE_DELETE on every open handle — which
            # the Windows CRT does not grant.
            with Image.open(source) as image:
                source_format = image.format
                source_chunks = harvest_source_text_chunks(image)
                if not has_generation_record(source_chunks):
                    # The record is only in the pixels: from now on it is in the text.
                    source_chunks = {**hidden_text_chunks(image), **source_chunks}
                frames, save_kwargs = collect_frames_for_save(image, pil_format, warnings)
                # A copy hidden in the pixels would go on telling the old prompt.
                frames = [without_hidden_prompt(frame) for frame in frames]
                if "append_images" in save_kwargs:
                    save_kwargs["append_images"] = frames[1:]
                icc_profile = image.info.get("icc_profile")
                if icc_profile:
                    save_kwargs["icc_profile"] = icc_profile

                # Settings the editor does not show stay in the saved block.
                record_text = keep_unshown_parameter_settings(
                    build_sd_parameters_text(
                        with_unchanged_fields(normalized_metadata, kept_fields, source_chunks)
                    ),
                    source_chunks,
                )
                dropped_settings = dropped_parameter_settings_warning(source_chunks, record_text)
                if dropped_settings:
                    warnings.append(dropped_settings)

                nai_record = nai_comment_record(source_chunks) if pil_format == "PNG" else None
                if nai_record is not None:
                    # A NovelAI PNG takes the edit in its own record, with no
                    # A1111 block that would make it read back as WebUI.
                    save_kwargs["pnginfo"] = build_nai_pnginfo(
                        normalized_metadata, source_chunks, nai_record, warnings, kept_fields
                    )
                elif pil_format == "PNG":
                    save_kwargs["pnginfo"] = build_pnginfo(
                        normalized_metadata,
                        record_text,
                        source_chunks=source_chunks,
                        warnings=warnings,
                    )
                else:
                    user_comment, keeps_record = edited_user_comment(
                        exif_user_comment(image), normalized_metadata, record_text, kept_fields
                    )
                    if keeps_record:
                        warnings.append(
                            PRESERVED_GENERATION_RECORD_WARNING.format(keys="UserComment")
                        )
                    exif_bytes = build_exif_bytes(image, record_text, user_comment)
                    if exif_bytes:
                        save_kwargs["exif"] = exif_bytes
                    save_kwargs["quality"] = int(quality if quality is not None else (92 if pil_format == "JPEG" else 95))
                    uncarried = uncarried_chunk_warning(
                        source_chunks, pil_format, source_format=source_format
                    )
                    if uncarried:
                        warnings.append(uncarried)

            try:
                write_image_atomically(frames[0], final_output_path, pil_format, save_kwargs)
            finally:
                for frame in frames:
                    frame.close()

        undo_token = (
            edited_originals.keep(output.path)
            if allow_overwrite and output.path.is_file()
            else None
        )
        try:
            write_result = save_and_reconcile_checked(
                str(output.path),
                _write_edited_image,
                allow_overwrite=allow_overwrite,
                source_path=str(source),
                preserve_derived_state=(source == output.path),
                backend_file=_svc()._BACKEND_FILE,
            )
        except BaseException:
            edited_originals.drop(undo_token)
            raise
        warnings.extend(write_result.warnings)
        is_record_left = any(code["code"] == "record_preserved" for code in warning_codes_for(warnings))
        if not is_record_left and "prompt" not in kept_fields:
            if _still_tells(old_prompt, str(output.path), normalized_metadata.get("prompt")):
                warnings.append(OLD_PROMPT_STILL_READ_WARNING)

        return {
            "output_path": str(output.path),
            "format": requested_format,
            "warnings": warnings,
            "warning_codes": warning_codes_for(warnings),
            "undo_token": undo_token,
        }

    def undo_edited_metadata(self, undo_token: str) -> Dict[str, Any]:
        """Bring back the picture as it was before an edit in place, byte for byte.

        Raises:
            LookupError: the copy is gone (used already, too old, or the program was restarted)
        """
        kept = edited_originals.take(undo_token)
        if kept is None:
            raise LookupError("The picture before this edit is no longer kept")
        picture, copy = kept
        try:
            result = save_and_reconcile_checked(
                str(picture),
                lambda path, _overwrite: restore_file_atomically(copy, Path(path)),
                allow_overwrite=True,
                source_path=str(picture),
                preserve_derived_state=True,
                backend_file=_svc()._BACKEND_FILE,
            )
        except BaseException:
            edited_originals.put_back(undo_token, kept)
            raise
        copy.unlink(missing_ok=True)
        return {"output_path": str(picture), "warnings": result.warnings}

    def open_image_folder(
        self,
        image_id: int,
        *,
        platform: str,
        popen: Callable[[List[str]], Any] = subprocess.Popen,
    ) -> Dict[str, Any]:
        """Open the containing folder of an indexed image in the OS file explorer."""
        image = db.get_image_by_id(image_id)
        if not image:
            raise HTTPException(status_code=404, detail="Image not found")

        try:
            file_path = self.resolve_image_source_path(image_id, image.get("path", ""))
            normalized_path = os.path.normpath(file_path)

            if platform == "win32":
                popen(["explorer", "/select,", normalized_path])
            elif platform == "darwin":
                popen(["open", "-R", normalized_path])
            else:
                popen(["xdg-open", os.path.dirname(normalized_path)])

            return {"success": True, "path": normalized_path}
        except HTTPException:
            raise
        except Exception as exc:
            logger.error("Failed to open folder for image %s: %s", image_id, exc)
            raise HTTPException(
                status_code=500,
                detail=f"Failed to open folder: {exc}",
            ) from exc

    async def parse_uploaded_image(
        self,
        file: UploadFile,
        *,
        temp_dir: Path,
        temp_ttl_seconds: int,
        max_bytes: int,
        chunk_size: int,
    ) -> Dict[str, Any]:
        """Parse uploaded image metadata without persisting the image in the library DB."""
        if not file or not file.filename:
            raise HTTPException(status_code=400, detail="No file uploaded")

        tmp_path: Optional[Path] = None
        cleanup_tmp = True

        try:
            _cleanup_stale_reader_uploads(temp_dir, temp_ttl_seconds)
            tmp_path = _allocate_reader_upload_path(temp_dir, file.filename)

            with open(tmp_path, "wb") as tmp_handle:
                total_bytes = 0
                while True:
                    chunk = await file.read(chunk_size)
                    if not chunk:
                        break
                    total_bytes += len(chunk)
                    if total_bytes > max_bytes:
                        raise HTTPException(
                            status_code=413,
                            detail="Uploaded image is too large to parse (max 64MB)",
                        )
                    tmp_handle.write(chunk)

            readable, read_error = await run_in_threadpool(verify_image_readable, str(tmp_path))
            if not readable:
                raise HTTPException(
                    status_code=422,
                    detail=(
                        "Invalid or unreadable image file: "
                        f"{describe_readability_failure(read_error) if read_error else 'image decode failed'}"
                    ),
                )

            result = await run_in_threadpool(parse_image, str(tmp_path))
            if result.get("parse_error") or result.get("width", 0) <= 0 or result.get("height", 0) <= 0:
                raise HTTPException(
                    status_code=422,
                    detail=f"Failed to parse image metadata: {result.get('parse_error') or 'image metadata could not be read'}",
                )

            result["source_temp_path"] = str(tmp_path.resolve())
            cleanup_tmp = False
            return result
        except HTTPException:
            raise
        except Exception as exc:
            logger.error("Failed to parse uploaded image %s: %s", getattr(file, "filename", None), exc)
            raise HTTPException(
                status_code=500,
                detail=f"Failed to parse image metadata: {exc}",
            ) from exc
        finally:
            await file.close()
            if cleanup_tmp and tmp_path and os.path.exists(tmp_path):
                try:
                    os.unlink(tmp_path)
                except OSError as cleanup_exc:
                    logger.warning(
                        "Failed to remove temp upload file %s: %s",
                        tmp_path,
                        cleanup_exc,
                    )

    def get_image_file(self, image_id: int, known_etags: str = "") -> Response:
        """
        Serve the actual image file.

        The program changes files in place (picture info, a cover), and without a
        word about caching a browser goes on showing the bytes it had. So it asks
        each time, and an unchanged file is answered without its bytes.

        Args:
            image_id: The unique identifier of the image
            known_etags: What the browser has already (its ``If-None-Match``)

        Returns:
            FileResponse with the image binary data, or 304 without a body

        Raises:
            HTTPException 404: Image not found or file missing
        """
        image = db.get_image_by_id(image_id)
        if not image:
            raise HTTPException(status_code=404, detail="Image not found")

        file_path = self.resolve_image_source_path(image_id, image["path"])
        filename = image.get("filename") or os.path.basename(file_path)
        ext = os.path.splitext(filename)[1].lower()
        media_types = {
            ".png": "image/png",
            ".jpg": "image/jpeg",
            ".jpeg": "image/jpeg",
            ".webp": "image/webp",
            ".bmp": "image/bmp",
            ".gif": "image/gif",
            ".mp4": "video/mp4",
            ".m4v": "video/mp4",
            ".mov": "video/quicktime",
            ".webm": "video/webm",
            ".mkv": "video/x-matroska",
        }
        try:
            stat_result = os.stat(file_path)
        except OSError as exc:
            raise HTTPException(status_code=404, detail="Image file not found on disk") from exc
        response = FileResponse(
            file_path,
            media_type=media_types.get(ext),
            filename=filename,
            content_disposition_type="inline",
            stat_result=stat_result,
            headers={"Cache-Control": "no-cache"},
        )
        etag = response.headers["etag"]
        if etag in (part.strip().removeprefix("W/") for part in known_etags.split(",")):
            return Response(status_code=304, headers={"ETag": etag, "Cache-Control": "no-cache"})
        return response

    def _thumbnail_source(self, image_id: int) -> Tuple[str, bool]:
        """The picture's file and whether it is a link (links are not followed)."""
        image = db.get_image_by_id(image_id)
        if not image:
            raise HTTPException(status_code=404, detail="Image not found")
        source_path = self.resolve_image_source_path(image_id, image["path"])
        return source_path, os.path.islink(source_path)

    async def get_image_thumbnail(
        self,
        image_id: int,
        size: int = 256
    ) -> Response:
        """
        Get a thumbnail of the image with persistent disk caching.

        Args:
            image_id: The unique identifier of the image
            size: Maximum thumbnail dimension

        Returns:
            Response with WebP image data

        Raises:
            HTTPException 404: Image not found
            HTTPException 500: Failed to generate thumbnail
        """
        # The database and a sleeping disk are waited for beside the server's loop.
        source_path, is_link = await run_in_threadpool(self._thumbnail_source, image_id)

        try:
            if is_link:
                raise HTTPException(status_code=404, detail="Image file not found on disk")
            thumbnail_bytes, last_modified, cache_hit = await get_thumbnail_async(source_path, size)
            media_type = "image/webp"
            max_age = 86400 if cache_hit else 3600

            return Response(
                thumbnail_bytes,
                media_type=media_type,
                headers={
                    "Cache-Control": f"public, max-age={max_age}",
                    "Last-Modified": format_datetime(last_modified, usegmt=True),
                    "X-Thumbnail-Cache": "HIT" if cache_hit else "MISS",
                },
            )
        except VideoToolsMissing:
            return _placeholder_response(size, "Video", "VIDEO_TOOLS_MISSING")
        except (UnidentifiedImageError, OSError):
            if is_video_path(source_path):
                return _placeholder_response(size, "Video", "VIDEO_UNREADABLE")
            return _placeholder_response(size, "Unreadable", "UNREADABLE")
        except Exception as exc:
            raise HTTPException(status_code=500, detail="Failed to generate thumbnail") from exc

    def get_thumbnail_cache_stats(self) -> Dict[str, Any]:
        """Get thumbnail cache statistics."""
        stats = get_cache_stats()
        return {
            "cache_stats": stats,
            "supported_sizes": list(SUPPORTED_SIZES),
        }

    def clear_thumbnail_cache(self) -> Dict[str, int]:
        """Clear all cached thumbnails."""
        count = clear_thumbnail_cache()
        return {"deleted_count": count}

    def cleanup_thumbnail_cache(self, max_age_days: int = 30) -> Dict[str, Any]:
        """Remove cached thumbnails older than max_age_days, then enforce size cap."""
        count = cleanup_old_cache(max_age_days)
        size_cleanup = enforce_cache_size_limit(force=True)
        return {"deleted_count": count, "max_age_days": max_age_days, "size_cleanup": size_cleanup}
