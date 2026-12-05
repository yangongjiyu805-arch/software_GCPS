"""Mobility-domain contract checks for versioned rules and trip provenance."""
from app.db import SessionLocal
from app.models import PointTransaction, Trip, TripCalculation, TripEvidence
from datetime import datetime, timedelta
import json
from test_api import client, login


def test_trip_places_persist_without_changing_rewards_and_retries(client):
    headers=login(client)
    payload={'client_trip_id':'PLACES-001','mode':'bike','distance_km':'5',
             'custom_mode_name':'共享单车','origin':'  学校东门  ','destination':'市图书馆'}
    response=client.post('/api/trips',headers=headers,json=payload)
    assert response.status_code==200,response.text
    trip=response.json()['trip']
    assert (trip['origin'],trip['destination'],trip['points'])==('学校东门','市图书馆',9)
    with SessionLocal() as db:
        evidence=db.query(TripEvidence).filter_by(trip_id=trip['id']).one()
        assert json.loads(evidence.payload)['origin']=='学校东门'
    for url in ['/api/trips', '/api/trips/history', f"/api/trips/{trip['id']}"]:
        result=client.get(url,headers=headers).json()
        row=result[0] if isinstance(result,list) else result['items'][0] if 'items' in result else result
        assert (row['origin'],row['destination'])==('学校东门','市图书馆')
    retry=client.post('/api/trips',headers=headers,json={**payload,'origin':'学校东门'})
    assert retry.status_code==200 and retry.json()['trip']['id']==trip['id']
    for change in [{'origin':'学校西门'},{'destination':'体育馆'},{'origin':None}]:
        assert client.post('/api/trips',headers=headers,json={**payload,**change}).status_code==409
    wallet=client.get('/api/wallet',headers=headers).json()
    assert wallet['balance']==9 and wallet['transaction_count']==1 and wallet['consistent']


def test_optional_trip_places_validation_and_legacy_compatibility(client):
    headers=login(client)
    base={'client_trip_id':'PLACES-OPTIONAL','mode':'bus','distance_km':'1'}
    for field in ['origin','destination']:
        for invalid in ['地'*121,123,['学校']]:
            assert client.post('/api/trips',headers=headers,json={**base,field:invalid}).status_code==422
    assert client.get('/api/wallet',headers=headers).json()['balance']==0
    for index,places in enumerate([{}, {'origin':'学校'}, {'destination':'地'*120}, {'origin':'  ','destination':''}]):
        payload={**base,'client_trip_id':f'PLACES-OPTIONAL-{index}',**places}
        response=client.post('/api/trips',headers=headers,json=payload)
        assert response.status_code==200,response.text
        row=response.json()['trip']
        assert row['origin']==((places.get('origin') or '').strip() or None)
        assert row['destination']==((places.get('destination') or '').strip() or None)
        assert row['points']==1
    trip_id=row['id']
    for old in [None, 'legacy text', '[]', '{"mode":"bus"}', '{"origin":123,"destination":[]}']:
        with SessionLocal() as db:
            evidence=db.query(TripEvidence).filter_by(trip_id=trip_id).one()
            evidence.payload=old
            db.commit()
        detail=client.get(f'/api/trips/{trip_id}',headers=headers).json()
        assert detail['origin'] is None and detail['destination'] is None
        assert detail['verification']['status']=='MATCHED'
    assert client.post('/api/trips',headers=headers,json={**base,'client_trip_id':row['client_trip_id']}).status_code==200


