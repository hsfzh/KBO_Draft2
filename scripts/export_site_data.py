"""Create the website's derived JSON using only the two supplied workbooks."""

from __future__ import annotations

import json
import math
import re
from pathlib import Path
from typing import Any

from openpyxl import load_workbook


ROOT = Path(__file__).resolve().parents[1]
OUTPUTS = (
    ROOT / "site" / "data" / "draft-data.json",
    ROOT / "site-v2" / "data" / "draft-data.json",
)

WORKBOOKS = [
    {
        "year": 2026,
        "file": ROOT / "data" / "2026신인드래프트.xlsx",
        "draft_sheet": "2026 KBO 신인 드래프트",
        "analysis_sheet": "분석",
        "record_sheet": "고교기록_통산기록(2023-2025)",
    },
    {
        "year": 2027,
        "file": ROOT / "data" / "2027 KBO 지명_최종.xlsx",
        "draft_sheet": "2027 KBO 신인 드래프트",
        "analysis_sheet": "분석",
        "record_sheet": "고교기록_통산기록(2024-2026)",
    },
]

REQUIRED_DRAFT = ("성명", "순번", "소속", "팀")
REQUIRED_ANALYSIS = (
    "성명",
    "순번",
    "평균자책점",
    "이닝",
    "타자",
    "볼넷",
    "탈삼진",
    "WHIP",
    "탈삼진율",
    "볼넷률",
)
REQUIRED_RECORD = ("성명", "소속", "평균자책점", "이닝", "타자", "볼넷", "탈삼진", "WHIP")


def table_rows(workbook: Any, sheet_name: str, required_headers: tuple[str, ...]) -> list[dict[str, Any]]:
    if sheet_name not in workbook.sheetnames:
        raise ValueError(f"시트를 찾을 수 없습니다: {sheet_name}")
    rows = workbook[sheet_name].iter_rows(values_only=True)
    try:
        headers = next(rows)
    except StopIteration as exc:
        raise ValueError(f"시트가 비어 있습니다: {sheet_name}") from exc
    positions = {str(value).strip(): index for index, value in enumerate(headers) if value is not None}
    missing = [header for header in required_headers if header not in positions]
    if missing:
        raise ValueError(f"{sheet_name}에서 필수 열을 찾을 수 없습니다: {', '.join(missing)}")

    result = []
    for values in rows:
        if not values or all(value is None for value in values):
            continue
        result.append({header: values[index] if index < len(values) else None for header, index in positions.items()})
    return result


def clean_text(value: Any, label: str) -> str:
    if value is None:
        raise ValueError(f"필수 텍스트 값이 비어 있습니다: {label}")
    text = str(value).strip()
    if not text:
        raise ValueError(f"필수 텍스트 값이 비어 있습니다: {label}")
    return text


def number(value: Any, label: str) -> int | float:
    if value is None or isinstance(value, bool):
        raise ValueError(f"필수 숫자 값이 비어 있습니다: {label}")
    try:
        parsed = float(value)
    except (TypeError, ValueError) as exc:
        raise ValueError(f"숫자로 읽을 수 없는 값입니다 ({label}): {value!r}") from exc
    if not math.isfinite(parsed):
        raise ValueError(f"유한한 숫자가 아닙니다 ({label}): {value!r}")
    return int(parsed) if parsed.is_integer() else parsed


def display_raw(value: Any, label: str) -> str:
    if value is None or not str(value).strip():
        raise ValueError(f"필수 원표기 값이 비어 있습니다: {label}")
    return str(value).strip()


def record_has_stats(row: dict[str, Any] | None) -> bool:
    if row is None:
        return False
    return any(row.get(header) not in (None, "") for header in ("평균자책점", "이닝", "타자", "WHIP"))


