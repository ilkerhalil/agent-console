# agent-console

Salt okunur çalışma listesi + durdur düğmesi; yalnız `platform-api` ile konuşur.

- `.venv/bin/python agent-console/serve.py --port 8400`
- Aç: `http://127.0.0.1:8400/?api=http://127.0.0.1:8401` (token platform-api'de ayarlıysa forma gir).
- `GET /v1/tasks` listesi; `Detay` sonuç/onay/trace tablosu; terminal olmayan görevlerde `Durdur` → `POST /v1/tasks/{trace_id}/cancel`.
- Onay bekleyen görevde `Onayla`/`Reddet` → `/approve` `/deny`; `Çalıştır` formu yeni görev başlatır; üstte filo satırı (`GET /v1/fleet`).
- **Agent Düzenle** bölümü: paketi yükle (`GET /v1/agents/{agent}/package`), prompt/skill düzenle, `expected_digest` ile taslak kaydet (`/draft`), `PR / Propose` (`/propose`), `Eval Çalıştır` (`/eval`, imzalı kanıt) ve `Yayınla` (`/publish`; eval kanıtı güncel digest ile eşleşmezse engellenir).
- DOM'a yalnız `textContent`'le yazılır (`innerHTML` yok); 5 saniyede bir yenilenir.
- Kurumsal onay sistemi bağlantısı henüz yok (bkz. `COVERAGE.md`).
