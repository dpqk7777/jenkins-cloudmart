export function buildStats(orders){
 const count=status=>orders.filter(o=>(o.status??'COMPLETED')===status).length;
 const active=orders.filter(o=>o.status!=='CANCELLED');
 return {totalOrders:orders.length,activeOrders:active.length,cancelledOrders:count('CANCELLED'),completedOrders:count('COMPLETED'),preparingOrders:count('PREPARING'),shippingOrders:count('SHIPPING'),deliveredOrders:count('DELIVERED'),netSales:active.reduce((sum,o)=>sum+o.total,0)};
}
