import { existsSync, mkdirSync, readFileSync, writeFileSync, renameSync } from 'node:fs';
import { dirname } from 'node:path';
import { randomUUID } from 'node:crypto';
export const policy = { threshold: 200000, discountPercent: 10 };
// Coupon codes may be reused across separate educational orders.
const coupons = [
 {code:'CLOUD10',type:'percent',value:10},
 {code:'AI20',type:'percent',value:20},
 {code:'WELCOME5000',type:'fixed',value:5000},
 {code:'EXPIRED10',type:'percent',value:10,expiresAt:'2000-01-01T00:00:00Z'}
];
const isActive = c => !c.expiresAt || Date.now() < Date.parse(c.expiresAt);
export const activeCoupons = () => coupons.filter(isActive).map(({code,type,value})=>({code,type,value}));
function resolveCoupon(raw) {
 if (raw === undefined || raw === null || raw === '') return null;
 if (typeof raw !== 'string') throw new StoreError('쿠폰은 한 개만 입력해 주세요.');
 const code = raw.trim().toUpperCase();
 if (!code) return null;
 const coupon = coupons.find(c=>c.code===code);
 if (!coupon || !isActive(coupon)) throw new StoreError('유효하지 않거나 만료된 쿠폰입니다.');
 return coupon;
}
export const catalog = [
 {id:'cloud',name:'Cloud Compute Pro',category:'Cloud',desc:'고성능 클라우드 컴퓨팅 학습 패키지',price:129000,stock:12,icon:'cloud',color:'blue',tag:'BEST SELLER'},
 {id:'gpu',name:'AI GPU Accelerator',category:'AI',desc:'딥러닝 및 모델 추론 워크스테이션',price:249000,stock:8,icon:'cpu',color:'purple',tag:'AI READY'},
 {id:'agent',name:'Agent Developer Kit',category:'AI',desc:'AI 에이전트와 도구 호출 개발 키트',price:89000,stock:20,icon:'bot',color:'pink',tag:'NEW'},
 {id:'network',name:'Network Lab Studio',category:'Network',desc:'VPC 및 네트워크 실습 장비 세트',price:79000,stock:15,icon:'network',color:'teal',tag:'LAB EDITION'},
 {id:'storage',name:'Object Storage Vault',category:'Cloud',desc:'데이터 레이크 및 백업 학습 패키지',price:59000,stock:18,icon:'database',color:'orange',tag:'ESSENTIAL'},
 {id:'container',name:'Container DevOps Kit',category:'DevOps',desc:'Docker 및 CI/CD 자동화 학습 키트',price:99000,stock:10,icon:'box',color:'indigo',tag:'DEVOPS'}
];
export class StoreError extends Error { constructor(message,status=400){super(message);this.status=status;} }
export function createStore(file) {
 const state=existsSync(file)?JSON.parse(readFileSync(file,'utf8')):{products:structuredClone(catalog),orders:[]};
 return createStateStore(state,next=>{
  mkdirSync(dirname(file),{recursive:true});
  const temp=`${file}.${randomUUID()}.tmp`;
  writeFileSync(temp,JSON.stringify(next,null,2),{mode:0o600});
  renameSync(temp,file);
 });
}
export function createStateStore(initial,persist=()=>{}) {
 let state=structuredClone(initial);
 function save(next){persist(next);state=next;}
 return {
  products:()=>structuredClone(state.products), orders:()=>structuredClone(state.orders).map(o=>({...o,status:o.status??'COMPLETED'})),
  advance(id){
   const next=structuredClone(state);
   const order=next.orders.find(o=>o.id===id);
   if(!order)throw new StoreError('존재하지 않는 주문입니다.',404);
   const status={COMPLETED:'PREPARING',PREPARING:'SHIPPING',SHIPPING:'DELIVERED'}[order.status??'COMPLETED'];
   if(!status)throw new StoreError('배송 상태를 변경할 수 없습니다.',409);
   order.status=status;order.updatedAt=new Date().toISOString();
   save(next);return structuredClone(order);
  },
  cancel(id){
   const next=structuredClone(state);
   const order=next.orders.find(o=>o.id===id);
   if(!order)throw new StoreError('존재하지 않는 주문입니다.',404);
   if(!['COMPLETED','PREPARING'].includes(order.status??'COMPLETED'))throw new StoreError('취소할 수 없는 주문입니다.',409);
   for(const item of order.items){
    const product=next.products.find(p=>p.id===item.id);
    if(!product)throw new StoreError('재고 복구 대상 상품이 없습니다.',409);
    product.stock+=item.quantity;
   }
   order.status='CANCELLED';
   order.cancelledAt=new Date().toISOString();
   save(next);
   return structuredClone(order);
  },
  order(items,rawCoupon){
   const coupon=resolveCoupon(rawCoupon);
   if(!Array.isArray(items)||!items.length||items.length>30)throw new StoreError('상품을 선택해 주세요.');
   const quantities=new Map();
   for(const item of items){if(!item||typeof item.id!=='string'||!Number.isInteger(item.quantity)||item.quantity<1||item.quantity>100)throw new StoreError('수량은 1~100 사이의 정수여야 합니다.'); quantities.set(item.id,(quantities.get(item.id)||0)+item.quantity);}
   const next=structuredClone(state); const lines=[];
   for(const [id,quantity] of quantities){const p=next.products.find(p=>p.id===id);if(!p)throw new StoreError('존재하지 않는 상품입니다.',404);if(quantity>p.stock)throw new StoreError(`${p.name} 재고가 부족합니다.`,409);p.stock-=quantity;lines.push({id,name:p.name,quantity,unitPrice:p.price,total:p.price*quantity});}
   const subtotal=lines.reduce((a,b)=>a+b.total,0);const automaticDiscount=subtotal>=policy.threshold?Math.floor(subtotal*policy.discountPercent/100):0;
   const couponDiscount=!coupon?0:coupon.type==='percent'?Math.floor(subtotal*coupon.value/100):coupon.value;
   const discount=Math.min(subtotal,Math.max(automaticDiscount,couponDiscount));
   const order={id:randomUUID(),status:'COMPLETED',createdAt:new Date().toISOString(),items:lines,subtotal,discount,total:subtotal-discount,coupon:coupon?.code||null,discountSource:couponDiscount>automaticDiscount?'coupon':automaticDiscount>0?'automatic':'none'};next.orders.unshift(order);save(next);return structuredClone(order);
  }
 };
}
