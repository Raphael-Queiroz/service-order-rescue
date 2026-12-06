from datetime import datetime
from functools import partial
from io import BytesIO
from pathlib import Path
from xml.sax.saxutils import escape
from zoneinfo import ZoneInfo

import reportlab
from PIL import Image as PillowImage
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen.canvas import Canvas
from reportlab.platypus import Image, KeepTogether, Paragraph, SimpleDocTemplate, Table

GRAPHITE = colors.HexColor("#242927")
INK = colors.HexColor("#212523")
MUTED = colors.HexColor("#505a55")
ACCENT = colors.HexColor("#ff8a55")
SAO_PAULO = ZoneInfo("America/Sao_Paulo")
MARGIN = 54
FONT_DIRECTORY = Path(reportlab.__file__).with_name("fonts")
pdfmetrics.registerFont(TTFont("Vera", FONT_DIRECTORY / "Vera.ttf"))
pdfmetrics.registerFont(TTFont("Vera-Bold", FONT_DIRECTORY / "VeraBd.ttf"))

TITLE = ParagraphStyle(
    "OrderTitle",
    fontName="Vera-Bold",
    fontSize=29,
    leading=34,
    textColor=GRAPHITE,
    spaceAfter=12,
)
INTRO = ParagraphStyle(
    "Intro", fontName="Vera", fontSize=10, leading=14, textColor=MUTED, spaceAfter=21
)
LABEL = ParagraphStyle(
    "Label",
    fontName="Vera-Bold",
    fontSize=10,
    leading=14,
    textColor=GRAPHITE,
    spaceBefore=10,
    spaceAfter=4,
    keepWithNext=True,
)
BODY = ParagraphStyle(
    "Body",
    fontName="Vera",
    fontSize=11,
    leading=16,
    textColor=INK,
    spaceAfter=6,
    splitLongWords=True,
)


PHOTO_LABEL = ParagraphStyle("PhotoLabel", parent=LABEL, spaceBefore=14)
CAPTION = ParagraphStyle(
    "PhotoCaption", fontName="Vera", fontSize=8.5, leading=11, textColor=MUTED, spaceBefore=4
)


def photo_block(data: bytes, frame_width: float) -> KeepTogether:
    stream = BytesIO(data)
    with PillowImage.open(stream) as original:
        width, height = original.size
    # Leave room inside the text frame for the cell's padding on both sides.
    scale = min(1, min(487, frame_width - 8) / width, 220 / height)
    stream.seek(0)
    photo = Image(stream, width=width * scale, height=height * scale)
    cell = (0, 0)
    frame = Table(
        [[photo]],
        colWidths=[photo.drawWidth + 8],
        hAlign="LEFT",
        style=[
            ("BOX", cell, cell, 0.5, colors.HexColor("#c5cac6")),
            ("BACKGROUND", cell, cell, colors.HexColor("#fafbf9")),
            ("VALIGN", cell, cell, "MIDDLE"),
            *((side + "PADDING", cell, cell, 4) for side in ("LEFT", "RIGHT", "TOP", "BOTTOM")),
        ],
    )
    return KeepTogether(
        [
            Paragraph("Order photo", PHOTO_LABEL),
            frame,
            Paragraph("Photo attached during bench service.", CAPTION),
        ]
    )


def format_datetime(value: datetime) -> str:
    return value.astimezone(SAO_PAULO).strftime("%d/%m/%Y at %H:%M")


def format_paragraph(text: str) -> str:
    return escape(text).replace("\r\n", "\n").replace("\r", "\n").replace("\n", "<br/>")


def make_report(order: dict) -> bytes:
    output = BytesIO()
    number = order["number"]
    doc = SimpleDocTemplate(
        output,
        pagesize=A4,
        leftMargin=MARGIN,
        rightMargin=MARGIN,
        topMargin=78,
        bottomMargin=58,
        title=f"Service report #{number}",
        author="Ipe Repair Workshop",
    )

    def page_frame(canvas, _doc):
        canvas.saveState()
        width, height = A4
        canvas.setFillColor(GRAPHITE)
        canvas.rect(0, height - 54, width, 54, fill=1, stroke=0)
        canvas.setFillColor(ACCENT)
        canvas.setFont("Vera-Bold", 15)
        canvas.drawString(MARGIN, height - 34, "Ipe Repair Workshop")
        canvas.setFillColor(colors.white)
        canvas.setFont("Vera", 10)
        canvas.drawRightString(width - MARGIN, height - 33, f"Order #{number}  |  Service desk")
        canvas.setStrokeColor(colors.HexColor("#c5cac6"))
        canvas.setLineWidth(0.75)
        canvas.line(MARGIN, 44, width - MARGIN, 44)
        canvas.setFillColor(MUTED)
        canvas.setFont("Vera", 9)
        canvas.drawString(MARGIN, 30, "Fictional records  |  São Paulo time")
        canvas.drawRightString(width - MARGIN, 30, f"Page {canvas.getPageNumber()}")
        canvas.restoreState()

    story = [
        Paragraph(f"Service report #{number}", TITLE),
        Paragraph("Service completed", INTRO),
    ]
    fields = [
        ("Customer", order["customer_name"]),
        ("Equipment", order["equipment"]),
        ("Customer report", order["reported_issue"]),
        ("Work performed", order["work_performed"]),
        ("Verification test result", order["test_result"]),
        ("Technician", order["technician_name"]),
        ("Opened", format_datetime(order["created_at"])),
        ("Closed", format_datetime(order["completed_at"])),
    ]
    for label, value in fields:
        story.extend([Paragraph(label, LABEL), Paragraph(format_paragraph(value), BODY)])
    if photo := order.get("photo_bytes"):
        # SimpleDocTemplate uses a frame with 6 pt of padding on each side.
        story.append(photo_block(photo, doc.width - 12))
    doc.build(
        story,
        onFirstPage=page_frame,
        onLaterPages=page_frame,
        canvasmaker=partial(Canvas, initialFontName="Vera"),
    )
    return output.getvalue()
