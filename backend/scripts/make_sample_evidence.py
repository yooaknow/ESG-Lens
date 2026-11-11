"""AI 증빙 검토 기능 검증용 가상 서류를 만든다.

실제 기업, 기관과 무관한 가상의 기업 '그린스텝테크'를 가정했고, 모든 쪽에 "기능 검증용 가상 서류"라고 적는다.

- electricity_bills_2025.pdf: 2025년 전기요금 청구서 9개월분(3월, 7월, 11월분이 빠짐). 한 쪽에 한 달씩
- work_env_report_2025.pdf: 2025년 상반기 작업환경측정 결과보고서(측정 기관, 측정 일자, 유해인자별 결과)
- work_rules.pdf: 취업규칙(강제근로 금지, 근로시간, 연장근로 조항)
- electricity_bill_2025_01.png: 1월분 청구서를 그림으로 그린 파일(문자 인식 경로 확인용)

사용법: python scripts/make_sample_evidence.py [출력 폴더] [--font 글꼴 경로] [--bold-font 굵은 글꼴 경로]
"""

import argparse
from dataclasses import dataclass
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import mm
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import PageBreak, Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

DEFAULT_OUT = Path(__file__).resolve().parent.parent / "samples" / "evidence"
DEFAULT_FONT = Path("C:/Windows/Fonts/malgun.ttf")
DEFAULT_BOLD_FONT = Path("C:/Windows/Fonts/malgunbd.ttf")

COMPANY = "(주)그린스텝테크"
ADDRESS = "경기도 가상시 녹색산업로 123 (기능 검증용 가상 주소)"
BANNER = "기능 검증용 가상 서류  |  ESG-Lens 시험용으로 만든 문서이며 실제 기업, 기관과 관련이 없습니다."

# 3월, 7월, 11월분은 일부러 뺐다.
MONTHLY_KWH = {1: 52480, 2: 49310, 4: 45120, 5: 47860, 6: 53940, 8: 58270, 9: 51630, 10: 46950, 12: 54180}
CONTRACT_KW = 300
BASIC_RATE = 8320  # 원/kW, 가상 단가
ENERGY_RATE = 160  # 원/kWh, 가상 단가
DAYS = {1: 31, 2: 28, 3: 31, 4: 30, 5: 31, 6: 30, 7: 31, 8: 31, 9: 30, 10: 31, 11: 30, 12: 31}


@dataclass(frozen=True)
class Bill:
    month: int
    kwh: int

    @property
    def rows(self) -> list[tuple[str, str]]:
        basic = CONTRACT_KW * BASIC_RATE
        energy = self.kwh * ENERGY_RATE
        vat = round((basic + energy) * 0.1)
        due_month = self.month % 12 + 1
        due_year = 2025 if self.month < 12 else 2026
        return [
            ("고객명", COMPANY),
            ("고객번호", "09-0000-1234 (가상)"),
            ("사용장소", ADDRESS),
            ("계약종별", "산업용(을) 고압A 선택II"),
            ("계약전력", f"{CONTRACT_KW}kW"),
            ("사용기간", f"2025.{self.month:02d}.01 ~ 2025.{self.month:02d}.{DAYS[self.month]}"),
            ("당월 사용량", f"{self.kwh:,} kWh"),
            ("기본요금", f"{basic:,}원"),
            ("전력량요금", f"{energy:,}원"),
            ("부가가치세", f"{vat:,}원"),
            ("청구금액", f"{basic + energy + vat:,}원"),
            ("납부기한", f"{due_year}.{due_month:02d}.25"),
        ]

    @property
    def title(self) -> str:
        return f"전기요금 청구서 (2025년 {self.month}월분)"


BILLS = [Bill(month, kwh) for month, kwh in MONTHLY_KWH.items()]

WORK_ENV_INFO = [
    ("사업장명", COMPANY),
    ("소재지", ADDRESS),
    ("업종", "자동차 부품 제조업"),
    ("근로자 수", "48명"),
    ("측정 구분", "2025년 상반기 정기측정"),
    ("측정 기간", "2025년 6월 10일 ~ 2025년 6월 11일"),
    ("측정 기관", "가상산업보건연구원 (기능 검증용 가상 기관)"),
    ("보고서 작성일", "2025년 7월 2일"),
]
WORK_ENV_RESULTS = [
    ("공정(부서)", "유해인자", "측정치", "노출기준", "단위", "초과 여부"),
    ("프레스 1라인", "소음", "87.2", "90", "dB(A)", "미초과"),
    ("프레스 2라인", "소음", "91.5", "90", "dB(A)", "초과"),
    ("용접", "용접흄", "1.2", "5", "mg/m³", "미초과"),
    ("연마", "산화철 분진", "2.1", "5", "mg/m³", "미초과"),
    ("도장", "톨루엔", "12.4", "50", "ppm", "미초과"),
]
WORK_ENV_OPINION = [
    "측정 결과 프레스 2라인의 소음(91.5dB(A))이 노출기준(90dB(A))을 초과하였습니다.",
    "해당 공정 근로자에게 청력보호구를 지급하고, 프레스 방음 덮개를 설치(2025년 9월 완료 예정)할 것을 권고합니다.",
    "그 밖의 유해인자는 모두 노출기준 미만으로 측정되었습니다. 다음 정기측정은 2025년 하반기에 실시합니다.",
]

