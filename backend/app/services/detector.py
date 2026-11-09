"""그린워싱 의심 문장 1차 탐지 (규칙 기반).

환경부 「친환경 경영활동 표현 및 광고 등에 관한 가이드라인」과 공정거래위원회
「환경 관련 표시·광고에 관한 심사지침」에서 문제 삼는 표현 유형을 정규식 규칙으로 옮겼다.
LLM 판별을 붙이기 전 기준선(baseline)으로 쓰고, 결과마다 규칙 버전을 함께 저장한다.
"""

import re
from dataclasses import dataclass

DETECTOR_VERSION = "rule-v0.1"

SEVERITY_ORDER = {"HIGH": 0, "MEDIUM": 1, "LOW": 2}
_DOWNGRADE = {"HIGH": "MEDIUM", "MEDIUM": "LOW", "LOW": "LOW"}


@dataclass(frozen=True)
class Rule:
    code: str
    label: str
    pattern: re.Pattern[str]
    severity: str
    reason: str
    guidance: str


def _rx(pattern: str) -> re.Pattern[str]:
    return re.compile(pattern, re.IGNORECASE)


RULES: tuple[Rule, ...] = (
    Rule(
        "ABSOLUTE",
        "절대적 표현",
        _rx(
            r"100\s?%\s?(친환경|재활용|재생|무해|천연)"
            r"|완전(히|한)\s?(친환경|무해|제거)"
            r"|무공해|무독성"
            r"|(배출|폐수|폐기물)\s?제로|제로\s?(배출|웨이스트)"
            r"|(탄소\s?중립|넷\s?제로)(을|를)?\s?(달성|실현)(했|하였|한)"
        ),
        "HIGH",
        "절대적이거나 이미 완료되었다는 표현은 전 과정에 대한 근거가 없으면 이해관계자를 오인시킬 수 있습니다.",
        "단정하는 표현 대신 적용 범위와 측정 기준을 함께 밝히세요. 예: 2025년 생산 제품 포장재의 [수치]%를 재생 소재로 전환(출하량 기준)",
    ),
    Rule(
        "SUPERLATIVE",
        "과장 및 최상급 표현",
        _rx(r"(업계|국내|세계)\s?(최초|최고|유일|선도)|최고\s?수준|압도적|독보적"),
        "MEDIUM",
        "비교 대상과 객관적인 근거가 함께 제시되어야 하는 비교 및 최상급 표현입니다.",
        "비교 대상, 기준 시점, 출처를 함께 적고, 객관적인 근거가 없다면 최상급 표현을 빼세요.",
    ),
    Rule(
        "OFFSET",
        "상쇄에 의존한 감축 주장",
        _rx(r"(탄소|온실가스)?\s?배출권\s?(구매|활용)|탄소\s?(상쇄|크레딧)|크레딧\s?(구매|활용)"),
        "MEDIUM",
        "실제 감축이 아니라 배출권이나 크레딧을 통한 상쇄라면 그 사실과 비중을 구분해 밝혀야 합니다.",
        "실제 감축량과 상쇄량을 나누어 적고, 사용한 배출권의 종류와 비중을 밝히세요.",
    ),
    Rule(
        "FUTURE",
        "이행 계획이 불분명한 장기 약속",
        _rx(r"20[3-5]0년까지.{0,30}(달성|실현|전환)(할\s?것|하겠|할\s?계획|할\s?예정|을\s?목표|를\s?목표)"),
        "MEDIUM",
        "장기 목표만 있고 중간 목표나 연도별 이행 계획이 함께 제시되지 않았습니다.",
        "기준 연도, 중간 목표(예: 2030년까지 [수치]% 감축), 연도별 이행 계획을 함께 제시하세요.",
    ),
    Rule(
        "VAGUE",
        "모호하고 포괄적인 표현",
        _rx(
            r"친환경|환경\s?친화|지구를\s?(살리는|생각하는|지키는)|자연\s?(그대로|친화)"
            r"|(녹색|그린|에코)\s?(경영|기업)|지속\s?가능한\s?(제품|기업|경영)"
        ),
        "MEDIUM",
        "적용 범위와 판단 기준 없이 쓰인 포괄적인 환경 표현입니다.",
        "친환경이 가리키는 대상과 근거(인증명, 측정값, 적용 범위)를 구체적으로 적으세요.",
    ),
)

