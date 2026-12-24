const $=id=>document.getElementById(id), won=n=>new Intl.NumberFormat('ko-KR',{style:'currency',currency:'KRW'}).format(n), esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const icons={cloud:'<path d="M16 44h32a12 12 0 0 0 0-24 18 18 0 0 0-34 4A10 10 0 0 0 16 44Z"/><path d="M32 28v23m-7-7 7 7 7-7"/>',cpu:'<rect x="15" y="15" width="34" height="34" rx="6"/><rect x="24" y="24" width="16" height="16" rx="3"/><path d="M22 6v9m10-9v9m10-9v9M22 49v9m10-9v9m10-9v9M6 22h9M6 32h9M6 42h9m34-20h9m-9 10h9m-9 10h9"/>',bot:'<rect x="12" y="19" width="40" height="33" rx="10"/><path d="M32 19V9m-5 0h10M5 30v12m54-12v12M25 43h14"/><circle cx="23" cy="32" r="3"/><circle cx="41" cy="32" r="3"/>',network:'<rect x="23" y="5" width="18" height="15" rx="3"/><rect x="5" y="43" width="18" height="15" rx="3"/><rect x="41" y="43" width="18" height="15" rx="3"/><path d="M32 20v14M14 43v-9h36v9"/>',database:'<ellipse cx="32" cy="15" rx="22" ry="9"/><path d="M10 15v35c0 12 44 12 44 0V15M10 32c0 12 44 12 44 0"/>',box:'<path d="M32 6 57 20v25L32 59 7 45V20Z M7 20l25 14 25-14M32 34v25M20 13l25 14"/>'};
const colors={blue:['#71d9ff','#215a9a'],purple:['#c0a0ff','#573a9a'],pink:['#ff9dd4','#833c78'],teal:['#63efcb','#1e746b'],orange:['#ffc082','#885327'],indigo:['#a4adff','#424b9a']};
let products=[],orders=[],info={},category='All',cart=new Map(),busy=false,timer;
async function api(path,opts){const res=await fetch(path,opts);const data=await res.json();if(!res.ok)throw Error(data.error||`HTTP ${res.status}`);return data;}
function toast(text){$('toast').textContent=text;$('toast').classList.add('show');clearTimeout(timer);timer=setTimeout(()=>$('toast').classList.remove('show'),3000);}
function renderProducts(){const q=$('search').value.trim().toLowerCase();const selected=products.filter(p=>(category==='All'||p.category===category)&&`${p.name} ${p.desc}`.toLowerCase().includes(q));$('products').innerHTML=selected.map(p=>{const [a,g]=colors[p.color];return `<article class="product" style="--accent:${a};--glow:${g}"><div class="product-art"><span class="tag">${esc(p.tag)}</span><svg viewBox="0 0 64 64" aria-hidden="true" stroke-linecap="round" stroke-linejoin="round">${icons[p.icon]}</svg></div><div class="product-body"><span class="category">${esc(p.category.toUpperCase())}</span><h3>${esc(p.name)}</h3><p>${esc(p.desc)}</p><div class="price-row"><div><span class="price">${won(p.price)}</span><span class="stock">재고 ${p.stock}개</span></div><button class="add" data-add="${esc(p.id)}" ${p.stock===0?'disabled':''}>+ 담기</button></div></div></article>`;}).join('')||'<p class="muted">검색 결과가 없습니다.</p>';}
function renderFilters(){$('filters').innerHTML=['All',...new Set(products.map(p=>p.category))].map(c=>`<button data-cat="${esc(c)}" class="${c===category?'active':''}">${c==='All'?'전체 상품':esc(c)}</button>`).join('');}
function renderCart(){let subtotal=0,count=0;const lines=[];for(const [id,qty] of cart){const p=products.find(x=>x.id===id);if(!p)continue;subtotal+=p.price*qty;count+=qty;lines.push(`<div class="cartline"><div><strong>${esc(p.name)}</strong><div class="muted">${won(p.price*qty)}</div></div><div class="qty"><button data-minus="${id}">−</button>${qty}<button data-plus="${id}">+</button><button data-remove="${id}" aria-label="삭제">×</button></div></div>`);}const policy=info.policy||{threshold:Infinity,discountPercent:0};const automatic=subtotal>=policy.threshold?Math.floor(subtotal*policy.discountPercent/100):0;const code=$('couponCode').value.trim().toUpperCase();const coupon=(info.coupons||[]).find(c=>c.code===code);const invalid=Boolean(code&&!coupon);const offer=!coupon?0:coupon.type==='percent'?Math.floor(subtotal*coupon.value/100):coupon.value;const discount=Math.min(subtotal,Math.max(automatic,offer));$('couponMessage').textContent=invalid?'유효한 쿠폰을 입력해 주세요.':code?(offer>automatic?'쿠폰 할인 적용':'기존 구매 할인 유지 (중복 할인 없음)'):'구매 할인과 쿠폰 중 더 큰 할인 적용';$('cartItems').innerHTML=lines.join('')||'<p class="muted">장바구니가 비어 있습니다.</p>';$('count').textContent=count;$('subtotal').textContent=won(subtotal);$('discount').textContent=won(discount);$('total').textContent=won(subtotal-discount);$('checkout').disabled=busy||count===0||invalid;}
function add(id){const p=products.find(x=>x.id===id);if(!p)return;const qty=(cart.get(id)||0)+1;if(qty>p.stock)return toast('재고 수량을 초과할 수 없습니다.');cart.set(id,qty);renderCart();toast(`${p.name} 장바구니 추가`);}
let cancelling=false;
const statusNames={COMPLETED:'주문 완료',PREPARING:'배송 준비',SHIPPING:'배송 중',DELIVERED:'배송 완료',CANCELLED:'취소 완료'};
function renderOrders(){
 $('orderList').innerHTML=orders.map(o=>{
  const status=o.status||'COMPLETED';
  const canCancel=['COMPLETED','PREPARING'].includes(status);
  const canAdvance=['COMPLETED','PREPARING','SHIPPING'].includes(status);
  return `<div class="order"><div><strong>${esc(o.items.map(i=>`${i.name} × ${i.quantity}`).join(', '))}</strong><br><small>${esc(new Date(o.createdAt).toLocaleString('ko-KR'))} · ${esc(o.id.slice(0,8))}</small><br><span class="order-state ${status==='CANCELLED'?'cancelled':'completed'}">${esc(statusNames[status]||status)}</span></div><div class="order-action"><strong>${won(o.total)}</strong>${canAdvance?`<button type="button" class="advance-order" data-advance="${esc(o.id)}" ${cancelling?'disabled':''}>다음 배송 상태 →</button>`:''}${canCancel?`<button type="button" class="cancel-order" data-cancel="${esc(o.id)}" ${cancelling?'disabled':''}>주문 취소</button>`:''}</div></div>`;
 }).join('')||'<p class="muted">아직 주문 내역이 없습니다.</p>';
}
$('orderList').onclick=async e=>{
 const button=e.target.closest('[data-cancel],[data-advance]');
 if(!button||cancelling)return;
 const cancel=Boolean(button.dataset.cancel);const id=button.dataset.cancel||button.dataset.advance;
 if(cancel&&!confirm('주문을 취소하고 재고를 복구할까요?'))return;
 cancelling=true;renderOrders();
 try{await api('/api/orders/'+encodeURIComponent(id)+(cancel?'/cancel':'/next-status'),{method:'POST'});toast(cancel?'주문 취소 및 재고 복구 완료':'배송 상태 변경 완료');await refresh();}
 catch(e){toast(e.message);await refresh().catch(()=>{});}
 finally{cancelling=false;renderOrders();}
};
function renderStats(s){
 const cards=[['총 주문',s.totalOrders+'건'],['정상 주문',s.activeOrders+'건'],['취소',s.cancelledOrders+'건'],['주문 완료',s.completedOrders+'건'],['배송 준비',s.preparingOrders+'건'],['배송 중',s.shippingOrders+'건'],['배송 완료',s.deliveredOrders+'건'],['순 주문 금액',won(s.netSales)]];
 $('statsPanel').innerHTML=cards.map(([label,value])=>`<div><small>${esc(label)}</small><strong>${esc(value)}</strong></div>`).join('');
}
async function refresh(){const [p,o,s]=await Promise.all([api('/api/products'),api('/api/orders'),api('/api/stats')]);products=p;orders=o;$('productCount').textContent=products.length;renderFilters();renderProducts();renderCart();renderOrders();renderStats(s);}
async function health(){try{const h=await api('/health');$('status').textContent=h.status==='ok'?'ONLINE':'CHECK';$('status').classList.toggle('green',h.status==='ok');}catch{$('status').textContent='OFFLINE';$('status').classList.remove('green');}}
$('filters').onclick=e=>{const c=e.target.dataset.cat;if(c){category=c;renderFilters();renderProducts();}};$('search').oninput=renderProducts;$('products').onclick=e=>{if(e.target.dataset.add)add(e.target.dataset.add);};$('cartOpen').onclick=()=>{$('cart').showModal();};$('cartClose').onclick=()=>$('cart').close();$('cartItems').onclick=e=>{const {minus,plus,remove}=e.target.dataset;if(plus)add(plus);if(minus){const n=(cart.get(minus)||1)-1;n?cart.set(minus,n):cart.delete(minus);}if(remove)cart.delete(remove);renderCart();};$('couponCode').oninput=renderCart;$('couponChips').onclick=e=>{if(e.target.dataset.coupon){$('couponCode').value=e.target.dataset.coupon;renderCart();}};$('refreshOrders').onclick=()=>refresh().catch(e=>toast(e.message));$('checkout').onclick=async()=>{if(busy)return;busy=true;renderCart();try{const o=await api('/api/orders',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({items:[...cart].map(([id,quantity])=>({id,quantity})),coupon:$('couponCode').value.trim()})});cart.clear();$('couponCode').value='';$('cart').close();toast(`주문 완료 · ${won(o.total)}`);await refresh();}catch(e){toast(e.message);await refresh().catch(()=>{});}finally{busy=false;renderCart();}};
try{info=await api('/api/info');$('couponChips').innerHTML=(info.coupons||[]).map(c=>`<button type="button" data-coupon="${esc(c.code)}">${esc(c.code)} · ${c.type==='percent'?c.value+'%':won(c.value)}</button>`).join('');$('version').textContent=`v${info.version}`;$('build').textContent=info.build==='local'?'LOCAL':`#${info.build}`;$('commit').textContent=`Git Commit: ${info.commit.slice(0,12)}`;$('promo').textContent=info.policy.discountPercent?`✦ ${won(info.policy.threshold)} 이상 구매 시 ${info.policy.discountPercent}% 할인`:'✦ CLOUD · AI · DEVOPS 교육용 스토어';await refresh();}catch(e){toast(e.message);}health();setInterval(health,15000);

