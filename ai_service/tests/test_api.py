import json
from pathlib import Path
import pytest
from fastapi.testclient import TestClient
from main import app, get_state

@pytest.fixture
def state():
    return json.loads((Path(__file__).parents[1]/'catalog.json').read_text())

@pytest.fixture
def client(state, monkeypatch):
    monkeypatch.setenv('AI_STORE', 'fixture')
    monkeypatch.delenv('BEDROCK_MODEL_ID', raising=False)
    app.dependency_overrides[get_state] = lambda: state
    with TestClient(app) as c:
        yield c
    app.dependency_overrides.clear()

def post(client, path, question, **extra):
    return client.post('/api/ai/'+path, json={'question': question, **extra})

def test_health(client):
    assert client.get('/api/ai/health').json()['version'] == '1.0.0'

def test_agent_recommendation(client):
    assert post(client,'recommend','에이전트 도구 호출').json()['products'][0]['id'] == 'agent'

def test_gpu(client):
    assert post(client,'recommend','딥러닝 gpu').json()['products'][0]['id'] == 'gpu'

def test_docker(client):
    assert post(client,'recommend','Docker Jenkins').json()['products'][0]['id'] == 'container'

def test_budget(client):
    assert post(client,'recommend','에이전트 gpu ai',budget=100000).json()['products'][0]['id'] == 'agent'

def test_stock(client,state):
    state['products'][2]['stock']=0
    assert all(p['id']!='agent' for p in post(client,'recommend','에이전트 ai').json()['products'])

def test_no_match(client):
    assert post(client,'recommend','zzzzunknown').json()['products']==[]

def test_invalid_budget(client):
    assert post(client,'recommend','ai',budget=-1).status_code==422

def test_empty_question(client):
    assert post(client,'agent','   ').status_code==422

def test_inventory_tool(client,state):
    state['products'][0]['stock']=3
    r=post(client,'agent','재고 알려줘').json()
    assert r['tools']==['check_inventory'] and r['result'][0]['stock']==3

def test_stats_tool(client,state):
    state['orders']=[{'status':'PREPARING','total':206400},{'status':'CANCELLED','total':84000}]
    r=post(client,'agent','주문 통계 매출').json()
    assert r['tools']==['get_order_stats'] and r['result']['netSales']==206400

def test_read_only(client,state):
    before=json.dumps(state)
    assert post(client,'agent','에이전트 추천').json()['tools']==['search_products']
    assert json.dumps(state)==before