def extract_year(config: dict[str, Any]) -> dict[str, Any]:
    workbook_path: Path = config["file"]
    if not workbook_path.is_file():
        raise FileNotFoundError(f"워크북이 없습니다: {workbook_path}")

    # data_only=True reads values cached in the provided workbook. It does not
    # follow the external workbook references present in some formula cells.
    workbook = load_workbook(workbook_path, data_only=True, read_only=True)
    try:
        draft_rows = table_rows(workbook, config["draft_sheet"], REQUIRED_DRAFT)
        analysis_rows = table_rows(workbook, config["analysis_sheet"], REQUIRED_ANALYSIS)
        record_rows = table_rows(workbook, config["record_sheet"], REQUIRED_RECORD)

        drafts: dict[tuple[int, str], dict[str, Any]] = {}
        for row in draft_rows:
            name = clean_text(row["성명"], "드래프트 선수명")
            pick = int(number(row["순번"], f"{name} 지명 순번"))
            key = (pick, name)
            if key in drafts:
                raise ValueError(f"드래프트 시트에 중복 순번·이름 조합이 있습니다: {key}")
            drafts[key] = {
                "name": name,
                "pick": pick,
                "school": clean_text(row["소속"], f"{name} 소속"),
                "team": clean_text(row["팀"], f"{name} 지명 구단"),
            }

        records: dict[tuple[str, str], dict[str, Any]] = {}
        for row in record_rows:
            name = clean_text(row["성명"], "고교 기록 선수명")
            school = clean_text(row["소속"], f"{name} 기록 소속")
            key = (name, school)
            if key in records:
                raise ValueError(f"고교 기록 시트에 중복 이름·소속 조합이 있습니다: {key}")
            records[key] = row

        players = []
        seen_analysis_keys: set[tuple[int, str]] = set()
        for row in analysis_rows:
            name = clean_text(row["성명"], "분석 시트 선수명")
            pick = int(number(row["순번"], f"{name} 분석 시트 순번"))
            key = (pick, name)
            if key in seen_analysis_keys:
                raise ValueError(f"분석 시트에 중복 순번·이름 조합이 있습니다: {key}")
            seen_analysis_keys.add(key)
            draft = drafts.get(key)
            if draft is None:
                raise ValueError(f"분석 행을 같은 워크북의 드래프트 행과 연결할 수 없습니다: {key}")

            record = records.get((name, draft["school"]))
            if not record or not record_has_stats(record):
                raise ValueError(f"분석 행에 대응하는 고교 기록이 없습니다: {name} / {draft['school']}")

            metrics = {
                "era": number(row["평균자책점"], f"{name} ERA"),
                "battersFaced": number(row["타자"], f"{name} 상대 타자"),
                "walks": number(row["볼넷"], f"{name} 볼넷"),
                "strikeouts": number(row["탈삼진"], f"{name} 탈삼진"),
                "whip": number(row["WHIP"], f"{name} WHIP"),
                "strikeoutRate": number(row["탈삼진율"], f"{name} 탈삼진율"),
                "walkRate": number(row["볼넷률"], f"{name} 볼넷률"),
                "inningsRaw": display_raw(row["이닝"], f"{name} 이닝"),
            }
            players.append(
                {
                    "id": f"{config['year']}-{pick:03d}",
                    "name": name,
                    "school": draft["school"],
                    "team": draft["team"],
                    "pick": pick,
                    **metrics,
                }
            )

        missing_keys = set(drafts) - seen_analysis_keys
        excluded_without_stats = []
        for pick, name in sorted(missing_keys):
            draft = drafts[(pick, name)]
            record = records.get((name, draft["school"]))
            if record_has_stats(record):
                raise ValueError(
                    f"고교 기록이 있는데 분석 시트에서 제외된 선수가 있습니다: {name} / {draft['school']}"
                )
            excluded_without_stats.append({"pick": pick, "name": name, "school": draft["school"]})

        period_match = re.search(r"\((\d{4}-\d{4})\)", config["record_sheet"])
        record_period = period_match.group(1) if period_match else "워크북에 기간 정의 없음"
        return {
            "year": config["year"],
            "recordPeriod": record_period,
            "draftedCount": len(drafts),
            "analyzedCount": len(players),
            "excludedNoStatsCount": len(excluded_without_stats),
            "players": sorted(players, key=lambda player: (player["name"], player["school"], player["pick"])),
        }
    finally:
        workbook.close()


def main() -> None:
    dataset = {
        "title": "고교 투수 성적과 KBO 신인 드래프트 지명 순번",
        "sourcePolicy": "data 폴더의 두 Excel 파일에서 파생됨. 외부 데이터/API를 사용하지 않음.",
        "years": [extract_year(config) for config in WORKBOOKS],
    }
    serialized = json.dumps(dataset, ensure_ascii=False, indent=2) + "\n"
    for output in OUTPUTS:
        output.parent.mkdir(parents=True, exist_ok=True)
        output.write_text(serialized, encoding="utf-8")
    for year in dataset["years"]:
        print(
            f"{year['year']}: 드래프트 {year['draftedCount']}명 / 비교 표본 {year['analyzedCount']}명 / "
            f"기록 없음 제외 {year['excludedNoStatsCount']}명"
        )
    for output in OUTPUTS:
        print(f"생성: {output.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
