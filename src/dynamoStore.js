import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, GetCommand, PutCommand } from '@aws-sdk/lib-dynamodb';
import { createStateStore, StoreError } from './store.js';
export async function createDynamoStore() {
 const db=DynamoDBDocumentClient.from(new DynamoDBClient({}));
 const table=process.env.STORE_TABLE;
 if(!table)throw Error('Missing STORE_TABLE');
 const key={storeId:'main'};
 async function read(){
  const {Item}=await db.send(new GetCommand({TableName:table,Key:key,ConsistentRead:true}));
  if(!Item||!Number.isSafeInteger(Item.revision)||!Array.isArray(Item.state?.products)||!Array.isArray(Item.state?.orders))throw new StoreError('공유 데이터가 준비되지 않았습니다.',503);
  return Item;
 }
 async function mutate(method,...args){
  for(let attempt=0;attempt<5;attempt++){
   const item=await read(); let next;
   const store=createStateStore(item.state,s=>{next=s;});
   const result=store[method](...args);
   try{
    await db.send(new PutCommand({TableName:table,Item:{...key,revision:item.revision+1,state:next},ConditionExpression:'#rev = :old',ExpressionAttributeNames:{'#rev':'revision'},ExpressionAttributeValues:{':old':item.revision}}));
    return result;
   }catch(e){if(e.name!=='ConditionalCheckFailedException')throw e;}
  }
  throw new StoreError('동시 변경이 많습니다. 다시 시도해 주세요.',409);
 }
 const query=async method=>createStateStore((await read()).state)[method]();
 return {ready:read,products:()=>query('products'),orders:()=>query('orders'),order:(...a)=>mutate('order',...a),cancel:(...a)=>mutate('cancel',...a),advance:(...a)=>mutate('advance',...a)};
}
