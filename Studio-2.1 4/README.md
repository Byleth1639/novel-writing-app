# Writer Studio 2.1

이 폴더에는 앱 전체가 들어 있습니다. 업데이트 조각이나 이전 코드가 필요하지 않습니다.

## 서재와 집필실

첫 화면에서 작품을 선택하거나 이어 쓰기로 최근 열람한 항목을 엽니다. 열람 순서는 브라우저별로 관리합니다. W 서재 버튼으로 돌아올 때 원고를 먼저 저장합니다. 회차 요약, 장면 시각화, 집필 통계와 설정은 왼쪽 분석 · 연재 · 설정에서 열 수 있습니다.

## 기존 Render 서비스 교체

이미 Writer-Studio-Complete 3/studio를 사용한다면 GitHub에서 Writer-Studio-Complete 3 폴더를 열어 그 안에 studio 폴더를 올립니다. 기존 Root Directory를 유지하세요. 아래는 저장소 루트에 새로 배포할 때만 적용됩니다.

1. 먼저 기존 사이트에서 작품별로 백업 및 복구 → 현재 작품 백업을 누른 뒤 백업 파일을 Mac으로 내려받습니다.
2. GitHub 저장소의 첫 화면에서 Add file → Upload files를 엽니다. 이 설명서 옆의 studio 폴더 자체와 README.md, render.yaml을 함께 올립니다. 최상위에서 studio/cloud.py와 studio/web/ai.js가 보여야 합니다. ZIP이나 바깥쪽 폴더를 올리지 마세요.
3. 사용 중인 Render Web Service에서 Settings → Root Directory를 studio로 바꿉니다. 기존 서비스와 MongoDB를 그대로 사용합니다. 새 Blueprint를 만들 필요가 없습니다.
4. Build Command는 `pip install -r requirements.txt`입니다. Start Command는 다음과 같습니다.

~~~sh
gunicorn --bind 0.0.0.0:$PORT --workers 1 --threads 4 --timeout 180 'cloud:render_app()'
~~~

5. 기존 환경 변수 MONGODB_URI, MONGODB_DB, STUDIO_USER, STUDIO_PASSWORD, GROQ_API_KEY, WRITER_E5를 그대로 유지합니다. 특히 데이터베이스 이름 또는 클러스터를 바꾸면 이전 작품이 보이지 않습니다. 비밀번호와 키를 GitHub에 올리지 마세요.
6. 배포 후 설정에서 Writer Studio 2.1을 확인하고 기존 작품 열기, 시험 회차 저장 및 새로고침, AI 채팅을 확인합니다. 이전 디렉터리는 검증 후 제거해도 됩니다. 문제가 생기면 Root Directory를 이전 경로로 돌려 재배포합니다. /healthz는 서버 기동만 확인합니다.

## 채팅

상단 AI 채팅에서 Enter로 전송 내용을 준비하고 다시 Enter로 동의합니다. Shift+Enter는 줄바꿈입니다. ‘이 대화창에서 확인 없이 전송’을 켜면 Enter 한 번으로 전송합니다. 창을 닫거나 대화를 바꾸면 초기화됩니다. 원고 일부, 설정과 최근 대화 일부가 선택한 제공자에게 전달됩니다.

질문, 답변과 참고 자료 사본은 작품에 저장되며 백업에도 포함됩니다. 이전 버전에서 저장하지 않은 대화는 복원되지 않습니다. Groq 잔여량은 마지막 응답에 표시된 계정 한도입니다. 작품 전체 분석은 탭에서만 유지됩니다.

## 테스트

studio 폴더에서 requirements.txt와 mongomock을 설치하고 python3 -m unittest -v를 실행합니다. E5 모델이 없는 서버에서는 해당 선택 테스트를 건너뜁니다. 클라우드 단일 사용자용 구성으로 워커와 인스턴스를 하나씩 사용합니다.
