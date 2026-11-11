"""증빙 파일에서 쪽별 글자를 읽고, LLM에 보낼 본문으로 묶는다.

- 글자 층이 있는 PDF 쪽은 pypdf로 읽는다(무료).
- 글자가 거의 없는 PDF 쪽(스캔)과 사진은 Upstage Document Parse로 읽는다(쪽당 0.01달러).
  스캔 쪽만 골라 새 PDF로 묶어 보내므로 글자가 있는 쪽은 돈을 쓰지 않는다.
- 쪽마다 [파일 1: 이름, 2쪽] 표시를 붙여 LLM이 근거 위치를 적을 수 있게 한다.
- 본문이 길면 파일마다 공평하게 나눠 앞부분만 넣고, 그 사실을 안내 문구(notes)로 남긴다.
"""

import io
import logging
import re
from dataclasses import dataclass, field
from pathlib import Path

from pypdf import PdfReader, PdfWriter

from .document_parse import DocumentParser, ParseUnavailable

logger = logging.getLogger(__name__)

TEXT_PDF = "PDF_TEXT"
TEXT_OCR = "DOCUMENT_PARSE"
TEXT_NONE = "NONE"

# 공백을 뺀 글자 수가 이보다 적은 PDF 쪽은 스캔 쪽으로 보고 문자 인식을 한다.
MIN_PAGE_CHARS = 10
# 검토 한 번에 문자 인식을 하는 최대 쪽 수. 12개월 고지서가 한 달에 2쪽이어도 들어가도록 잡았다.
MAX_OCR_PAGES = 30
# LLM에 보내는 본문의 최대 글자 수
MAX_DOCUMENT_CHARS = 30_000
# 모든 파일을 합쳐 이보다 글자가 적으면 읽을 내용이 없다고 본다.
MIN_TOTAL_CHARS = 20

_BLANK_LINES = re.compile(r"\n{3,}")
_TRAILING_SPACES = re.compile(r"[ \t]+\n")
_WHITESPACE = re.compile(r"\s+")


class EvidenceTextError(Exception):
    """글자를 읽지 못해 검토를 멈춘 경우. 파일별로 어디까지 읽었는지(files)를 함께 담는다."""

    def __init__(self, code: str, message: str, files: list["FileText"]):
        super().__init__(message)
        self.code = code
        self.message = message
        self.files = files


@dataclass(frozen=True)
class StoredFile:
    no: int
    name: str
    path: Path
    kind: str  # pdf 또는 image
    pages: int


@dataclass
class FileText:
    no: int
    name: str
    # 쪽 번호와 글자. 글자가 있는 쪽만 담는다.
    pages: list[tuple[int, str]] = field(default_factory=list)
    used_ocr: bool = False
    unread_pages: list[int] = field(default_factory=list)

    @property
    def chars(self) -> int:
        return sum(len(_WHITESPACE.sub("", text)) for _, text in self.pages)

    @property
    def text_source(self) -> str:
        if not self.pages:
            return TEXT_NONE
        return TEXT_OCR if self.used_ocr else TEXT_PDF


def _normalize(text: str) -> str:
    text = text.replace("\r\n", "\n").replace("\r", "\n")
    text = _TRAILING_SPACES.sub("\n", text)
    return _BLANK_LINES.sub("\n\n", text).strip()


def _visible_chars(text: str) -> int:
    return len(_WHITESPACE.sub("", text))


def _page_ranges(pages: list[int]) -> str:
    """[1, 2, 3, 5] → '1~3쪽, 5쪽'"""
    ranges: list[str] = []
    start = prev = None
    for page in sorted(pages):
        if start is None:
            start = prev = page
        elif page == prev + 1:
            prev = page
        else:
            ranges.append(f"{start}쪽" if start == prev else f"{start}~{prev}쪽")
            start = prev = page
    if start is not None:
        ranges.append(f"{start}쪽" if start == prev else f"{start}~{prev}쪽")
    return ", ".join(ranges)


class _Ocr:
    """검토 한 번 동안 문자 인식 쪽 수 한도와 실패 상태를 함께 관리한다."""

    def __init__(self, parser: DocumentParser | None):
        self.parser = parser
        self.budget = MAX_OCR_PAGES
        self.error: ParseUnavailable | None = None
        self.over_budget = False

    @property
    def available(self) -> bool:
        return self.parser is not None and self.error is None

    def take(self, count: int) -> int:
        allowed = min(count, self.budget)
        self.budget -= allowed
        if allowed < count:
            self.over_budget = True
        return allowed

    def parse(self, content: bytes, filename: str) -> dict[int, str] | None:
        """실패하면 None. 키가 없거나 서버가 막힌 경우가 대부분이므로 한 번 실패하면 더 부르지 않는다."""
        assert self.parser is not None
        try:
            return self.parser.parse(content, filename)
        except ParseUnavailable as exc:
            logger.warning("문자 인식 실패 [%s] %s", exc.code, exc.message)
            self.error = exc
            return None


