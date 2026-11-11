"""스캔 PDF와 사진(PNG, JPG)의 글자를 Upstage Document Parse로 읽는다.

API 문서(2026-11-11 확인)
- https://console.upstage.ai/api/parse/document-parsing
- POST https://api.upstage.ai/v1/document-digitization, multipart/form-data, Authorization: Bearer <키>
- 주요 필드: model(document-parse), document(파일), mode(standard 기본), ocr(auto, force),
  output_formats(기본 "['html']"), coordinates(기본 true)
- 응답: elements[{id, category, page, content{text, html, markdown}}], content{...}, usage{pages}, model
- 가격(https://console.upstage.ai/docs/models/document-parse.md): Standard 쪽당 0.01달러, Enhanced 쪽당 0.03달러
- 동기 API는 한 번에 100쪽, 파일 100MB까지 받는다. 서버 쪽 처리 시간 한도는 5분이다.

표가 많은 고지서를 표 모양 그대로 LLM에 넘기려고 markdown으로 받는다. 비용을 줄이려고 standard 모드만 쓰고,
글자 층이 없는 쪽만 골라 보내므로 ocr은 force로 둔다. 키는 Solar와 같은 UPSTAGE_API_KEY를 쓴다.

환경변수
- ESG_LENS_OCR_BASE_URL: API 주소. 기본값 https://api.upstage.ai/v1
- ESG_LENS_OCR_MODEL: 모델 이름. 기본값 document-parse
"""

import logging
import os
import re
import time
from collections import defaultdict
from typing import Any, Protocol

import httpx

from .ai_review import api_key_from_env

logger = logging.getLogger(__name__)

DEFAULT_OCR_BASE_URL = "https://api.upstage.ai/v1"
DEFAULT_OCR_MODEL = "document-parse"
OCR_BASE_URL_ENV = "ESG_LENS_OCR_BASE_URL"
OCR_MODEL_ENV = "ESG_LENS_OCR_MODEL"
# 서버 처리 한도가 5분이므로 읽기 시간도 그만큼 기다린다.
OCR_TIMEOUT = httpx.Timeout(300.0, connect=10.0)
MAX_RETRIES = 2
_RETRY_STATUS = frozenset({429, 500, 502, 503, 504})
# markdown 결과에 들어가는 그림 자리표시(![image](/image/placeholder))는 글자가 아니므로 뺀다.
_IMAGE_PLACEHOLDER = re.compile(r"!\[[^\]]*\]\([^)]*\)")


class ParseUnavailable(Exception):
    """문자 인식을 끝내지 못한 경우. 증빙 검토는 OCR_UNAVAILABLE로 실패 처리한다."""

    def __init__(self, code: str, message: str):
        super().__init__(message)
        self.code = code
        self.message = message


class DocumentParser(Protocol):
    model: str

    def parse(self, content: bytes, filename: str) -> dict[int, str]:
        """파일을 읽어 {쪽 번호(1부터): 글자} 를 돌려준다."""
        ...


def _clean(text: str) -> str:
    return _IMAGE_PLACEHOLDER.sub("", text).strip()


def pages_from_response(data: Any) -> dict[int, str]:
    """Document Parse 응답의 요소(elements)를 쪽별로 모은다. 요소가 없으면 전체 내용을 1쪽으로 본다."""
    if not isinstance(data, dict):
        raise ParseUnavailable("OCR_INVALID_OUTPUT", "문자 인식 응답 형식이 올바르지 않습니다.")
    parts: dict[int, list[str]] = defaultdict(list)
    for element in data.get("elements") or []:
        if not isinstance(element, dict):
            continue
        content = element.get("content") if isinstance(element.get("content"), dict) else {}
        text = _clean(str(content.get("markdown") or content.get("text") or ""))
        page = element.get("page")
        if text and isinstance(page, int) and page >= 1:
            parts[page].append(text)
    if not parts:
        whole = data.get("content") if isinstance(data.get("content"), dict) else {}
        text = _clean(str(whole.get("markdown") or whole.get("text") or ""))
        if text:
            parts[1].append(text)
    return {page: "\n".join(texts) for page, texts in sorted(parts.items())}


