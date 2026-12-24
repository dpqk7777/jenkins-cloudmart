import json
import os
from pathlib import Path
from functools import lru_cache
from typing import Annotated
from fastapi import FastAPI, Depends, HTTPException
from pydantic import BaseModel, Field, StringConstraints
from engine import recommend, agent

VERSION = '1.0.0'
PREFIX = '/api/ai'
app = FastAPI(title='CloudMart AI', version=VERSION)


@lru_cache(maxsize=1)
def table():
    import boto3
    from botocore.config import Config
    return boto3.resource('dynamodb', region_name=os.environ['AWS_REGION'],
                          config=Config(connect_timeout=3, read_timeout=3, retries={'total_max_attempts': 2})
                          ).Table(os.environ['STORE_TABLE'])


def get_state():
    try:
        mode = os.getenv('AI_STORE', 'fixture')
        if mode == 'dynamodb':
            item = table().get_item(Key={'storeId': 'main'}, ConsistentRead=True)['Item']
            state = item['state']
        elif mode == 'fixture':
            state = json.loads(Path(__file__).with_name('catalog.json').read_text(encoding='utf-8'))
        else:
            raise ValueError('Invalid AI_STORE')
        if not isinstance(state['products'], list) or not isinstance(state['orders'], list):
            raise ValueError('Invalid state')
        return state
    except Exception as exc:
        raise HTTPException(503, '상품 데이터에 접근할 수 없습니다.') from exc


class Question(BaseModel):
    question: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)]
    budget: int | None = Field(default=None, ge=0, le=100000000, strict=True)


@app.get(PREFIX + '/health')
def health(state=Depends(get_state)):
    return {'status': 'ok', 'service': 'cloudmart-ai', 'version': VERSION,
            'commit': os.getenv('GIT_COMMIT', 'local'), 'storage': os.getenv('AI_STORE', 'fixture')}


@app.post(PREFIX + '/recommend')
def recommendation(body: Question, state=Depends(get_state)):
    return {'products': recommend(state['products'], body.question, body.budget)}


@app.post(PREFIX + '/agent')
def ask(body: Question, state=Depends(get_state)):
    if os.getenv('BEDROCK_MODEL_ID'):
        from bedrock_agent import invoke_agent
        try:
            return invoke_agent(state, body.question, body.budget)
        except Exception as exc:
            raise HTTPException(503, '생성형 AI 호출 실패') from exc
    return agent(state, body.question, body.budget)
