"""PDF 보고서에서 페이지 번호가 붙은 문장 목록을 만든다."""

import re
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

    sentences: list[Sentence] = []
    for page_no, raw in enumerate(pages, start=1):
        for block in _blocks(raw):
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
