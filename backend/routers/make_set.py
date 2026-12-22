"""Make a set: the page's saved progress and its export (services/make_set_service.py)."""

from typing import Annotated, Dict, List, Literal, Optional

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, ConfigDict, Field

from services import make_set_service

router = APIRouter(prefix="/api/make-set", tags=["make-set"])

Box = Annotated[List[int], Field(min_length=4, max_length=4)]


class SetProgress(BaseModel):
    """What the page needs to continue: choices, covered areas, order, name."""

    model_config = ConfigDict(extra="forbid")

    step: Literal["pick", "censor", "order", "export"] = "pick"
    days: int = Field(default=7, ge=1, le=3650)
    choice: Dict[int, Literal["keep", "drop"]] = Field(default_factory=dict)
    order: List[int] = Field(default_factory=list)
    boxes: Dict[int, List[Box]] = Field(default_factory=dict)
    failed: List[int] = Field(default_factory=list, description="Detection failed; nothing was checked")
    ok: List[int] = Field(default_factory=list, description="The user looked at the covering and agreed")
    seen: List[int] = Field(default_factory=list, description="Dealt with in earlier sets")
    name: str = Field(default="", max_length=100)
    folder: str = Field(default="", max_length=4096)


class SetFolderRequest(BaseModel):
    folder: str = Field(default="", max_length=4096, description="Blank = the built-in output/publish")
    name: str = Field(default="", max_length=100)


class SetPictureRequest(BaseModel):
    image_id: int = Field(..., ge=1)
    regions: List[Box] = Field(default_factory=list, description="Areas to cover, on the upright picture")
    folder: str = Field(..., min_length=1, max_length=4096)
    prefix: str = Field(default="", max_length=200)
    number: int = Field(..., ge=1)


@router.get("", summary="The open library's unfinished set")
def get_make_set() -> Dict[str, Optional[dict]]:
    return {"state": make_set_service.get_state()}


@router.patch("", summary="Remember the unfinished set")
def save_make_set(state: SetProgress) -> Dict[str, str]:
    make_set_service.set_state(state.model_dump())
    return {"status": "ok"}


@router.post("/folder", summary="Make a new folder for the set")
def create_make_set_folder(request: SetFolderRequest) -> Dict[str, str]:
    try:
        return make_set_service.create_set_folder(request.folder, request.name)
    except (ValueError, OSError) as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.post("/picture", summary="Write one picture of the set")
def export_make_set_picture(request: SetPictureRequest) -> Dict[str, str]:
    """Upright, covered with a mosaic where asked, and without generation info."""
    try:
        return make_set_service.export_picture(**request.model_dump())
    except (ValueError, OSError) as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