WORK_RULES = [
    ("제1장 총칙", None),
    ("제1조(목적)", "이 규칙은 (주)그린스텝테크(이하 \"회사\"라 한다) 직원의 근로조건과 복무규율에 관한 사항을 정함을 목적으로 한다."),
    ("제2조(적용범위)", "이 규칙은 회사에 근무하는 모든 직원에게 적용한다. 다만, 기간제 직원과 단시간 직원에 관하여 따로 정한 경우에는 그에 따른다."),
    ("제3조(차별금지)", "회사는 직원의 성별, 국적, 신앙, 사회적 신분, 장애, 나이 등을 이유로 근로조건에서 차별하지 아니한다."),
    (
        "제4조(강제근로의 금지)",
        "회사는 폭행, 협박, 감금 그 밖에 정신상 또는 신체상의 자유를 부당하게 구속하는 수단으로써 직원의 자유의사에 어긋나는 근로를 강요하지 아니한다.",
    ),
    ("제2장 채용", None),
    ("제5조(채용)", "회사는 직원을 채용할 때 근로계약서를 작성하고, 임금, 근로시간, 휴일, 연차유급휴가 등 근로조건을 서면으로 명시하여 교부한다."),
    ("제6조(수습기간)", "신규 채용한 직원에게는 3개월의 수습기간을 둘 수 있다."),
    ("제3장 근로시간", None),
    (
        "제7조(근로시간)",
        "① 1주간의 근로시간은 휴게시간을 제외하고 40시간으로 한다. ② 1일의 근로시간은 휴게시간을 제외하고 8시간으로 한다. "
        "③ 시업시각은 09시 00분, 종업시각은 18시 00분으로 하고, 휴게시간은 12시 00분부터 13시 00분까지로 한다.",
    ),
    (
        "제8조(연장근로)",
        "① 회사와 직원이 합의하면 1주간 12시간을 한도로 제7조의 근로시간을 연장할 수 있다. "
        "② 연장근로에 대하여는 통상임금의 100분의 50 이상을 가산하여 지급한다.",
    ),
    ("제9조(휴일)", "주휴일은 일요일로 하고, 근로자의 날과 관공서의 공휴일에 관한 규정에 따른 공휴일을 유급휴일로 한다."),
    ("제4장 임금", None),
    ("제10조(임금의 지급)", "임금은 매월 1일부터 말일까지를 산정기간으로 하여 다음 달 10일에 직원 명의의 계좌로 지급한다."),
    ("부칙", None),
    ("제1조(시행일)", "이 규칙은 2025년 1월 1일부터 시행한다."),
]


def _styles() -> dict[str, ParagraphStyle]:
    return {
        "banner": ParagraphStyle("banner", fontName="KR", fontSize=8.5, leading=12, textColor="#B42318"),
        "title": ParagraphStyle("title", fontName="KR-B", fontSize=18, leading=26, spaceBefore=4, spaceAfter=8),
        "heading": ParagraphStyle("heading", fontName="KR-B", fontSize=13, leading=20, spaceBefore=10, spaceAfter=6),
        "body": ParagraphStyle("body", fontName="KR", fontSize=10.5, leading=17, spaceAfter=6),
        "cell": ParagraphStyle("cell", fontName="KR", fontSize=10, leading=14),
        "small": ParagraphStyle("small", fontName="KR", fontSize=9, leading=13, textColor="#555555"),
    }


def _kv_table(rows: list[tuple[str, str]], styles: dict[str, ParagraphStyle]) -> Table:
    data = [[Paragraph(k, styles["cell"]), Paragraph(v, styles["cell"])] for k, v in rows]
    table = Table(data, colWidths=[38 * mm, 122 * mm])
    table.setStyle(
        TableStyle(
            [
                ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#999999")),
                ("BACKGROUND", (0, 0), (0, -1), colors.HexColor("#F2F4F7")),
                ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                ("TOPPADDING", (0, 0), (-1, -1), 4),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
            ]
        )
    )
    return table


def _doc(out: Path, title: str) -> SimpleDocTemplate:
    return SimpleDocTemplate(
        str(out), pagesize=A4, title=f"{title} (기능 검증용 가상 서류)", leftMargin=22 * mm, rightMargin=22 * mm
    )


def build_bills_pdf(out: Path) -> Path:
    styles = _styles()
    story = []
    for i, bill in enumerate(BILLS):
        if i:
            story.append(PageBreak())
        story += [
            Paragraph(BANNER, styles["banner"]),
            Paragraph(bill.title, styles["title"]),
            Paragraph("공급사: 가상에너지공사 (기능 검증용 가상 기관)", styles["small"]),
            Spacer(1, 6 * mm),
            _kv_table(bill.rows, styles),
            Spacer(1, 6 * mm),
            Paragraph("요금 단가는 기능 검증을 위해 임의로 정한 값입니다.", styles["small"]),
        ]
    _doc(out, "그린스텝테크 2025년 전기요금 청구서").build(story)
    return out


