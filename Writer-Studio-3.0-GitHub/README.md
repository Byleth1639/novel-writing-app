# Writer Studio 3.0

기존 Writer Studio 2.1 전체 코드에 판타지 설정과 세계지도를 추가했습니다. 이 압축본에는 작품 데이터와 비밀번호가 없습니다.

## 기존 사이트 업데이트

1. 사이트에서 중요한 작품을 각각 백업하고 .wstudio 파일을 내려받습니다. 다른 기기의 편집창을 닫습니다.
2. [GitHub 저장소](https://github.com/Byleth1639/novel-writing-app)에서 main 브랜치의 기존 studio 폴더 바로 위로 이동합니다. 예를 들어 경로가 Studio-2.1 4/studio 라면 Studio-2.1 4 안에서 작업합니다.
3. Add file → Upload files에서 압축을 푼 **studio 폴더 하나**를 끌어 놓고 Commit changes를 누릅니다. 기존 파일을 갱신하면서 새 파일도 추가합니다. 저장소를 삭제할 필요가 없습니다.
4. GitHub의 같은 studio 폴더 안에 cloud.py, fantasy.py, requirements.txt, web/world.js가 있는지 확인합니다. Render의 Root Directory는 저장소 최상단에서 이 폴더까지의 경로와 같아야 합니다. 기존 경로에 덮어쓴 경우 바꾸지 않습니다.
5. 자동 배포가 꺼져 있다면 Render에서 Manual Deploy → Deploy latest commit을 선택합니다. 배포 후 페이지를 새로고침하고 서재 아래쪽에서 3.0을 확인합니다.

## 저장소 최상단에 새로 올릴 때

압축을 푼 폴더 안의 studio 폴더와 render.yaml, README.md를 함께 올립니다. GitHub 첫 화면에서 studio가 보여야 합니다. 이 구조에서만 첨부한 render.yaml을 사용합니다.

- Root Directory는 `studio`
- Build Command는 `pip install -r requirements.txt`
- Start Command는 `gunicorn --bind 0.0.0.0:$PORT --workers 1 --threads 4 --timeout 180 'cloud:render_app()'`
- 기존 Render 서비스의 MONGODB_URI, MONGODB_DB, STUDIO_USER, STUDIO_PASSWORD 및 AI 환경변수를 유지합니다. 새 MongoDB 컬렉션을 직접 만들 필요가 없습니다. 키나 비밀번호는 GitHub에 올리지 마세요.

## 사용 순서

작품을 열고 등장인물과 회차를 먼저 만드세요. 왼쪽 메뉴에 두 기능이 있습니다. 양식마다 추가 저장 또는 변경 저장을 눌러야 합니다. 조회 기준을 특정 회차로 바꾸면 그 시점까지의 기록을 봅니다. 미지정 기록은 처음부터 적용되고 같은 회차는 등록한 순서대로 계산합니다. 기존 설정 노트와 별도로 관리하며 인물과 회차는 기존 항목을 선택합니다.

- 판타지 설정에서 종족과 능력치를 만들고 인물 둘의 전투력을 비교합니다. 표시된 공식과 속성 상성에 따른 참고 점수입니다. 추가능력치는 메모용입니다.
- 기술에 선행 조건을 지정하고 습득에서 인물별 등급을 기록합니다. 소지품은 획득을 먼저 저장한 다음 사용이나 분실을 기록합니다.
- 마법에 사용 조건과 비용을 기록합니다. 세력은 상위 조직부터, 구성원은 소속과 직위를 등록합니다. 가계에서 부모와 자녀, 배우자, 형제자매, 후계 관계를 연결합니다.
- 화폐의 기준가를 정하고 시세와 거래를 입력합니다. 초기 재산은 첫 수입으로 기록합니다. 달력에는 한 해의 월별 일수와 계절을 각각 쉼표로 구분해서 입력합니다.
- 세계지도는 작품당 한 장입니다. 빈 격자에서도 시작할 수 있습니다. JPG, PNG, WebP 파일을 올리면 최대 2,000픽셀 JPEG로 변환합니다. 설정과 지도 합계는 작품당 8MB입니다. 원본 이미지는 따로 보관하세요.
- 가로 폭을 km로 저장하고 장소 탭에서 이름을 입력한 뒤 지도를 클릭하고 저장합니다. 표식을 누르면 같은 장소명의 타임라인 사건과 이동 내역이 열립니다.
- 이동에서 인물과 도착지, 회차를 등록합니다. 출발지도 지정하면 평면 직선거리와 입력 속도로 시간을 추정합니다. 회차별 마지막 도착지를 현재 위치로 표시합니다.
- 영토에서 지점을 순서대로 찍고 세력과 전쟁명, 회차를 저장합니다. 다음 회차에서 경계 복사를 누르고 좌표를 수정한 뒤 같은 이름으로 저장하면 이전 경계가 보존됩니다. 영토 변경은 직접 기록합니다.

## 개발 및 검증

studio 폴더에서 python3 server.py로 로컬 앱을 시작합니다. 로컬 저장소는 운영 MongoDB와 분리됩니다. 서버 테스트는 requirements.txt와 mongomock 설치 후 python3 -m unittest로 실행합니다. 지도 계산과 설정 규칙 테스트는 node test_world.cjs로 실행합니다.
