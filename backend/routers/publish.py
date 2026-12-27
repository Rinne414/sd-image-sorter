"""Publish-set workbench endpoints (v3.5.0 Tier 1 — Pixiv set publishing).

Thin wrapper over ``services.publish_service``: censored-variant pairing and
the sequential-name export. Ordering lives entirely in the frontend
workbench; the request body's item order IS the publish order.
"""
from typing import List, Literal, Optional

from fastapi import APIRouter, HTTPException
from fastapi.responses import Response
from pydantic import BaseModel, ConfigDict, Field, model_validator

from services import publish_service

router = APIRouter(prefix="/api", tags=["publish"])


class CensorPairsRequest(BaseModel):
    image_ids: List[int] = Field(default_factory=list, description="Library image ids, in set order")
    censor_suffix: Optional[str] = Field(
        default=None,
        description="Censored-filename suffix (default '_censored'); sanitized to [A-Za-z0-9_-]",
    )


class PublishExportItem(BaseModel):
    image_id: int
    use_censored: bool = False
    censored_path: Optional[str] = Field(
        default=None,
        max_length=4096,
        description="Censored file handed over by the Censor page; used instead of pairing by name",
    )
    output_name: Optional[str] = Field(
        default=None,
        max_length=255,
        description="File name given on the Censor page; the extension follows the exported file",
    )


class PublishWatermarkSettings(BaseModel):
    """Optional text watermark rendered only into the publish copy."""

    model_config = ConfigDict(extra="forbid", strict=True)

    enabled: bool = False
    text: str = Field(default="", max_length=200)
    position: Literal[
        "top_left", "top_right", "bottom_left", "bottom_right", "center",
    ] = "bottom_right"
    opacity: int = Field(default=80, strict=True, ge=1, le=100)
    size_percent: int = Field(default=8, strict=True, ge=1, le=20)
    margin_percent: int = Field(default=2, strict=True, ge=0, le=10)
    color: str = Field(default="#FFFFFF", pattern=r"^#[0-9A-Fa-f]{6}$")

    @model_validator(mode="after")
    def validate_enabled_text(self) -> "PublishWatermarkSettings":
        if self.enabled and not self.text.strip():
            raise ValueError("watermark.text is required when watermark.enabled is true")
        return self


class WatermarkPreviewRequest(BaseModel):
    item: PublishExportItem
    censor_suffix: Optional[str] = None
    watermark: PublishWatermarkSettings


class PublishExportRequest(BaseModel):
    items: List[PublishExportItem] = Field(default_factory=list, description="Ordered set; position = publish index")
    output_folder: str = Field(default="", description="Blank = the built-in output/publish folder")
    name_prefix: str = ""
    start_index: int = Field(default=1, ge=0)
    pad_width: int = Field(default=2, ge=publish_service.MIN_PAD_WIDTH, le=publish_service.MAX_PAD_WIDTH)
    caption_text: str = ""
    censor_suffix: Optional[str] = None
    overwrite: bool = False
    watermark: PublishWatermarkSettings = Field(default_factory=PublishWatermarkSettings)
    metadata_option: Literal["strip", "keep", "minimal"] = Field(
        default="strip",
        description="Generation info in the exported files: strip (default), keep the file as it is, or minimal",
    )


@router.post(
    "/publish/censor-pairs",
    summary="Resolve censored variants for a set of library images",
    description="""
For each image, looks for the censor editor's `{stem}{suffix}.{png|jpg|jpeg|webp}`
output — first next to the original on disk, then anywhere in the library by
exact filename (newest indexed copy wins). Response preserves request order
and includes the original's display metadata for the workbench list.
    """,
)
def resolve_censor_pairs(request: CensorPairsRequest):
    """Pair originals with their censored variants for the publish workbench."""
    return publish_service.find_censor_pairs(request.image_ids, request.censor_suffix)


@router.post(
    "/publish/staging-folder",
    summary="Create a fresh folder for the Censor page's hand-over",
    description="""
Returns a new, empty folder under the app's data directory. The Censor page
renders its censored results there and sends each file's path to the export
as `censored_path`. Earlier hand-over folders are removed.
    """,
)
def create_publish_staging_folder():
    """Fresh staging folder for censored results headed to the publish set."""
    try:
        return publish_service.create_staging_folder()
    except OSError as exc:
        raise HTTPException(status_code=500, detail=f"Could not create the staging folder: {exc}") from exc


@router.post(
    "/publish/watermark-preview",
    summary="Show one picture of the set with its watermark",
    description="""
Returns a small JPEG of the picture as `/publish/export` would mark it, drawn
by the same code. `item` is an item of the export request. Nothing is written.
404 when the picture or its censored version is missing, 400 when the text
cannot be drawn or the file is not a readable picture.
    """,
    response_class=Response,
    responses={200: {"content": {"image/jpeg": {}}}},
)
def preview_publish_watermark(request: WatermarkPreviewRequest):
    """One marked picture for the publish window."""
    try:
        picture = publish_service.watermark_preview(
            request.item.model_dump(),
            publish_service.TextWatermarkConfig(**request.watermark.model_dump()),
            request.censor_suffix,
        )
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except (OSError, ValueError) as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return Response(picture, media_type="image/jpeg", headers={"Cache-Control": "no-store"})


@router.post(
    "/publish/export",
    summary="Export an ordered publish set with sequential names",
    description="""
Copies each item into `output_folder` as `{name_prefix}{NN}.{ext}` (numbering
is positional: `start_index` + position, zero-padded to `pad_width`), or as
`{output_name}.{ext}` when the item carries a name, keeping the source file's
extension. Items with `use_censored: true` use their `censored_path` when one
is sent, otherwise the `{stem}{suffix}.*` pairing; they FAIL rather than
silently exporting the uncensored original when no censored file exists.
`metadata_option` defaults to `strip`: PNG text chunks, EXIF and XMP (prompt,
model, seed) are removed. `keep` copies the file unchanged; `minimal` keeps
only the color profile and DPI. Existing files are skipped unless `overwrite`
is set. A non-empty `caption_text` is written to `caption.txt`.
    """,
)
def export_publish_set(request: PublishExportRequest):
    """Copy the ordered set into the output folder; report per-item results."""
    try:
        return publish_service.export_set(
            items=[item.model_dump() for item in request.items],
            output_folder=request.output_folder,
            name_prefix=request.name_prefix,
            start_index=request.start_index,
            pad_width=request.pad_width,
            caption_text=request.caption_text,
            censor_suffix=request.censor_suffix,
            overwrite=request.overwrite,
            watermark=publish_service.TextWatermarkConfig(**request.watermark.model_dump()),
            metadata_option=request.metadata_option,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
