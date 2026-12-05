import warnings
from dataclasses import dataclass
from email import policy
from email.parser import BytesParser
from io import BytesIO

from fastapi import Request
from PIL import Image

from app.errors import OrderError

MAX_BYTES = 2 * 1024 * 1024
MAX_FORM_BYTES = MAX_BYTES + 64 * 1024
CONTENT_TYPES = {"JPEG": "image/jpeg", "PNG": "image/png"}


@dataclass(frozen=True)
class PhotoUpload:
    version: int
    data: bytes
    content_type: str


def invalid_form() -> OrderError:
    return OrderError(422, "Choose a photo and send the current order version.")


def too_large() -> OrderError:
    message = "Choose a photo up to 2 MiB."
    return OrderError(413, message, {"file": message})


async def read_photo(request: Request) -> PhotoUpload:
    content_type = request.headers.get("content-type", "")
    if content_type.split(";", 1)[0].strip().lower() != "multipart/form-data":
        raise invalid_form()
    body = bytearray()
    async for chunk in request.stream():
        if len(body) + len(chunk) > MAX_FORM_BYTES:
            raise too_large()
        body.extend(chunk)

    prefix = f"Content-Type: {content_type}\r\nMIME-Version: 1.0\r\n\r\n".encode("latin-1")
    form = BytesParser(policy=policy.default).parsebytes(prefix + body)
    if not form.is_multipart() or form.defects:
        raise invalid_form()
    parts = {}
    for part in form.iter_parts():
        name = part.get_param("name", header="content-disposition")
        if (
            name not in ("version", "file")
            or name in parts
            or part.is_multipart()
            or part.get_content_disposition() != "form-data"
        ):
            raise invalid_form()
        parts[name] = part.get_payload(decode=True)
    try:
        version_text = parts["version"]
        if len(version_text) > 10 or not version_text.isdigit():
            raise ValueError
        version = int(version_text)
        if not 1 <= version <= 2147483647:
            raise ValueError
        data = parts["file"]
    except (KeyError, TypeError, ValueError) as error:
        raise invalid_form() from error

    if len(data) > MAX_BYTES:
        raise too_large()

    try:
        with warnings.catch_warnings():
            warnings.simplefilter("error", Image.DecompressionBombWarning)
            with Image.open(BytesIO(data), formats=tuple(CONTENT_TYPES)) as image:
                content_type = CONTENT_TYPES[image.format]
                image.verify()
            with Image.open(BytesIO(data), formats=tuple(CONTENT_TYPES)) as image:
                image.load()
    except (
        OSError,
        SyntaxError,
        ValueError,
        Image.DecompressionBombError,
        Image.DecompressionBombWarning,
    ) as error:
        message = "Choose a valid JPEG or PNG image."
        raise OrderError(415, message, {"file": message}) from error
    return PhotoUpload(version, data, content_type)
