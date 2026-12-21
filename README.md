# agent-console (stage 1)

Salt okunur çalışma listesi + durdur düğmesi; yalnız `platform-api` ile konuşur.

- `.venv/bin/python agent-console/serve.py --port 8400`
- Aç: `http://127.0.0.1:8400/?api=http://127.0.0.1:8401` (token platform-api'de ayarlıysa forma gir).
- `GET /v1/tasks` listesi; `Detay` sonuç/onay gösterir; terminal olmayan görevlerde `Durdur` → `POST /v1/tasks/{trace_id}/cancel`.
- DOM'a yalnız `textContent`'le yazılır (`innerHTML` yok); 5 saniyede bir yenilenir.
- Editör, filo görünümü ve onay ekranı sonraki aşamalar.
