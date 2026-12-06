"""Functional module 1: resident account and personal-center API."""

from test_api import client, login


def test_1_password_registration_and_profile(client):
    registered = client.post('/api/auth/register', json={
        'username': 'kai_functional_resident',
        'password': 'Example-only-pass-123',
    })
    assert registered.status_code == 201
    headers = login(client, 'kai_functional_resident', 'Example-only-pass-123')
    response = client.get('/api/me', headers=headers)
    assert response.status_code == 200
    profile = response.json()
    assert profile['username'] == 'kai_functional_resident'
    # Resident registration accepts username/password; the display name is the username.
    assert profile['display_name'] == 'kai_functional_resident'
    assert profile['role'] == 'resident'
    assert profile['balance'] == 0
    assert client.get('/api/trips', headers=headers).json() == []
    assert client.get('/api/wallet', headers=headers).json()['balance'] == 0
    # A new login must still return the same account; this does not test UI logout.
    second_headers = login(client, 'kai_functional_resident', 'Example-only-pass-123')
    assert client.get('/api/me', headers=second_headers).json()['id'] == profile['id']
