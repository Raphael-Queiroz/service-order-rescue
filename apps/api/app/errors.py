from fastapi import Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

FIELD_MESSAGES = {
    "customer_name": "Enter a customer name of up to 100 characters.",
    "equipment": "Identify the equipment in up to 120 characters.",
    "reported_issue": "Describe the issue in up to 2,000 characters.",
    "technician_name": "Enter a technician name of up to 100 characters.",
    "work_performed": "Describe the work performed in up to 2,000 characters.",
    "print_test_done": "Confirm that the verification test was completed.",
    "test_result": "Enter the test result in up to 2,000 characters.",
    "version": "Reload the order and try again.",
    "status": "Choose a valid status.",
}


class OrderError(Exception):
    def __init__(
        self,
        status: int,
        message: str,
        fields: dict[str, str] | None = None,
        *,
        headers: dict[str, str] | None = None,
    ):
        self.status = status
        self.message = message
        self.fields = fields
        self.headers = headers


async def order_error_response(_request: Request, error: OrderError) -> JSONResponse:
    content = {"message": error.message}
    if error.fields:
        content["fields"] = error.fields
    return JSONResponse(status_code=error.status, content=content, headers=error.headers)


async def validation_response(_request: Request, error: RequestValidationError) -> JSONResponse:
    fields = {}
    for item in error.errors():
        name = str(item["loc"][1]) if len(item["loc"]) > 1 else "request"
        fields[name] = FIELD_MESSAGES.get(name, "Check the value entered.")
    return JSONResponse(
        status_code=422, content={"message": "Check the highlighted fields.", "fields": fields}
    )