// AI service is isolated from the existing shopping and order workflow.
async function aiHealth() {
    try {
        const h = await api('/api/ai/health');
        $('aiStatus').textContent = h.status === 'ok' ? `AI ONLINE · v${h.version}` : 'AI CHECK';
    } catch {
        $('aiStatus').textContent = 'AI OFFLINE · 기존 쇼핑 기능은 이용 가능';
    }
}
$('aiForm').onsubmit = async e => {
    e.preventDefault();
    const mode = e.submitter?.value === 'agent' ? 'agent' : 'recommend';
    const question = $('aiQuestion').value.trim();
    if (!question) return;
    const rawBudget = $('aiBudget').value;
    const budget = rawBudget === '' ? null : Number(rawBudget);
    const buttons = [...$('aiForm').querySelectorAll('button')];
    buttons.forEach(b => b.disabled = true);
    $('aiAnswer').textContent = '조회 중…';
    $('aiTools').textContent = '';
    $('aiResults').replaceChildren();
    try {
        const data = await api('/api/ai/' + mode, {
            method: 'POST',
            headers: {'Content-Type':'application/json'},
            body: JSON.stringify({question, budget}),
            signal: AbortSignal.timeout(25000)
        });
        const matches = mode === 'recommend' ? data.products :
            data.tools?.includes('search_products') && Array.isArray(data.result) ? data.result : [];
        $('aiAnswer').textContent = mode === 'recommend' ?
            (matches.length ? '조건에 맞는 추천 상품입니다.' : '조건에 맞는 상품이 없습니다.') : data.answer;
        $('aiTools').textContent = mode === 'agent' ? `모드: ${data.mode} · 호출 도구: ${data.tools.join(', ')}` : 'TF-IDF · 코사인 유사도 · 예산 및 재고 필터';
        $('aiResults').innerHTML = matches.map(p => `<div><small>추천 상품</small><strong>${esc(p.name)}</strong><p>${esc(won(p.price))} · 재고 ${esc(p.stock)}개</p><button type="button" class="outline" data-ai-add="${esc(p.id)}">장바구니 담기</button></div>`).join('');
    } catch {
        $('aiAnswer').textContent = 'AI 서비스에 접근할 수 없습니다. 기존 상품·주문 기능은 이용할 수 있습니다.';
    } finally {
        buttons.forEach(b => b.disabled = false);
    }
};
$('aiResults').onclick = async e => {
    const id = e.target.closest('[data-ai-add]')?.dataset.aiAdd;
    if (!id) return;
    try { await refresh(); add(id); } catch (err) { toast(err.message); }
};
aiHealth();