def _read_pdf(file: StoredFile, ocr: _Ocr) -> FileText:
    result = FileText(no=file.no, name=file.name)
    try:
        reader = PdfReader(file.path)
        raw_pages = []
        for page in reader.pages:
            try:
                raw_pages.append(_normalize(page.extract_text() or ""))
            except Exception:  # 쪽 하나가 깨져도 나머지 쪽은 읽는다.
                raw_pages.append("")
    except Exception:
        logger.warning("PDF를 읽지 못했습니다: %s", file.name, exc_info=True)
        result.unread_pages = list(range(1, file.pages + 1))
        return result

    texts = dict(enumerate(raw_pages, start=1))
    scan_pages = [no for no, text in texts.items() if _visible_chars(text) < MIN_PAGE_CHARS]
    if scan_pages and ocr.available:
        allowed = ocr.take(len(scan_pages))
        targets = scan_pages[:allowed]
        if targets:
            writer = PdfWriter()
            for no in targets:
                writer.add_page(reader.pages[no - 1])
            buffer = io.BytesIO()
            writer.write(buffer)
            parsed = ocr.parse(buffer.getvalue(), f"file{file.no}_scan.pdf")
            if parsed is not None:
                result.used_ocr = True
                for sub_no, original_no in enumerate(targets, start=1):
                    ocr_text = _normalize(parsed.get(sub_no, ""))
                    if _visible_chars(ocr_text) > _visible_chars(texts[original_no]):
                        texts[original_no] = ocr_text

    for no, text in texts.items():
        if text:
            result.pages.append((no, text))
    result.unread_pages = [no for no in scan_pages if not texts[no]]
    return result


def _read_image(file: StoredFile, ocr: _Ocr) -> FileText:
    result = FileText(no=file.no, name=file.name, unread_pages=[1])
    if not ocr.available or not ocr.take(1):
        return result
    parsed = ocr.parse(file.path.read_bytes(), f"file{file.no}{file.path.suffix.lower()}")
    if parsed is None:
        return result
    result.used_ocr = True
    # 사진 한 장은 1쪽으로 본다.
    text = _normalize("\n".join(parsed[p] for p in sorted(parsed)))
    if text:
        result.pages.append((1, text))
        result.unread_pages = []
    return result


def read_files(files: list[StoredFile], parser: DocumentParser | None) -> tuple[list[FileText], list[str]]:
    """파일별 글자와 안내 문구를 돌려준다.

    문자 인식이 필요한데 할 수 없어서 통째로 읽지 못한 파일이 있으면 OCR_UNAVAILABLE,
    모든 파일에서 글자를 거의 찾지 못하면 NO_TEXT 오류를 낸다.
    """
    ocr = _Ocr(parser)
    results = [(_read_image if f.kind == "image" else _read_pdf)(f, ocr) for f in files]

    ocr_blocked = parser is None or ocr.error is not None
    if ocr_blocked and any(not r.pages and r.unread_pages for r in results):
        if parser is None:
            message = "AI 검토가 꺼져 있어 스캔 문서나 사진의 글자를 읽을 수 없습니다."
        else:
            message = ocr.error.message
        raise EvidenceTextError("OCR_UNAVAILABLE", message, results)

    if sum(r.chars for r in results) < MIN_TOTAL_CHARS:
        raise EvidenceTextError(
            "NO_TEXT",
            "올린 파일에서 읽을 수 있는 글자를 찾지 못했습니다. 글자가 선명하게 보이는 파일인지 확인해 주세요.",
            results,
        )

    notes: list[str] = []
    for r in results:
        if not r.unread_pages:
            continue
        if r.pages:
            notes.append(f"파일 {r.no}의 {_page_ranges(r.unread_pages)}에서 글자를 읽지 못했습니다.")
        else:
            notes.append(f"파일 {r.no}({_safe_name(r.name)})의 글자를 읽지 못해 검토에서 뺐습니다.")
    if ocr.over_budget:
        notes.append(f"문자 인식은 검토 한 번에 {MAX_OCR_PAGES}쪽까지만 해서 일부 스캔 쪽은 읽지 않았습니다.")
    return results, notes


def _safe_name(name: str) -> str:
    """파일 이름이 위치 표시([ ])를 깨거나 지시문처럼 길어지지 않게 다듬는다."""
    name = _WHITESPACE.sub(" ", name).replace("[", "(").replace("]", ")").strip()
    return name[:80] or "이름 없음"


def _file_block(file: FileText) -> str:
    name = _safe_name(file.name)
    parts = [f"[파일 {file.no}: {name}, {page}쪽]\n{text}" for page, text in file.pages]
    block = "\n\n".join(parts)
    # 본문이 <documents> 구역을 닫거나 새로 여는 것처럼 보이지 않게 한다.
    return block.replace("<documents>", "(documents)").replace("</documents>", "(/documents)")


def build_documents(files: list[FileText], max_chars: int = MAX_DOCUMENT_CHARS) -> tuple[str, list[int]]:
    """LLM에 보낼 본문과, 길어서 뒷부분을 자른 파일 번호를 돌려준다.

    전체가 길면 파일마다 같은 몫을 나눠 주고, 몫보다 짧은 파일이 남긴 글자 수는 나머지 파일에 다시 나눈다.
    그래야 고지서처럼 파일 여러 개가 모두 조금씩이라도 들어간다.
    """
    blocks = {f.no: _file_block(f) for f in files if f.pages}
    if sum(len(b) for b in blocks.values()) <= max_chars:
        return "\n\n".join(blocks.values()), []

    allowance: dict[int, int] = {}
    remaining = max_chars
    ordered = sorted(blocks.items(), key=lambda item: len(item[1]))
    for i, (no, block) in enumerate(ordered):
        share = remaining // (len(ordered) - i)
        allowance[no] = min(len(block), share)
        remaining -= allowance[no]

    truncated: list[int] = []
    out: list[str] = []
    for no, block in blocks.items():
        if len(block) > allowance[no]:
            truncated.append(no)
            block = block[: allowance[no]].rstrip() + "\n(이 파일의 나머지 부분은 길어서 생략했습니다)"
        out.append(block)
    return "\n\n".join(out), truncated