def build_work_env_pdf(out: Path) -> Path:
    styles = _styles()
    results = Table(
        [[Paragraph(c, styles["cell"]) for c in row] for row in WORK_ENV_RESULTS],
        colWidths=[30 * mm, 30 * mm, 20 * mm, 22 * mm, 20 * mm, 22 * mm],
    )
    results.setStyle(
        TableStyle(
            [
                ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#999999")),
                ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#F2F4F7")),
                ("TOPPADDING", (0, 0), (-1, -1), 4),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
            ]
        )
    )
    story = [
        Paragraph(BANNER, styles["banner"]),
        Paragraph("작업환경측정 결과보고서", styles["title"]),
        Paragraph("1. 사업장 및 측정 개요", styles["heading"]),
        _kv_table(WORK_ENV_INFO, styles),
        PageBreak(),
        Paragraph(BANNER, styles["banner"]),
        Paragraph("2. 유해인자별 측정 결과", styles["heading"]),
        results,
        Paragraph("3. 종합 의견", styles["heading"]),
        *[Paragraph(s, styles["body"]) for s in WORK_ENV_OPINION],
        Spacer(1, 8 * mm),
        Paragraph("측정기관: 가상산업보건연구원장 (직인 생략, 가상 서류)", styles["body"]),
    ]
    _doc(out, "그린스텝테크 작업환경측정 결과보고서").build(story)
    return out


def build_work_rules_pdf(out: Path) -> Path:
    styles = _styles()
    story = [
        Paragraph(BANNER, styles["banner"]),
        Paragraph("(주)그린스텝테크 취업규칙", styles["title"]),
    ]
    for heading, text in WORK_RULES:
        if text is None:
            story.append(Paragraph(heading, styles["heading"]))
        else:
            story.append(Paragraph(f"<b>{heading}</b> {text}", styles["body"]))
    _doc(out, "그린스텝테크 취업규칙").build(story)
    return out


def build_bill_png(out: Path, font_path: Path, bold_path: Path, bill: Bill = BILLS[0]) -> Path:
    """A4 비율(150dpi)로 청구서 한 장을 그린다. 문자 인식 경로를 확인하려는 용도다."""
    width, height = 1240, 1754
    image = Image.new("RGB", (width, height), "white")
    draw = ImageDraw.Draw(image)
    font = ImageFont.truetype(str(font_path), 26)
    small = ImageFont.truetype(str(font_path), 21)
    title = ImageFont.truetype(str(bold_path), 44)

    left, y = 110, 110
    draw.text((left, y), "기능 검증용 가상 서류  |  실제 기업, 기관과 관련이 없습니다.", font=small, fill="#B42318")
    y += 60
    draw.text((left, y), bill.title, font=title, fill="black")
    y += 80
    draw.text((left, y), "공급사: 가상에너지공사 (기능 검증용 가상 기관)", font=small, fill="#555555")
    y += 60

    key_width, row_height, right = 260, 64, width - 110
    for key, value in bill.rows:
        draw.rectangle([left, y, left + key_width, y + row_height], fill="#F2F4F7", outline="#999999", width=2)
        draw.rectangle([left + key_width, y, right, y + row_height], outline="#999999", width=2)
        draw.text((left + 16, y + 16), key, font=font, fill="black")
        draw.text((left + key_width + 16, y + 16), value, font=font, fill="black")
        y += row_height
    y += 40
    draw.text((left, y), "요금 단가는 기능 검증을 위해 임의로 정한 값입니다.", font=small, fill="#555555")
    image.save(out, optimize=True)
    return out


def build_all(out_dir: Path, font_path: Path, bold_path: Path) -> list[Path]:
    pdfmetrics.registerFont(TTFont("KR", str(font_path)))
    pdfmetrics.registerFont(TTFont("KR-B", str(bold_path)))
    pdfmetrics.registerFontFamily("KR", normal="KR", bold="KR-B")
    out_dir.mkdir(parents=True, exist_ok=True)
    return [
        build_bills_pdf(out_dir / "electricity_bills_2025.pdf"),
        build_work_env_pdf(out_dir / "work_env_report_2025.pdf"),
        build_work_rules_pdf(out_dir / "work_rules.pdf"),
        build_bill_png(out_dir / "electricity_bill_2025_01.png", font_path, bold_path),
    ]


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("out", nargs="?", type=Path, default=DEFAULT_OUT)
    parser.add_argument("--font", type=Path, default=DEFAULT_FONT)
    parser.add_argument("--bold-font", type=Path, default=DEFAULT_BOLD_FONT)
    args = parser.parse_args()
    for path in build_all(args.out, args.font, args.bold_font):
        print(path)
