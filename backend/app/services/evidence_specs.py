"""AI 증빙 검토를 지원하는 증빙(진단 문항과 증빙 체크의 쌍)과 서류별 요구사항.

자가진단에서 증빙을 체크만 해도 확인됨이 되던 문제를 보완하려고, 실제 서류를 올리면 요구사항별로 읽어 본다.
MVP는 문항 6개, 서류 5종이다. 화면은 item_id와 check_id로 증빙을 찾고 요구사항의 id와 label을 보여 준다.

요구사항 id `doc`은 모든 서류에 두며 "요청한 종류의 서류가 맞는가"를 뜻한다. LLM 응답의 document_type_ok와 같은 뜻이다.
"직전 연도"는 실행 시점의 올해에서 1을 뺀 해다. 그래서 요구사항 설명(instruction)은 날짜를 받아 만든다.
"""

from dataclasses import dataclass
from datetime import date

DOC_REQUIREMENT_ID = "doc"


@dataclass(frozen=True)
class Requirement:
    id: str
    label: str
    # LLM에게만 보내는 확인 방법. 화면에는 label만 보인다.
    instruction: str


@dataclass(frozen=True)
class EvidenceSpec:
    item_id: str
    check_id: str
    doc_type: str
    doc_label: str
    requirements: tuple[Requirement, ...]

    @property
    def requirement_ids(self) -> list[str]:
        return [r.id for r in self.requirements]


def _doc(label: str, instruction: str) -> Requirement:
    return Requirement(DOC_REQUIREMENT_ID, label, instruction)


def _work_rules_doc() -> Requirement:
    return _doc("취업규칙", "서류가 회사의 취업규칙(근로조건과 복무 규율을 정한 규칙)인지 확인합니다.")


def evidence_specs(today: date | None = None) -> list[EvidenceSpec]:
    today = today or date.today()
    prev = today.year - 1
    today_text = today.isoformat()
    return [
        EvidenceSpec(
            item_id="E-3-2",
            check_id="bills",
            doc_type="energy_bills",
            doc_label="전기, 가스 요금 고지서(또는 사용량 기록)",
            requirements=(
                _doc(
                    "전기 또는 가스 요금 고지서",
                    "서류가 전기 또는 가스 요금 고지서(청구서)이거나, 에너지 공급사에서 받은 사용량 기록인지 확인합니다.",
                ),
                Requirement(
                    "months",
                    "직전 연도 12개월분",
                    f"{prev}년 1월부터 12월까지 12개월분이 모두 있는지 확인합니다. 달마다 사용 기간(사용월)을 기준으로 보고, "
                    "사용월이 없으면 청구월로 봅니다. 확인한 달은 months_found에 빠짐없이 적습니다. "
                    "빠진 달은 서버가 months_found로 다시 계산합니다.",
                ),
                Requirement(
                    "usage",
                    "달마다 사용량 기재",
                    "달마다 전기 사용량(kWh)이나 가스 사용량(m³, MJ 등) 숫자가 적혀 있는지 확인합니다. 요금만 있고 사용량이 없으면 NOT_MET입니다.",
                ),
            ),
        ),
        EvidenceSpec(
            item_id="S-5-1",
            check_id="report",
            doc_type="work_env_report",
            doc_label="작업환경측정 결과보고서",
            requirements=(
                _doc("작업환경측정 결과보고서", "서류가 산업안전보건법에 따른 작업환경측정 결과보고서(또는 결과표)인지 확인합니다."),
                Requirement(
                    "date",
                    "최근 측정 일자",
                    f"측정 일자가 {prev}년이거나 오늘({today_text}) 기준 최근 1년 이내인지 확인하고, detail에 측정 일자를 적습니다.",
                ),
                Requirement("agency", "측정 기관 기재", "측정을 한 기관(지정 측정기관)의 이름이 적혀 있는지 확인합니다."),
                Requirement(
                    "results",
                    "유해인자별 결과와 노출기준 초과 여부",
                    "유해인자(소음, 분진, 화학물질 등)별 측정 결과와 노출기준 초과 여부가 적혀 있는지 확인합니다. "
                    "노출기준을 넘은 항목이 있으면 detail에 적습니다.",
                ),
            ),
        ),
        EvidenceSpec(
            item_id="S-6-2",
            check_id="selfInspection",
            doc_type="fire_inspection",
            doc_label="소방시설 자체점검 결과보고서",
            requirements=(
                _doc(
                    "소방시설 자체점검 결과보고서",
                    "서류가 소방시설 자체점검(작동점검 또는 종합점검) 실시 결과보고서인지 확인합니다.",
                ),
                Requirement(
                    "date",
                    "최근 1년 이내 점검",
                    f"점검 일자가 오늘({today_text}) 기준 최근 1년 이내인지 확인하고, detail에 점검 일자를 적습니다.",
                ),
                Requirement(
                    "inspector",
                    "점검자 기재",
                    "점검한 사람이나 업체(소방시설관리업자 또는 소방안전관리자)가 적혀 있는지 확인합니다.",
                ),
                Requirement(
                    "findings",
                    "불량 사항과 조치 기재",
                    "점검 결과로 불량 사항과 그 조치(또는 조치 계획)가 적혀 있는지 확인합니다. 불량 사항이 없다고 분명히 적혀 있으면 MET입니다.",
                ),
            ),
        ),
        EvidenceSpec(
            item_id="S-2-2",
            check_id="rules",
            doc_type="work_rules",
            doc_label="취업규칙 (강제근로 금지)",
            requirements=(
                _work_rules_doc(),
                Requirement(
                    "forced_labor",
                    "강제근로 금지 조항",
                    "폭행, 협박, 감금 등 근로자의 자유의사에 어긋나는 근로 강요를 금지하는 조항이 있는지 확인하고, 조항 번호를 detail에 적습니다.",
                ),
            ),
        ),
        EvidenceSpec(
            item_id="S-2-4",
            check_id="rules",
            doc_type="work_rules",
            doc_label="취업규칙 (근로시간)",
            requirements=(
                _work_rules_doc(),
                Requirement(
                    "hours",
                    "소정근로시간 조항",
                    "1일과 1주의 소정근로시간을 정한 조항이 있는지 확인하고, 시간과 조항 번호를 detail에 적습니다.",
                ),
                Requirement(
                    "overtime",
                    "연장근로 조항",
                    "연장근로에 관한 조항(당사자 합의 같은 절차나 1주 12시간 같은 한도)이 있는지 확인합니다.",
                ),
            ),
        ),
        EvidenceSpec(
            item_id="G-1-1",
            check_id="code",
            doc_type="ethics_code",
            doc_label="윤리규범 또는 행동강령",
            requirements=(
                _doc("윤리규범 또는 행동강령", "서류가 회사의 윤리규범, 윤리강령, 행동강령 중 하나인지 확인합니다."),
                Requirement(
                    "gifts",
                    "금품, 향응 수수 금지 조항",
                    "금품, 향응, 접대를 주고받는 것을 금지하는 것과 같은 윤리 기준 조항이 있는지 확인합니다.",
                ),
                Requirement(
                    "effective",
                    "시행일 또는 승인 표시",
                    "시행일(제정일)이나 대표이사 등 경영진의 승인 표시가 있는지 확인합니다.",
                ),
            ),
        ),
    ]


def find_spec(item_id: str, check_id: str, today: date | None = None) -> EvidenceSpec | None:
    return next((s for s in evidence_specs(today) if s.item_id == item_id and s.check_id == check_id), None)
