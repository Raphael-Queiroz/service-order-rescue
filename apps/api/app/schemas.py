from datetime import datetime
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, StrictBool, StringConstraints, field_validator

Status = Literal["open", "in_progress", "completed"]
Version = Annotated[int, Field(strict=True, ge=1, le=2147483647)]
Customer = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)]
Equipment = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120)]
RequiredText = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=2000)
]
ProgressText = Annotated[str, StringConstraints(strip_whitespace=True, max_length=2000)]


class InputModel(BaseModel):
    model_config = ConfigDict(extra="forbid")


class CreateOrder(InputModel):
    customer_name: Customer
    equipment: Equipment
    reported_issue: RequiredText


class StartOrder(InputModel):
    technician_name: Customer
    version: Version


class SaveProgress(InputModel):
    version: Version
    work_performed: ProgressText = ""
    print_test_done: StrictBool = False
    test_result: ProgressText = ""


class CompleteOrder(InputModel):
    version: Version
    work_performed: RequiredText
    print_test_done: StrictBool
    test_result: RequiredText

    @field_validator("print_test_done")
    @classmethod
    def require_completed_test(cls, done: bool) -> bool:
        if not done:
            raise ValueError("Print test must be completed")
        return done


class OrderSummary(BaseModel):
    number: int
    customer_name: str
    equipment: str
    reported_issue: str
    status: Status
    updated_at: datetime


class OrderDetail(OrderSummary):
    technician_name: str | None
    work_performed: str
    print_test_done: bool
    test_result: str
    has_photo: bool
    created_at: datetime
    started_at: datetime | None
    completed_at: datetime | None
    version: int
