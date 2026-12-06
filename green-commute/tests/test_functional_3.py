"""Functional module 3: wallet query empty results and restored filters."""

from test_api import client, login, trip


def test_3_wallet_empty_and_filter_reset_query(client):
    headers = login(client)
    empty = client.get('/api/wallet', headers=headers).json()
    assert empty['balance'] == 0
    assert empty['transactions'] == []
    assert empty['next_before_id'] is None
    assert trip(client, headers, trip_id='kai-wallet-query', distance='10').status_code == 200
    filtered = client.get('/api/wallet', headers=headers, params={
        'start_date': '2000-01-01', 'end_date': '2000-01-01', 'direction': 'expense',
        'timezone': 'Asia/Shanghai',
    })
    assert filtered.status_code == 200
    assert filtered.json()['transactions'] == []
    assert filtered.json()['balance'] == 11
    restored = client.get('/api/wallet', headers=headers, params={'direction': 'all'}).json()
    assert restored['balance'] == 11
    assert len(restored['transactions']) == 1
    assert restored['transactions'][0]['delta'] == 11