def test_trip_history_paginates_all_records_and_keeps_users_isolated(client):
    headers=login(client)
    original_id=client.post('/api/trips',headers=headers,json={
        'client_trip_id':'history-original','mode':'bus','distance_km':'1'
    }).json()['trip']['id']
    with SessionLocal() as db:
        original=db.get(Trip,original_id)
        owner=original.user_id
        original.created_at=datetime(2026,1,1)
        db.add_all([Trip(user_id=owner,client_trip_id=f'history-{i:03}',mode='bike',
                         distance_m=1000,saved_g=180,points=1,status='AWARDED',
                         created_at=datetime(2026,2,1)+timedelta(minutes=i//2)) for i in range(104)])
        db.commit()
    seen=[]
    for page in range(1,12):
        response=client.get('/api/trips/history',headers=headers,params={'page':page})
        assert response.status_code==200,response.text
        data=response.json()
        assert (data['total'],data['pages'],data['page'])==(105,11,page)
        assert len(data['items'])==(5 if page==11 else 10)
        seen.extend(data['items'])
    assert len({row['id'] for row in seen})==105
    assert [(row['created_at'],row['id']) for row in seen]==sorted(
        [(row['created_at'],row['id']) for row in seen],reverse=True)
    assert seen[-1]['client_trip_id']=='history-original'
    assert client.get('/api/trips/history?page=999',headers=headers).json()['page']==11
    assert len(client.get('/api/trips',headers=headers).json())==100
    registered=client.post('/api/auth/register',json={
        'username':'historyviewer','display_name':'另一位用户','password':'secure-pass-123'})
    other={'Authorization':'Bearer '+registered.json()['access_token']}
    empty=client.get('/api/trips/history',headers=other).json()
    assert empty['items']==[] and empty['total']==0 and empty['page']==empty['pages']==1
    assert client.get('/api/trips/history').status_code==401
    assert client.get('/api/trips/history',headers=login(client,'merchant')).status_code==403


def test_trip_history_filters_names_literal_search_and_local_dates(client):
    headers=login(client)
    records=[('before','bike','AWARDED',datetime(2026,12,4,15,59,59),'共享单车'),
             ('start','bike','AWARDED',datetime(2026,12,4,16),'共享单车100%_'),
             ('end','bike','PENDING',datetime(2026,12,5,15,59,59),'共享单车'),
             ('after','bus','AWARDED',datetime(2026,12,5,16),None)]
    for label,mode,status,created,name in records:
        response=client.post('/api/trips',headers=headers,json={
            'client_trip_id':'FILTER-'+label,'mode':mode,'distance_km':'1','custom_mode_name':name})
        assert response.status_code==200,response.text
        with SessionLocal() as db:
            row=db.get(Trip,response.json()['trip']['id'])
            row.created_at=created
            row.status=status
            if label=='before':row.evidence[0].payload=json.dumps({'custom_mode_name':name},ensure_ascii=True)
            if label=='after':row.evidence[0].payload='legacy plain text'
            db.commit()
    url='/api/trips/history'
    query={'start_date':'2026-12-05','end_date':'2026-12-05','timezone':'Asia/Shanghai','mode':'bike','search':'共享单车'}
    result=client.get(url,headers=headers,params=query)
    assert result.status_code==200,result.text
    assert [t['client_trip_id'] for t in result.json()['items']]==['FILTER-end','FILTER-start']
    assert client.get(url,headers=headers,params={**query,'status':'AWARDED'}).json()['total']==1
    assert client.get(url,headers=headers,params={'search':'共享单车'}).json()['total']==3
    for search in ['%', '_', '100%_', 'filter-START']:
        data=client.get(url,headers=headers,params={'search':search}).json()
        assert data['total']==1 and data['items'][0]['client_trip_id']=='FILTER-start'
    assert client.get(url,headers=headers,params={'search':'not found'}).json()['total']==0
    for params in [{'page':0},{'page_size':51},{'mode':'car'},{'status':'invalid'},
                   {'start_date':'2026-12-06','end_date':'2026-12-05'},
                   {'timezone':'invalid-zone'},{'end_date':'9999-12-31'}]:
        assert client.get(url,headers=headers,params=params).status_code==422


def test_rules_endpoint_exposes_active_versioned_rule(client):
    rules = client.get('/api/rules')
    assert rules.status_code == 200
    body = rules.json()
    assert body['version'] == '2026.1'
    assert body['baseline_g_per_km'] == 180
    assert body['points_per_kg'] == 10
    assert body['mode_g_per_km'] == {'bus': 70, 'metro': 40, 'bike': 0, 'walk': 0}


def test_trip_persists_rule_snapshot_and_provenance(client):
    headers = login(client)
    response = client.post('/api/trips', headers=headers, json={
        'client_trip_id': 'SIM-TRIP-001',
        'mode': 'bus',
        'distance_km': '12.50',
        'source': 'simulated',
        'evidence_reference': 'demo-device-001',
    })
    assert response.status_code == 200, response.text
    trip = response.json()['trip']
    assert trip['source'] == 'simulated'
    assert trip['rule_version'] == '2026.1'
    assert trip['calculation'] == {
        'baseline_g_per_km': 180,
        'mode_g_per_km': 70,
        'points_per_kg': 10,
    }
    with SessionLocal() as db:
        row = db.get(Trip, trip['id'])
        assert db.get(TripCalculation, row.id).saved_g == 1375
        evidence = db.query(TripEvidence).filter_by(trip_id=row.id).one()
        assert evidence.source_type == 'simulated'
        assert evidence.external_reference == 'demo-device-001'
    detail = client.get(f"/api/trips/{trip['id']}", headers=headers)
    assert detail.status_code == 200
    assert detail.json()['evidence'][0]['external_reference'] == 'demo-device-001'

    registered = client.post('/api/auth/register', json={
        'username': 'tripviewer', 'display_name': '另一位用户', 'password': 'secure-pass-123',
    })
    other_headers = {'Authorization': 'Bearer ' + registered.json()['access_token']}
    assert client.get(f"/api/trips/{trip['id']}", headers=other_headers).status_code == 404


def test_trip_source_is_validated_at_api_boundary(client):
    headers = login(client)
    response = client.post('/api/trips', headers=headers, json={
        'client_trip_id': 'BAD-SOURCE-001',
        'mode': 'bus',
        'distance_km': '10',
        'source': 'unknown-provider',
    })
    assert response.status_code == 422


def test_verification_reports_discrepancy_and_missing_snapshot(client):
    resident=login(client)
    result=client.post('/api/trips',headers=resident,json={
        'client_trip_id':'VERIFY-001','mode':'bus','distance_km':'30'
    }).json()
    trip_id=result['trip']['id']
    detail=f'/api/trips/{trip_id}'
    with SessionLocal() as db:
        entry=db.query(PointTransaction).filter_by(kind='TRIP',reference_id=trip_id).one()
        entry.delta=32
        db.commit()
    check=client.get(detail,headers=resident).json()['verification']
    assert (check['points'],check['posted_points'],check['status'])==(33,32,'MISMATCH')
    with SessionLocal() as db:
        db.delete(db.get(TripCalculation,trip_id))
        db.commit()
    legacy=client.get(detail,headers=resident).json()
    assert legacy['verification'] is None and legacy['rule_version'] is None


def test_custom_trip_name_persists_and_uses_selected_scoring_type(client):
    headers=login(client)
    payload={'client_trip_id':'CUSTOM-MODE-001','mode':'bike','distance_km':'5',
             'custom_mode_name':'  共享单车  '}
    response=client.post('/api/trips',headers=headers,json=payload)
    assert response.status_code==200,response.text
    trip=response.json()['trip']
    assert (trip['mode'],trip['mode_name'],trip['custom_mode_name'])==('bike','共享单车','共享单车')
    assert trip['points']==9 and response.json()['balance']==9
    detail=client.get(f"/api/trips/{trip['id']}",headers=headers).json()
    assert detail['mode_name']=='共享单车' and detail['verification']['status']=='MATCHED'
    assert detail['calculation']['mode_g_per_km']==0
    assert client.get('/api/trips',headers=headers).json()[0]['custom_mode_name']=='共享单车'
    retry=client.post('/api/trips',headers=headers,json={**payload,'custom_mode_name':'共享单车'})
    assert retry.status_code==200 and retry.json()['trip']['id']==trip['id']
    for changed in [{'custom_mode_name':'私人自行车'},{'custom_mode_name':None},{'mode':'bus'}]:
        assert client.post('/api/trips',headers=headers,json={**payload,**changed}).status_code==409
    wallet=client.get('/api/wallet',headers=headers).json()
    assert wallet['balance']==9 and wallet['transaction_count']==1 and wallet['consistent']


def test_custom_trip_name_validation_preserves_balance(client):
    headers=login(client)
    payload={'client_trip_id':'CUSTOM-BAD-001','mode':'bike','distance_km':'5'}
    for name in ['', '   ', '行'*41, 123, ['自行车']]:
        response=client.post('/api/trips',headers=headers,json={**payload,'custom_mode_name':name})
        assert response.status_code==422,response.text
    invalid_mode=client.post('/api/trips',headers=headers,json={**payload,'mode':'car','custom_mode_name':'共享汽车'})
    assert invalid_mode.status_code==400
    assert client.get('/api/trips',headers=headers).json()==[]
    assert client.get('/api/wallet',headers=headers).json()['balance']==0
    valid=client.post('/api/trips',headers=headers,json={**payload,'custom_mode_name':'行'*40})
    assert valid.status_code==200


def test_legacy_trip_name_falls_back_without_custom_metadata(client):
    headers=login(client)
    payload={'client_trip_id':'LEGACY-MODE-001','mode':'bus','distance_km':'10'}
    response=client.post('/api/trips',headers=headers,json=payload)
    trip_id=response.json()['trip']['id']
    for legacy_payload in [None, '{"mode":"bus","distance_km":"10"}', 'legacy plain text', '[]']:
        with SessionLocal() as db:
            evidence=db.query(TripEvidence).filter_by(trip_id=trip_id).one()
            evidence.payload=legacy_payload
            db.commit()
        trip=client.get(f'/api/trips/{trip_id}',headers=headers).json()
        assert trip['mode_name']=='公交' and trip['custom_mode_name'] is None
        assert trip['verification']['status']=='MATCHED'
    assert client.post('/api/trips',headers=headers,json=payload).json()['balance']==11
