import json
import uuid

from fastapi import APIRouter, Depends, status
from sqlalchemy.orm import Session

from ..db import get_db
from ..errors import ApiError
from ..models import SurveyResponse, utcnow
from ..schemas import SurveyResponseIn, SurveyResponseOut
from ..services.survey import summarize

router = APIRouter(prefix="/api/survey-responses", tags=["공급망 자가진단"])


def _get_response(db: Session, response_id: str) -> SurveyResponse:
    row = db.get(SurveyResponse, response_id)
    if row is None:
        raise ApiError(404, "SURVEY_RESPONSE_NOT_FOUND", "자가진단 응답을 찾을 수 없습니다.")
    return row


def _dump(value) -> str:
    return json.dumps(value, ensure_ascii=False)


def _fill(row: SurveyResponse, payload: SurveyResponseIn) -> None:
    data = payload.model_dump(mode="json")
    row.criteria_version = payload.criteria_version
    row.profile = _dump(data["profile"])
    row.answers = _dump(data["answers"])
    row.results = _dump(data["results"])


def _to_out(row: SurveyResponse) -> SurveyResponseOut:
    body = SurveyResponseIn(
        criteria_version=row.criteria_version,
        profile=json.loads(row.profile),
        answers=json.loads(row.answers),
        results=json.loads(row.results),
    )
    return SurveyResponseOut(
        id=row.id,
        **body.model_dump(),
        created_at=row.created_at,
        updated_at=row.updated_at,
        summary=summarize(body.results),
    )


@router.post(
    "",
    response_model=SurveyResponseOut,
    status_code=status.HTTP_201_CREATED,
    summary="자가진단 응답 저장",
    description="로그인 없이 저장합니다. 돌려받은 id로만 다시 불러올 수 있으므로 id를 추측하기 어렵게 만듭니다.",
)
def create_survey_response(payload: SurveyResponseIn, db: Session = Depends(get_db)) -> SurveyResponseOut:
    now = utcnow()
    row = SurveyResponse(id=uuid.uuid4().hex, created_at=now, updated_at=now)
    _fill(row, payload)
    db.add(row)
    db.commit()
    return _to_out(row)


@router.get("/{response_id}", response_model=SurveyResponseOut, summary="자가진단 응답 조회")
def get_survey_response(response_id: str, db: Session = Depends(get_db)) -> SurveyResponseOut:
    return _to_out(_get_response(db, response_id))


@router.put("/{response_id}", response_model=SurveyResponseOut, summary="자가진단 응답 수정", description="본문 전체를 새 내용으로 바꿉니다.")
def replace_survey_response(
    response_id: str, payload: SurveyResponseIn, db: Session = Depends(get_db)
) -> SurveyResponseOut:
    row = _get_response(db, response_id)
    _fill(row, payload)
    # 내용이 같아도 마지막 저장 시각은 갱신한다.
    row.updated_at = utcnow()
    db.commit()
    return _to_out(row)
