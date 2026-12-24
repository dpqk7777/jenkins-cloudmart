"""Optional real model-directed tool calling. No write tools are exposed."""
import os
from engine import run_tool

TOOLS = [{'toolSpec': {'name': name, 'description': desc,
                       'inputSchema': {'json': {'type': 'object', 'properties': {}, 'additionalProperties': False}}}}
         for name, desc in [('search_products', 'Recommend catalog products matching the original user question and budget'),
                            ('check_inventory', 'Read current product stock'),
                            ('get_order_stats', 'Read aggregate order statistics, excluding cancelled orders from net sales')]]


def invoke_agent(state, question, budget):
    import boto3
    from botocore.config import Config
    client = boto3.client('bedrock-runtime', region_name=os.environ['AWS_REGION'],
                          config=Config(connect_timeout=3, read_timeout=15, retries={'total_max_attempts': 1}))
    messages = [{'role': 'user', 'content': [{'text': question + f'\nBudget KRW: {budget}'}]}]
    called = []
    for _ in range(3):
        response = client.converse(modelId=os.environ['BEDROCK_MODEL_ID'], messages=messages,
            system=[{'text': 'Answer in Korean. Use only supplied read-only tools for facts. Never invent stock, prices or statistics. You cannot modify orders.'}],
            toolConfig={'tools': TOOLS, 'toolChoice': {'any': {}}} if not called else {'tools': TOOLS},
            inferenceConfig={'maxTokens': 300, 'temperature': 0.0})
        message = response['output']['message']
        messages.append(message)
        if response['stopReason'] == 'end_turn' and called:
            answer = '\n'.join(b['text'] for b in message['content'] if 'text' in b)
            return {'mode': 'bedrock', 'answer': answer, 'tools': called, 'result': None}
        if response['stopReason'] != 'tool_use':
            break
        results = []
        for block in message['content']:
            if 'toolUse' not in block:
                continue
            tool = block['toolUse']
            name = tool['name']
            data = run_tool(name, state, question, budget)
            called.append(name)
            results.append({'toolResult': {'toolUseId': tool['toolUseId'], 'content': [{'json': data}]}})
        if not results:
            break
        messages.append({'role': 'user', 'content': results})
    raise RuntimeError('Model did not finish within tool-call limit')
