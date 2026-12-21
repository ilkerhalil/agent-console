# agent-console

Salt okunur çalışma listesi + durdur düğmesi; yalnız `platform-api` ile konuşur.

- `.venv/bin/python agent-console/serve.py --port 8400`
- Aç: `http://127.0.0.1:8400/?api=http://127.0.0.1:8401` (token platform-api'de ayarlıysa forma gir).
- `GET /v1/tasks` listesi; `Detay` sonuç/onay/trace tablosu; terminal olmayan görevlerde `Durdur` → `POST /v1/tasks/{trace_id}/cancel`.
- Onay bekleyen görevde `Onayla`/`Reddet` → `/approve` `/deny`; `Çalıştır` formu yeni görev başlatır; üstte filo satırı (`GET /v1/fleet`).
- DOM'a yalnız `textContent`'le yazılır (`innerHTML` yok); 5 saniyede bir yenilenir.
- Agent yazma editörü (draft/propose/eval/publish için arayüz) ve kurumsal onay sistemi bağlantısı henüz yok; API uçları platform-api'de mevcut (bkz. `COVERAGE.md`).