class UpstageDocumentParser:
    """client를 넘기면 그 클라이언트를 쓰고(테스트용), 없으면 호출할 때마다 새로 만들고 닫는다."""

    def __init__(
        self,
        api_key: str | None = None,
        base_url: str = DEFAULT_OCR_BASE_URL,
        model: str = DEFAULT_OCR_MODEL,
        client: httpx.Client | None = None,
        max_retries: int = MAX_RETRIES,
        retry_backoff: float = 1.0,
    ):
        self.api_key = api_key
        self.base_url = base_url.rstrip("/")
        self.model = model
        self.client = client
        self.max_retries = max_retries
        self.retry_backoff = retry_backoff

    def parse(self, content: bytes, filename: str) -> dict[int, str]:
        if not self.api_key:
            raise ParseUnavailable(
                "OCR_AUTH", "스캔 문서나 사진을 읽는 문자 인식(OCR)용 API 키가 설정되어 있지 않습니다. UPSTAGE_API_KEY를 확인해 주세요."
            )
        if self.client is not None:
            return self._parse(self.client, content, filename)
        with httpx.Client(timeout=OCR_TIMEOUT) as client:
            return self._parse(client, content, filename)

    def _post(self, client: httpx.Client, content: bytes, filename: str) -> httpx.Response:
        url = f"{self.base_url}/document-digitization"
        headers = {"Authorization": f"Bearer {self.api_key}"}
        data = {
            "model": self.model,
            "mode": "standard",
            "ocr": "force",
            "output_formats": "['markdown']",
            "coordinates": "false",
        }
        for attempt in range(self.max_retries + 1):
            is_last = attempt == self.max_retries
            try:
                response = client.post(url, headers=headers, data=data, files={"document": (filename, content)})
            except httpx.TimeoutException as exc:
                raise ParseUnavailable("OCR_CONNECTION", "문자 인식 서버의 응답 시간이 초과되었습니다.") from exc
            except httpx.TransportError as exc:
                if is_last:
                    raise ParseUnavailable("OCR_CONNECTION", "문자 인식 서버에 연결하지 못했습니다.") from exc
            else:
                if response.status_code not in _RETRY_STATUS or is_last:
                    return response
            time.sleep(self.retry_backoff * (2**attempt))
        raise AssertionError("재시도 반복문은 응답을 돌려주거나 예외를 던지고 끝난다.")

    def _parse(self, client: httpx.Client, content: bytes, filename: str) -> dict[int, str]:
        response = self._post(client, content, filename)
        status = response.status_code
        if status in (401, 403):
            raise ParseUnavailable("OCR_AUTH", "문자 인식(OCR) API 인증에 실패했습니다. API 키를 확인해 주세요.")
        if status == 413:
            raise ParseUnavailable("OCR_TOO_LARGE", "문서가 너무 커서 문자 인식을 할 수 없습니다.")
        if status == 429:
            raise ParseUnavailable("OCR_RATE_LIMITED", "문자 인식 요청이 많아 잠시 처리할 수 없습니다.")
        if not response.is_success:
            logger.warning("문자 인식 요청 실패 (HTTP %s): %s", status, response.text[:500])
            raise ParseUnavailable("OCR_API_ERROR", f"문자 인식 요청이 실패했습니다 (HTTP {status}).")
        try:
            data = response.json()
        except ValueError as exc:
            raise ParseUnavailable("OCR_INVALID_OUTPUT", "문자 인식 응답 형식이 올바르지 않습니다.") from exc
        return pages_from_response(data)


def build_document_parser(mode: str) -> DocumentParser | None:
    """mode는 AI 검토 설정(ESG_LENS_AI_REVIEW)을 따른다. off면 외부 API를 부르지 않는다."""
    if mode.lower() == "off":
        return None
    return UpstageDocumentParser(
        api_key=api_key_from_env(),
        base_url=os.getenv(OCR_BASE_URL_ENV) or DEFAULT_OCR_BASE_URL,
        model=os.getenv(OCR_MODEL_ENV) or DEFAULT_OCR_MODEL,
    )
