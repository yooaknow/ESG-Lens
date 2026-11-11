import os
from pathlib import Path

import pytest

from app.config import load_env_file


@pytest.fixture
def clean_env(monkeypatch: pytest.MonkeyPatch) -> pytest.MonkeyPatch:
    for name in ("ESG_TEST_KEY", "ESG_TEST_QUOTED", "ESG_TEST_EXPORTED", "ESG_TEST_EMPTY", "ESG_TEST_KEPT"):
        monkeypatch.delenv(name, raising=False)
    return monkeypatch


def test_env_file_is_loaded_without_overriding(tmp_path: Path, clean_env: pytest.MonkeyPatch) -> None:
    env_file = tmp_path / ".env"
    env_file.write_text(
        "# 주석은 건너뛴다\n"
        "ESG_TEST_KEY=plain-value\n"
        'ESG_TEST_QUOTED="quoted value"\n'
        "export ESG_TEST_EXPORTED=exported\n"
        "ESG_TEST_EMPTY=\n"
        "ESG_TEST_KEPT=from-file\n"
        "잘못된 줄\n",
        encoding="utf-8",
    )
    clean_env.setenv("ESG_TEST_KEPT", "from-terminal")

    loaded = load_env_file(env_file)

    assert os.environ["ESG_TEST_KEY"] == "plain-value"
    assert os.environ["ESG_TEST_QUOTED"] == "quoted value"
    assert os.environ["ESG_TEST_EXPORTED"] == "exported"
    assert "ESG_TEST_EMPTY" not in os.environ  # 빈 값은 넣지 않는다
    assert os.environ["ESG_TEST_KEPT"] == "from-terminal"  # 터미널 값이 먼저다
    assert sorted(loaded) == ["ESG_TEST_EXPORTED", "ESG_TEST_KEY", "ESG_TEST_QUOTED"]
    for name in loaded:
        clean_env.delenv(name)


def test_missing_env_file_is_ignored(tmp_path: Path) -> None:
    assert load_env_file(tmp_path / "없는파일.env") == []
