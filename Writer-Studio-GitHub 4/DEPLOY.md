# Writer Studio 개인용 클라우드 배포

1. GitHub 비공개 저장소의 루트에 압축을 푼 파일과 web, migrations 폴더를 올린다. render.yaml이 루트에 있어야 한다. 실제 원고, data, .env, 백업은 제외한다.
2. Atlas에서 전용 데이터베이스 사용자에게 writer_studio의 readWrite 권한을 준다. Connect → Drivers → Python에서 mongodb+srv 연결 문자열을 복사하고 비밀번호 자리표시자를 교체한다. 특수 문자는 URI 인코딩한다.
3. Render → New → Blueprint에서 저장소를 연결한다. MONGODB_URI에 연결 문자열, STUDIO_USER에 영문 로그인 이름, STUDIO_PASSWORD에 따로 생성한 20자 이상 무작위 비밀번호를 넣는다. 저장소에 이 값을 넣지 않는다. 기본 주소는 Render가 제공하는 HTTPS 주소다. 별도 도메인은 STUDIO_ORIGIN에 https로 시작하는 전체 출처를 입력한다.
4. 기존 Web Service를 사용하면 Blueprint를 추가하지 않고 render.yaml의 buildCommand, startCommand, healthCheckPath, envVars 값을 직접 설정한다. 인스턴스 하나와 워커 하나를 사용한다.
5. Render 서비스의 Connect → Outbound에 나오는 모든 IP 범위를 Atlas Network Access의 IP Access List에 등록한다. 전체 인터넷 허용은 피한다.
6. 브라우저에서 서비스 주소에 로그인해 시험 작품을 만든다. 저장 후 서비스를 재시작하고 다시 읽어 본다. /healthz는 프로세스 생존만 확인한다. 503은 Atlas 네트워크, 사용자 권한과 연결 문자열을 확인한다. 403은 접속 주소를 확인한다.

## 운영 범위

브라우저 기본 인증으로 한 사람이 사용한다. 브라우저가 인증을 기억할 수 있어 공용 기기는 피한다. 등록한 계정 정보를 바꾸려면 Render 환경 변수를 수정한다. OpenAI를 쓰려면 OPENAI_API_KEY를 Render에만 추가한다. Mac 모델과 E5는 기본 배포에서 비활성화된다.

원고와 백업을 Render에서 처리하고 Atlas의 studio_blocks와 studio_manifest에 압축된 SQLite 블록 및 버전 정보로 보관한다. 서버 작업 파일은 임시 사본이다. 저장할 때 전체 파일을 읽고 변경 블록만 업로드한다. 중단된 업로드는 미참조 블록을 남길 수 있다. 컬렉션을 직접 편집하지 않는다. AI 처리와 쓰기는 순차 실행되므로 큰 작품은 저장 지연과 용량을 확인한다. 요청 한도는 32MB다. 백업도 같은 DB를 사용하므로 주기적으로 .wstudio 파일을 별도 다운로드한다. 기존 원고는 백업 및 복구에서 직접 가져올 수 있다.

- https://render.com/docs/infrastructure-as-code
- https://render.com/docs/outbound-ip-addresses
- https://www.mongodb.com/docs/atlas/connect-to-database-deployment/
