from __future__ import annotations

import py_compile
from pathlib import Path

REPO = Path(__file__).resolve().parents[1]


def test_console_is_read_only_and_talks_only_to_platform_api():
    html = (REPO / "index.html").read_text(encoding="utf-8")
    js = (REPO / "app.js").read_text(encoding="utf-8")
    assert 'id="rows"' in html and "Durdur" not in html  # rows are rendered from data
    assert 'src="app.js"' in html
    assert 'id="newtask"' in html and 'id="fleet"' in html and 'id="trace-rows"' in html
    assert "/v1/tasks" in js and "/cancel" in js and "/approve" in js and "/deny" in js and "/trace" in js
    assert 'id="authoring"' in html and 'id="e-prompt"' in html and 'id="e-skill-body"' in html
    assert 'id="promotions"' in html and 'id="promotion-rows"' in html
    assert 'id="newflow"' in html and 'id="f-name"' in html and 'id="d-flow"' in html
    assert 'id="queue"' in html
    assert 'id="t-session"' in html and 'id="f-session"' in html
    for endpoint in ["/package", "/draft", "/propose", "/eval", "/publish", "/promotions", "/v1/flows", "/v1/queue"]:
        assert endpoint in js
    assert "innerHTML" not in js  # textContent only, like docket's UI rule
    assert "textContent" in js
    assert "8401" in js  # default platform-api address
    py_compile.compile(str(REPO / "serve.py"), doraise=True)
