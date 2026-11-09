"""기능 검증용 가상 ESG 보고서 PDF를 만든다.

실제 기업과 무관한 가상의 기업 '그린스텝테크'를 가정하고, 탐지되어야 하는 문장과
탐지되지 않아야 하는 문장(수치 근거가 있는 문장)을 섞어 작성했다.

사용법: python scripts/make_sample_report.py [출력 경로] [--font 글꼴 경로]
"""

import argparse
from pathlib import Path

from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import mm
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import PageBreak, Paragraph, SimpleDocTemplate, Spacer

DEFAULT_OUT = Path(__file__).resolve().parent.parent / "samples" / "sample_esg_report_2025.pdf"
DEFAULT_FONT = Path("C:/Windows/Fonts/malgun.ttf")

PAGES = [
    (
        "CEO 메시지",
        [
            "그린스텝테크는 지구를 생각하는 친환경 기업으로서 모든 사업 과정에서 환경을 최우선으로 고려하고 있습니다.",
            "당사는 업계 최고 수준의 ESG 경영 체계를 갖추고 있습니다.",
            "2050년까지 탄소중립을 달성할 것입니다.",
            "앞으로도 이해관계자와의 소통을 바탕으로 책임 있는 경영을 이어가겠습니다.",
        ],
    ),
    (
        "환경",
        [
            "2025년 사업장 온실가스 배출량은 1,240tCO2eq로 2023년 대비 12% 감축하였습니다.",
            "당사의 모든 제품은 100% 친환경 소재로 만들어집니다.",
            "생산 공정에서 폐수 제로를 실현하였습니다.",
            "2025년 재생에너지 사용 비율은 18%이며, 2030년까지 40%로 확대할 계획입니다.",
            "탄소배출권 구매를 통해 본사 사옥의 탄소중립을 실현하였습니다.",
            "ISO 14001 인증을 받은 친환경 생산 공정을 운영하고 있습니다.",
            "독보적인 기술로 국내 유일의 무공해 공장을 운영합니다.",
        ],
    ),
    (
        "사회 및 지배구조",
        [
            "임직원의 안전을 위해 2025년 안전보건 교육을 1인당 연 16시간 실시하였습니다.",
            "협력사와 함께 업계 최초로 공급망 ESG 상생 프로그램을 운영하였습니다.",
            "지속가능한 경영을 위해 이사회 중심의 투명한 지배구조를 유지하고 있습니다.",
            "2025년 이사회는 총 8회 개최되었으며 ESG 안건 3건을 의결하였습니다.",
        ],
    ),
]


def build(out: Path, font_path: Path) -> Path:
    pdfmetrics.registerFont(TTFont("KR", str(font_path)))
    title = ParagraphStyle("title", fontName="KR", fontSize=18, leading=26, spaceAfter=6)
    note = ParagraphStyle("note", fontName="KR", fontSize=9, leading=14, textColor="#666666")
    heading = ParagraphStyle("heading", fontName="KR", fontSize=14, leading=22, spaceBefore=4, spaceAfter=10)
    body = ParagraphStyle("body", fontName="KR", fontSize=11, leading=19, spaceAfter=8)

    story = [
        Paragraph("그린스텝테크 2025 지속가능경영보고서", title),
        Paragraph("본 문서는 ESG-Lens 기능 검증을 위해 작성한 가상의 샘플 보고서이며 실제 기업과 관련이 없습니다.", note),
        Spacer(1, 10 * mm),
    ]
    for i, (section, sentences) in enumerate(PAGES):
        if i > 0:
            story.append(PageBreak())
        story.append(Paragraph(section, heading))
        story.extend(Paragraph(s, body) for s in sentences)

    out.parent.mkdir(parents=True, exist_ok=True)
    SimpleDocTemplate(str(out), pagesize=A4, title="그린스텝테크 2025 지속가능경영보고서 (샘플)").build(story)
    return out


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("out", nargs="?", type=Path, default=DEFAULT_OUT)
    parser.add_argument("--font", type=Path, default=DEFAULT_FONT)
    args = parser.parse_args()
    print(build(args.out, args.font))
