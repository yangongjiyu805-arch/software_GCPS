"""Verify that FastAPI serves the built website at the existing URLs."""
from pathlib import Path
import re

import pytest

from test_api import client


def test_css_hidden_attribute_has_priority():
    css_path = Path(__file__).resolve().parents[1] / 'frontend' / 'src' / 'workspace.css'
    assert re.search(r'\[hidden\]\s*\{\s*display\s*:\s*none\s*!important\s*;?\s*\}', css_path.read_text(encoding='utf-8'))


@pytest.mark.parametrize('path', (
    '/', '/login', '/dashboard', '/journey', '/mall', '/wallet', '/orders',
    '/merchant', '/admin', '/accounts', '/support', '/assistant', '/profile',
))
def test_bookmarked_pages_serve_the_frontend(client, path):
    page = client.get(path)
    assert page.status_code == 200
    assert page.headers['cache-control'] == 'no-cache'
    assert '<div id="root"></div>' in page.text


def test_frontend_entry_loads_from_same_site(client):
    html = client.get('/').text
    entry = re.search(r'<script\b[^>]+type="module"[^>]+src="(/assets/[^"]+\.js)"', html)
    assert entry, 'Build frontend assets with npm --prefix frontend run build'
    response = client.get(entry[1])
    assert response.status_code == 200
    assert 'javascript' in response.headers['content-type']
    assert client.get('/assets/missing.js').status_code == 404
    assert client.get('/api/unknown').status_code == 404
