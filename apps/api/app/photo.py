import warnings
from dataclasses import dataclass
from io import BytesIO
from typing import Annotated

from fastapi import Form, Request, UploadFile
from PIL import Image, ImageOps
from starlette.concurrency import run_in_threadpool

from app.errors import OrderError

MAX_BYTES = 2 * 1024 * 1024
MAX_FORM_BYTES = MAX_BYTES + 64 * 1024
CONTENT_TYPES = {"JPEG": "image/jpeg", "PNG": "image/png"}


@dataclass(frozen=True)
class PhotoUpload:
    version: int
    data: bytes
    content_type: str


def too_large() -> OrderError:
    message = "Choose a photo up to 2 MiB."
    return OrderError(413, message, {"file": message})


def clean_photo(source: BytesIO, version: int) -> PhotoUpload:
    output = BytesIO()
    try:
        with warnings.catch_warnings():
            warnings.simplefilter("error", Image.DecompressionBombWarning)
            with Image.open(source, formats=tuple(CONTENT_TYPES)) as image:
                format_ = image.format
                image.verify()
            source.seek(0)
            with Image.open(source, formats=(format_,)) as image:
                image.load()
                pixels = ImageOps.exif_transpose(image)
                if format_ == "JPEG":
                    pixels = pixels.convert("RGB")
                elif "transparency" in pixels.info:
                    pixels = pixels.convert("RGBA")
                pixels.info.clear()
                options = {"quality": 88} if format_ == "JPEG" else {"optimize": True}
                pixels.save(output, format=format_, **options)
    except (
        OSError,
        SyntaxError,
        ValueError,
        Image.DecompressionBombError,
        Image.DecompressionBombWarning,
    ) as error:
        message = "Choose a valid JPEG or PNG image."
        raise OrderError(415, message, {"file": message}) from error
    if output.tell() > MAX_BYTES:
        raise too_large()
    return PhotoUpload(version, output.getvalue(), CONTENT_TYPES[format_])


async def read_photo(
    request: Request, file: UploadFile, version: Annotated[int, Form(ge=1, le=2147483647)]
) -> PhotoUpload:
    # FastAPI has already parsed and cached the form. Reject extra or duplicate parts.
    form = await request.form()
    if len(form.multi_items()) != 2:
        raise OrderError(422, "Send one photo and one order version.")
    with BytesIO() as source:
        while chunk := await file.read(64 * 1024):
            if source.tell() + len(chunk) > MAX_BYTES:
                raise too_large()
            source.write(chunk)
        source.seek(0)
        return await run_in_threadpool(clean_photo, source, version)
