# KBO Draft Lab

두 사이트는 `data/2026신인드래프트.xlsx`와 `data/2027 KBO 지명_최종.xlsx`의 값만 사용합니다. 외부 데이터/API는 사용하지 않습니다.

## 사이트 버전

- `site/`: 버전 1. 선수를 선택하고 기록과 실제 지명 결과를 확인합니다.
- `site-v2/`: 버전 2. 연도별 전체 선수 기록을 그래프에 표시합니다. 점을 누르면 선수 기록과 실제 지명 결과를 확인할 수 있습니다. 선택한 선수는 주황색, 이전에 확인한 선수는 초록색, 아직 보지 않은 선수는 회색으로 표시합니다.

## 로컬 실행

1. 프로젝트에서 사용할 Python 환경에 `openpyxl`이 설치되어 있는지 확인합니다.
2. 프로젝트 루트에서 `python scripts/export_site_data.py`를 실행해 두 사이트의 데이터를 생성합니다.
3. 버전 1 서버를 `python -m http.server 8000 --directory site`로 실행합니다.
4. 별도 터미널에서 버전 2 서버를 `python -m http.server 8001 --directory site-v2`로 실행합니다.
5. 버전 1은 `http://localhost:8000/`, 버전 2는 `http://localhost:8001/`에서 엽니다.

`openpyxl`이 없다면 `python -m pip install openpyxl`로 설치할 수 있습니다. 차트는 브라우저 기본 SVG로 그립니다.

## 자료 갱신

두 Excel 파일을 수정한 뒤 `python scripts/export_site_data.py`를 다시 실행합니다. 생성 JSON은 두 사이트에 함께 저장됩니다. 생성 파일을 직접 편집하지 않습니다.
