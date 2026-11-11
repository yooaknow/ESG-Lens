"""PDF 보고서나 붙여 넣은 문안에서 위치 번호가 붙은 문장 목록을 만든다.

PDF는 쪽 번호를, 붙여 넣은 문안은 문단 번호를 page에 담는다. 문장을 나누는 기준은 두 경우가 같다.
"""

import re
from collections.abc import Iterable
from dataclasses import dataclass
from pathlib import Path

from pypdf import PdfReader
from pypdf.errors import PdfReadError

MIN_TEXT_CHARS = 50
MIN_SENTENCE_CHARS = 10
HEADING_MAX_CHARS = 25
_SENTENCE_END = re.compile(r"(?<=[.!?。])\s+")
_LINE_END = re.compile(r"[.!?。:]$")
_SPACES = re.compile(r"\s+")
# 붙여 넣은 문안의 글머리 기호. 번호 목록(1.)은 문장 나누기에서 짧은 조각으로 떨어지므로 따로 빼지 않는다.
_BULLET = re.compile(r"^(?:[-*•\u00b7▪◦○●■□▶►–—]|\d{1,2}\)|[①-⑳])\s*")


class ExtractionError(Exception):
    def __init__(self, code: str, message: str):
        super().__init__(message)
        self.code = code
        self.message = message


@dataclass(frozen=True)
class Sentence:
    index: int
    page: int
    text: str


def count_pages(path: Path) -> int:
    try:
        reader = PdfReader(path)
        if reader.is_encrypted:
            raise ExtractionError("ENCRYPTED_PDF", "암호가 걸린 PDF는 분석할 수 없습니다.")
        return len(reader.pages)
    except PdfReadError as exc:
        raise ExtractionError("INVALID_PDF", "PDF 파일을 읽을 수 없습니다. 파일이 손상되었는지 확인해 주세요.") from exc


def extract_sentences(path: Path) -> list[Sentence]:
    try:
        reader = PdfReader(path)
        pages = [page.extract_text() or "" for page in reader.pages]
    except PdfReadError as exc:
        raise ExtractionError("INVALID_PDF", "PDF 파일을 읽을 수 없습니다.") from exc

    if sum(len(p.strip()) for p in pages) < MIN_TEXT_CHARS:
        raise ExtractionError(
            "NO_TEXT",
            "텍스트를 추출할 수 없는 문서입니다. 스캔 이미지로 된 PDF는 문자 인식(OCR) 기능을 추가한 뒤 지원할 예정입니다.",
        )

    return split_sentences((page_no, _blocks(raw)) for page_no, raw in enumerate(pages, start=1))


def split_paragraphs(text: str) -> list[str]:
    """붙여 넣은 문안을 문단으로 나눈다. 빈 줄이 아닌 줄 하나를 문단 하나로 본다.

    한국어 개조식 문안(~함, ~임)과 글머리 목록은 줄 끝에 마침표가 없어 줄을 이어 붙이면 항목이 섞이므로,
    줄바꿈 하나도 문단 경계로 다룬다. 글머리 기호는 떼어 낸다.
    """
    paragraphs = []
    for line in text.splitlines():
        line = _BULLET.sub("", _SPACES.sub(" ", line).strip())
        if line:
            paragraphs.append(line)
    return paragraphs


def text_sentences(text: str) -> list[Sentence]:
    """붙여 넣은 문안에서 문단 번호가 붙은 문장 목록을 만든다."""
    sentences = split_sentences((no, [paragraph]) for no, paragraph in enumerate(split_paragraphs(text), start=1))
    if not sentences:
        raise ExtractionError("NO_TEXT", f"검사할 문장을 찾지 못했습니다. {MIN_SENTENCE_CHARS}자 이상인 문장을 입력해 주세요.")
    return sentences


def split_sentences(units: Iterable[tuple[int, Iterable[str]]]) -> list[Sentence]:
    """(위치 번호, 문단 목록) 묶음을 받아 문장마다 전체 순번과 위치 번호를 붙인다. 너무 짧은 조각은 뺀다."""
    sentences: list[Sentence] = []
    for page_no, blocks in units:
        for block in blocks:
            for chunk in _SENTENCE_END.split(block):
                chunk = chunk.strip()
                if len(chunk) >= MIN_SENTENCE_CHARS:
                    sentences.append(Sentence(index=len(sentences), page=page_no, text=chunk))
    return sentences


def _is_heading(line: str) -> bool:
    return len(line) < HEADING_MAX_CHARS and not _LINE_END.search(line)


def _blocks(raw: str) -> list[str]:
    """줄 길이 때문에 끊긴 줄은 이어 붙이고, 짧은 제목 줄은 본문과 섞이지 않게 따로 뗀다."""
    blocks: list[str] = []
    buffer: list[str] = []
    for line in (_SPACES.sub(" ", ln).strip() for ln in raw.splitlines()):
        if not line:
            continue
        if _is_heading(line):
            if buffer:
                blocks.append(" ".join(buffer))
                buffer = []
            blocks.append(line)
        else:
            buffer.append(line)
    if buffer:
        blocks.append(" ".join(buffer))
    return blocks