_QUANT = _rx(
    r"\d[\d,]*(\.\d+)?\s?(%|퍼센트|톤|tco2eq|tco2e|kwh|mwh|gwh|㎥|건|명|시간|억\s?원|백만\s?원)"
)
_CERT = _rx(
    r"iso\s?(14001|45001|50001)|환경표지|탄소발자국\s?인증|저탄소\s?제품|gr\s?인증|epd|sbti|제3자\s?검증|외부\s?검증"
)
_PLAN = _rx(r"단계별|중간\s?목표|로드맵|연도별")

_CATEGORY_KEYWORDS = {
    "E": ("탄소", "온실가스", "배출", "에너지", "재생", "친환경", "환경", "폐기물", "폐수", "재활용", "용수", "기후", "넷제로", "공해", "소재"),
    "S": ("안전", "임직원", "근로자", "인권", "협력사", "공급망", "지역사회", "고객", "개인정보", "다양성", "사회공헌", "상생"),
    "G": ("이사회", "윤리", "지배구조", "감사", "주주", "준법", "반부패", "내부통제"),
}


@dataclass(frozen=True)
class Detection:
    severity: str
    risk_type: str
    risk_types: tuple[str, ...]
    matched_terms: tuple[str, ...]
    reason: str
    guidance: str
    category: str
    has_quantitative_evidence: bool


def classify_category(sentence: str) -> str:
    scores = {cat: sum(sentence.count(k) for k in words) for cat, words in _CATEGORY_KEYWORDS.items()}
    best = max(scores, key=lambda cat: scores[cat])
    return best if scores[best] > 0 else "ETC"


def detect(sentence: str) -> Detection | None:
    hits = [(rule, [m.group(0).strip() for m in rule.pattern.finditer(sentence)]) for rule in RULES]
    hits = [(rule, terms) for rule, terms in hits if terms]
    if not hits:
        return None

    # '100% 친환경'의 100%처럼 의심 표현에 포함된 숫자는 근거로 보지 않도록 해당 부분을 지우고 확인한다.
    masked = sentence
    for _rule, found in hits:
        for term in found:
            masked = masked.replace(term, " ")
    has_evidence = bool(_QUANT.search(masked) or _CERT.search(masked))
    has_plan = bool(_PLAN.search(masked))

    rule_severity: dict[str, str] = {}
    for rule, _terms in hits:
        severity = rule.severity
        if has_evidence or (rule.code == "FUTURE" and has_plan):
            severity = _DOWNGRADE[severity]
        rule_severity[rule.code] = severity

    primary_rule, _ = min(hits, key=lambda h: (SEVERITY_ORDER[rule_severity[h[0].code]], RULES.index(h[0])))
    severity = rule_severity[primary_rule.code]

    reasons = [f"[{rule.label}] {rule.reason}" for rule, _terms in hits]
    if has_evidence:
        reasons.append("문장 안에 수치나 인증 근거가 함께 있어 위험도를 한 단계 낮췄습니다. 수치의 출처는 별도로 확인해야 합니다.")
    else:
        reasons.append("문장 안에 이를 뒷받침하는 수치나 인증 근거가 없습니다.")

    found_terms = [term for _rule, found in hits for term in found]
    terms: list[str] = []
    for term in found_terms:
        # '100% 친환경'과 '친환경'처럼 다른 표현 안에 포함된 표현은 한 번만 남긴다.
        covered = any(term != other and term in other for other in found_terms)
        if not covered and term not in terms:
            terms.append(term)

    return Detection(
        severity=severity,
        risk_type=primary_rule.code,
        risk_types=tuple(rule.code for rule, _ in hits),
        matched_terms=tuple(terms),
        reason="\n".join(reasons),
        guidance="\n".join(rule.guidance for rule, _terms in hits),
        category=classify_category(sentence),
        has_quantitative_evidence=has_evidence,
    )
