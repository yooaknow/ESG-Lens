import pytest

from app.services.detector import classify_category, detect


@pytest.mark.parametrize(
    ("sentence", "risk_type", "severity"),
    [
        ("당사의 모든 제품은 100% 친환경 소재로 만들어집니다.", "ABSOLUTE", "HIGH"),
        ("생산 공정에서 폐수 제로를 실현하였습니다.", "ABSOLUTE", "HIGH"),
        ("당사는 업계 최고 수준의 ESG 경영 체계를 갖추고 있습니다.", "SUPERLATIVE", "MEDIUM"),
        ("2050년까지 탄소중립을 달성할 것입니다.", "FUTURE", "MEDIUM"),
        ("그린스텝테크는 지구를 생각하는 친환경 기업입니다.", "VAGUE", "MEDIUM"),
    ],
)
def test_detects_risky_expressions(sentence: str, risk_type: str, severity: str) -> None:
    result = detect(sentence)
    assert result is not None
    assert result.risk_type == risk_type
    assert result.severity == severity


@pytest.mark.parametrize(
    "sentence",
    [
        "2025년 사업장 온실가스 배출량은 1,240tCO2eq로 2023년 대비 12% 감축하였습니다.",
        "2025년 이사회는 총 8회 개최되었으며 ESG 안건 3건을 의결하였습니다.",
        "2030년까지 재생에너지 비율을 40%로 확대할 계획입니다.",
    ],
)
def test_ignores_sentences_without_risky_expressions(sentence: str) -> None:
    assert detect(sentence) is None


def test_lowers_severity_when_certification_is_given() -> None:
    result = detect("ISO 14001 인증을 받은 친환경 생산 공정을 운영하고 있습니다.")
    assert result is not None
    assert result.severity == "LOW"
    assert result.has_quantitative_evidence


def test_number_inside_absolute_claim_is_not_evidence() -> None:
    result = detect("모든 포장재는 100% 재활용 소재입니다.")
    assert result is not None
    assert result.severity == "HIGH"
    assert not result.has_quantitative_evidence


def test_offset_claim_reports_every_matched_rule() -> None:
    result = detect("탄소배출권 구매를 통해 본사 사옥의 탄소중립을 실현하였습니다.")
    assert result is not None
    assert result.risk_types == ("ABSOLUTE", "OFFSET")
    assert "탄소배출권 구매" in result.matched_terms


def test_nested_terms_are_listed_once() -> None:
    result = detect("당사의 모든 제품은 100% 친환경 소재로 만들어집니다.")
    assert result is not None
    assert result.matched_terms == ("100% 친환경",)


@pytest.mark.parametrize(
    ("sentence", "category"),
    [
        ("온실가스 배출량을 줄였습니다.", "E"),
        ("협력사와 상생 프로그램을 운영합니다.", "S"),
        ("이사회 중심의 지배구조를 유지합니다.", "G"),
        ("앞으로도 노력하겠습니다.", "ETC"),
    ],
)
def test_classifies_esg_category(sentence: str, category: str) -> None:
    assert classify_category(sentence) == category
