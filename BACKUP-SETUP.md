# 주식일지 — Google Sheets 기본 저장 + GitHub 비공개 백업

기존 웹앱의 Google Sheets 저장은 변경하지 않습니다. 별도의 Google Apps Script 시간 기반 트리거가 승인한 시트 탭의 전체 입력값(계좌 평가금액, 예수금, 실현 수익, 입출금 및 대출 기록이 저장된 탭)을 5분 간격으로 확인해, 변경된 경우에만 비공개 GitHub 저장소에 JSON 스냅샷을 커밋합니다. 실제 실행 간격은 Google 트리거에 따라 달라질 수 있습니다. 삭제도 다음 스냅샷에 반영되며 이전 커밋에는 과거 기록이 남습니다.

## 최초 설정 (한 번만)
1. GitHub에서 새 저장소 `my-stock-backup`을 **Private**으로 생성하고 README로 초기화합니다. 공개 앱 저장소 `my-stock`을 백업 대상으로 쓰지 마세요.
2. GitHub Settings > Developer settings > Personal access tokens > Fine-grained tokens에서 해당 비공개 저장소만 지정하고 Contents: Read and write, Metadata: Read 권한의 토큰을 만듭니다. 만료일을 지정하고 만료 전에 교체하세요. 토큰을 채팅, HTML, 공개 저장소 또는 시트 셀에 넣지 마세요.
3. 주식일지와 연결된 Google Sheets > 확장 프로그램 > Apps Script에서 새 스크립트 파일을 만들고 `stock-backup.gs`의 전체 내용을 붙여넣습니다. 기존 코드와 doGet/doPost는 수정하지 마세요.
4. Apps Script 프로젝트 설정 > 스크립트 속성에서 다음을 설정합니다.
   - STOCK_BACKUP_REPO: jobumrae/my-stock-backup
   - STOCK_BACKUP_TOKEN: 위에서 발급한 토큰 (비밀값)
   - STOCK_BACKUP_TABS: 실제 자산/메타데이터 탭의 이름을 JSON 배열로 입력합니다. 예: ["실제 기록 탭 이름","실제 메타 탭 이름"] (예시를 그대로 입력하지 마세요).
   - STOCK_BACKUP_SPREADSHEET_ID: 바운드 스크립트면 생략 가능. 독립 스크립트에서는 실제 연결된 스프레드시트 ID를 지정합니다.
5. Apps Script 편집기에서 installStockJournalBackup을 선택하고 실행한 뒤 Google 권한 요청을 검토·승인합니다.
6. 비공개 저장소에 stock-journal-backup.json 파일과 커밋이 생겼는지 확인하세요. 첫 백업이 실패하면 반복 트리거를 만들지 않습니다.

## 운영
- 원본은 Google Sheets입니다. GitHub는 읽기 복원용 보조 저장소이며 앱은 자동으로 GitHub 데이터를 덮어쓰지 않습니다.
- 저장 직후가 아니라 다음 정기 실행에서 백업합니다. 수동 백업은 backupStockJournalToGitHub 실행으로 가능합니다.
- 변경 없는 경우 커밋을 만들지 않습니다. 파일 최대 크기는 900KB로 제한합니다.
- STOCK_BACKUP_LAST_STATUS / STOCK_BACKUP_LAST_SUCCESS / STOCK_BACKUP_LAST_CHECK 스크립트 속성에서 결과를 확인할 수 있습니다. 실패 시 Apps Script 실행 기록을 확인하세요.
- 비공개 저장소라도 금융정보가 포함되므로 공동 작업자 및 연동 앱 권한을 최소화하고 공개 전환하지 마세요. 저장소 공개 여부를 매 실행 검사합니다.
- 복원은 JSON의 각 탭 이름, values, formulas 정보를 원본과 별개의 시트에서 확인 후 수동으로 진행합니다. 자동 복원은 구현하지 않았습니다.
- 중단: stopStockJournalBackup 실행 후 토큰을 폐기합니다. 이미 GitHub에 저장된 과거 커밋은 별도로 관리해야 합니다.
