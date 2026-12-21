# agent-console

Yönetim konsolu: çalışmaları izle, görev/akış başlat, durdur, onayla; yalnız `platform-api` ile konuşur.

- `.venv/bin/python agent-console/serve.py --port 8400`
- Aç: `http://127.0.0.1:8400/?api=http://127.0.0.1:8401` (token platform-api'de ayarlıysa forma gir).
- `GET /v1/tasks` listesi; `Detay` sonuç/onay/trace tablosu; terminal olmayan görevlerde `Durdur` → `POST /v1/tasks/{trace_id}/cancel`.
- Onay bekleyen görevde `Onayla`/`Reddet` → `/approve` `/deny`; `Çalıştır` formu yeni görev başlatır; üstte filo satırı (`GET /v1/fleet`). Görev ve akış formlarındaki `Oturum` alanı doluysa `session_id` gönderilir (boşsa gönderilmez).
- **Akış** formu: `GET /v1/flows` listesi, `Akışı Çalıştır` → `/v1/flows/{flow}/run`; detayda akış adımları (`flow_steps`) ve alt adım trace satırları görünür. Üst çubukta `kuyruk N · çalışan M/K` (`GET /v1/queue`).
- **Agent Düzenle** bölümü: paketi yükle (`GET /v1/agents/{agent}/package`), prompt/skill düzenle, `expected_digest` ile taslak kaydet (`/draft`), `PR / Propose` (`/propose`), `Eval Çalıştır` (`/eval`, imzalı kanıt) ve `Yayınla` (`/publish`; eval kanıtı güncel digest ile eşleşmezse engellenir).
- **Yayın Onayları** bölümü: `GET /v1/promotions` listesi; bekleyen isteklerde `Onayla`/`Reddet` → `/v1/promotions/{id}/approve|reject`; onay docket yayınını başlatır. Authoring `Yayınla` önce `202 onay_bekliyor` döner, onay bu ekrandan verilir.
- DOM'a yalnız `textContent`'le yazılır (`innerHTML` yok); 5 saniyede bir yenilenir.
- Kurumsal banka onay sistemi bağlantısı henüz yok (iç yayın onayı bu ekranda; bkz. `COVERAGE.md`).
- Test: kök workspace'te `.venv/bin/pytest agent-console/tests -q` (1 test).
