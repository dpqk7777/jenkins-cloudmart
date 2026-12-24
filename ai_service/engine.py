import math
import re
from collections import Counter

ALIASES = {
    'cloud': '클라우드 컴퓨팅 서버 aws ec2 cloud compute',
    'gpu': 'gpu 딥러닝 모델 추론 머신러닝 ai 학습',
    'agent': 'agent 에이전트 도구 호출 챗봇 ai',
    'network': 'network 네트워크 vpc 서브넷 라우팅',
    'storage': 'storage 스토리지 저장 백업 s3 데이터 레이크',
    'container': 'container 컨테이너 docker 도커 젠킨스 jenkins ci cd devops',
}


def tokens(text):
    return Counter(re.findall(r'[\w]+', text.lower()))


def recommend(products, query, budget=None):
    docs = [tokens(f"{p['name']} {p['category']} {p['desc']} {ALIASES.get(p['id'], '')}")
            for p in products]
    q = tokens(query)
    vocab = set(q).union(*(set(d) for d in docs))
    idf = {t: math.log((1 + len(docs)) / (1 + sum(t in d for d in docs))) + 1
           for t in vocab}

    def vector(counts):
        return {t: n * idf[t] for t, n in counts.items()}

    def cosine(a, b):
        norm = math.sqrt(sum(v*v for v in a.values()) * sum(v*v for v in b.values()))
        return sum(v*b.get(t, 0) for t, v in a.items()) / norm if norm else 0

    ranked = []
    for p, doc in zip(products, docs):
        if int(p['stock']) <= 0 or (budget is not None and int(p['price']) > budget):
            continue
        score = cosine(vector(q), vector(doc))
        if score > 0:
            ranked.append({'id': p['id'], 'name': p['name'], 'price': int(p['price']),
                           'stock': int(p['stock']), 'score': round(score, 6)})
    return sorted(ranked, key=lambda p: (-p['score'], p['id']))[:3]


def order_stats(orders):
    active = [o for o in orders if o.get('status') != 'CANCELLED']
    return {'totalOrders': len(orders), 'activeOrders': len(active),
            'cancelledOrders': len(orders)-len(active),
            'netSales': sum(int(o['total']) for o in active)}


def run_tool(name, state, query='', budget=None):
    if name == 'search_products':
        return recommend(state['products'], query, budget)
    if name == 'check_inventory':
        # Include zero-stock products in the inventory tool.
        return [{'id': p['id'], 'name': p['name'], 'stock': int(p['stock'])}
                for p in state['products']]
    if name == 'get_order_stats':
        return order_stats(state['orders'])
    raise ValueError('Unknown tool')


def agent(state, question, budget=None):
    q = question.lower()
    if any(x in q for x in ('매출', '통계', '주문 현황', '주문현황')):
        name = 'get_order_stats'
        result = run_tool(name, state)
        answer = f"전체 {result['totalOrders']}건, 정상 {result['activeOrders']}건, 취소 {result['cancelledOrders']}건, 순 주문 금액 {result['netSales']:,}원입니다."
    elif any(x in q for x in ('재고', '품절', 'inventory')):
        name = 'check_inventory'
        result = run_tool(name, state)
        answer = '현재 상품별 재고입니다: ' + ', '.join(f"{p['name']} {p['stock']}개" for p in result)
    else:
        name = 'search_products'
        result = run_tool(name, state, question, budget)
        answer = ('추천 상품: ' + ', '.join(p['name'] for p in result)
                  if result else '조건에 맞는 재고 상품이 없습니다. 검색어 또는 예산을 변경해 주세요.')
    return {'mode': 'rule-based', 'answer': answer, 'tools': [name], 'result': result}
