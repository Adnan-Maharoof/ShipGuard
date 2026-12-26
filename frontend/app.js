"use strict";
const $ = id => document.getElementById(id);
const groups = {
  "timing-fields":[["promised_delivery_days","Promised delivery (days)",0,365,1],["purchase_day_of_week","Purchase weekday",["Monday","Tuesday","Wednesday","Thursday","Friday","Saturday","Sunday"]],["purchase_month","Purchase month",["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"],1],["purchase_hour","Purchase hour (0–23)",0,23,1]],
  "order-fields":[["customer_state","Customer state",["AC","AL","AM","AP","BA","CE","DF","ES","GO","MA","MG","MS","MT","PA","PB","PE","PI","PR","RJ","RN","RO","RR","RS","SC","SE","SP","TO"]],["total_price","Order value (R$)",0,null,.01],["total_freight","Freight cost (R$)",0,null,.01],["item_count","Number of items",1,null,1],["seller_count","Number of sellers",1,null,1],["unique_products","Unique products",1,null,1]],
  "parcel-fields":[["avg_distance_km","Average distance (km)",0,null,"any",true],["max_distance_km","Maximum distance (km)",0,null,"any",true],["min_distance_km","Minimum distance (km)",0,null,"any",true],["total_weight_g","Total weight (g)",0,null,"any",true],["total_volume_cm3","Total volume (cm³)",0,null,"any",true],["max_weight_g","Heaviest item (g)",0,null,"any",true]]
};
const fields = Object.values(groups).flat();
const names = Object.fromEntries(fields.map(x=>[x[0],x[1]]));
const base = {promised_delivery_days:15,purchase_day_of_week:0,purchase_month:7,purchase_hour:14,total_price:250,total_freight:45,item_count:1,seller_count:1,avg_distance_km:1200,max_distance_km:1200,min_distance_km:1200,total_weight_g:2500,total_volume_cm3:8000,max_weight_g:2500,unique_products:1,customer_state:"RJ"};
const presets = {standard:base,urgent:{...base,promised_delivery_days:6,total_freight:85,avg_distance_km:2400,max_distance_km:2400,min_distance_km:2400,customer_state:"BA"},heavy:{...base,promised_delivery_days:24,total_price:950,total_freight:120,item_count:3,seller_count:2,unique_products:3,avg_distance_km:950,min_distance_km:400,max_distance_km:1500,total_weight_g:15000,max_weight_g:8000,total_volume_cm3:80000,customer_state:"SP"}};
let history=[], lastScore=null, animation=0, busy=false;
const reduceMotion=matchMedia("(prefers-reduced-motion: reduce)").matches;
function createFields(){
  for(const [id,defs] of Object.entries(groups)){
    for(const [name,label,min,max,step,optional] of defs){
      const wrap=document.createElement("label");wrap.htmlFor=name;wrap.textContent=label;
      let el;
      if(Array.isArray(min)){
        el=document.createElement("select");
        min.forEach((item,i)=>{const opt=document.createElement("option");opt.textContent=item;opt.value=name==="customer_state"?item:String(i+(max||0));el.append(opt)});
      } else {
        el=document.createElement("input");el.type="number";el.min=min;el.step=step;
        if(max!==null)el.max=max;
        el.required=!optional;if(optional)el.placeholder="Unknown";
      }
      el.id=name;el.name=name;wrap.append(el);$(id).append(wrap);
    }
  }
}
function setPreset(name){
  for(const [k,v] of Object.entries(presets[name]))$(k).value=v;
  document.querySelectorAll(".preset").forEach(b=>{b.classList.toggle("selected",b.dataset.preset===name);b.setAttribute("aria-pressed",String(b.dataset.preset===name))});
  $("form-error").hidden=true;
  if(!busy)clearResult();
}
function clearResult(){
  cancelAnimationFrame(animation);lastScore=null;$("risk-value").textContent="—";
  $("risk-value").style.color="";$("gauge").style.background="";
  $("result-badge").className="status neutral";$("result-badge").textContent="Awaiting input";
  $("risk-copy").textContent="Run an analysis to see the estimated delivery risk. No prediction has been made yet.";
  $("factors").className="empty";$("factors").replaceChildren();
  const icon=document.createElement("div");icon.className="empty-symbol";icon.textContent="≋";const p=document.createElement("p");p.textContent="Feature contributions will appear here after an analysis.";$("factors").append(icon,p);
  $("recommendation").textContent="Analyze an order to receive a suggested operational action.";
}
function showError(s){$("form-error").textContent=s;$("form-error").hidden=false}
function orderValues(){return Object.fromEntries(fields.map(([k])=>[k,k==="customer_state"?$(k).value:$(k).value===""?null:Number($(k).value)]))}
function validateOrder(x){
  if(x.seller_count>x.item_count||x.unique_products>x.item_count)return "Seller count and unique products must not exceed the item count.";
  if(x.min_distance_km!==null&&x.max_distance_km!==null&&x.min_distance_km>x.max_distance_km)return "Minimum distance must not exceed maximum distance.";
  if(x.avg_distance_km!==null&&((x.min_distance_km!==null&&x.avg_distance_km<x.min_distance_km)||(x.max_distance_km!==null&&x.avg_distance_km>x.max_distance_km)))return "Average distance must be between the minimum and maximum.";
  if(x.max_weight_g!==null&&x.total_weight_g!==null&&x.max_weight_g>x.total_weight_g)return "The heaviest item must not exceed total parcel weight.";
  return null;
}
async function api(path, options={}){
  const controller=new AbortController();const timer=setTimeout(()=>controller.abort(),20000);
  try{
    const response=await fetch("/api/"+path,{...options,signal:controller.signal,cache:"no-store"});
    let data;try{data=await response.json()}catch{throw new Error("API returned an unreadable response. Check that both servers are running.")}
    if(!response.ok){
      let message=Array.isArray(data.detail)?data.detail.map(x=>String(x.loc?.at(-1)||"Input")+": "+x.msg).join("; "):data.detail||data.error||"Request failed.";
      throw new Error(message);
    }
    return data;
  }catch(e){if(e.name==="AbortError")throw new Error("The request timed out. Check the backend terminal and try again.");throw e}finally{clearTimeout(timer)}
}
async function checkHealth(){
  const button=$("retry-api");button.disabled=true;$("api-state").textContent="Checking API";$("api-dot").className="";
  try{const result=await api("health");if(result.model_loaded!==true)throw new Error("Model not loaded");$("api-state").textContent="API connected";$("api-detail").textContent="Model ready";$("api-dot").className="online"}
  catch{$("api-state").textContent="API offline";$("api-detail").textContent="Start FastAPI on port 8000";$("api-dot").className="offline"}finally{button.disabled=false}
}
function percent(x,d=2){return (x*100).toFixed(d)+"%"}
function updateGauge(score,flagged){
  cancelAnimationFrame(animation);
  const from=lastScore??0;lastScore=score;
  const start=performance.now();const color=flagged?"#ff7527":"#86d6ac";
  $("risk-value").style.color=color;
  function tick(t){
    const progress=reduceMotion?1:Math.min(1,(t-start)/750), eased=1-Math.pow(1-progress,3);
    const value=from+(score-from)*eased, degrees=value*270;
    $("risk-value").textContent=percent(value,1);
    $("gauge").style.background="conic-gradient(from 225deg,"+color+" 0deg "+degrees+"deg,#393735 "+degrees+"deg 270deg,transparent 270deg 360deg)";
    if(progress<1)animation=requestAnimationFrame(tick);
  }
  animation=requestAnimationFrame(tick);
}
function renderResult(data,order){
  const score=Number(data.risk_score),threshold=Number(data.threshold);
  if(!Number.isFinite(score)||score<0||score>1||!Number.isFinite(threshold)||typeof data.flagged!=="boolean"||!Array.isArray(data.explanation))throw new Error("Unexpected prediction response. Check the API schema.");
  const flagged=data.flagged;
  updateGauge(score,flagged);
  $("result-badge").textContent=flagged?"High risk":"Not flagged";$("result-badge").className="status "+(flagged?"high":"low");
  $("threshold-result").textContent=percent(threshold);$("threshold-card").textContent=percent(threshold);
  $("risk-copy").textContent=flagged?"This order exceeds the selected alert threshold and merits human review.":"This order falls below the alert threshold. Delays remain possible; continue normal monitoring.";
  const factors=data.explanation.filter(x=>typeof x.feature==="string"&&Number.isFinite(Number(x.contribution))).slice(0,5);
  const max=Math.max(.001,...factors.map(f=>Math.abs(Number(f.contribution))));
  $("factors").className="factor-list";$("factors").replaceChildren();
  factors.forEach((factor,i)=>{
    const contribution=Number(factor.contribution),div=document.createElement("div");
    const top=document.createElement("div");top.className="factor-top";
    const label=document.createElement("strong");label.textContent=names[factor.feature]||factor.feature.replaceAll("_"," ");
    const value=document.createElement("span");value.textContent=(contribution>0?"+":"")+contribution.toFixed(3);
    top.append(label,value);const track=document.createElement("div");track.className="bartrack";const bar=document.createElement("div");
    bar.className="factor-bar "+(contribution>=0?"red":"green");bar.style.width=Math.abs(contribution)/max*100+"%";bar.style.animationDelay=(i*60)+"ms";track.append(bar);div.append(top,track);$("factors").append(div);
  });
  if(!factors.length)$("factors").textContent="No feature contributions returned.";
  $("recommendation").textContent=flagged?"Review the promised date and seller dispatch readiness. Consider expedited handling if feasible, and monitor the order closely.":"Proceed with standard dispatch and routine tracking. Reassess if shipping conditions change.";
  history.unshift({time:new Date(),order,score,threshold,flagged});renderHistory();
}
async function submit(e){
  e.preventDefault();if(busy)return;
  $("form-error").hidden=true;const order=orderValues();const error=validateOrder(order);if(error){showError(error);return}
  busy=true;$("top-submit").disabled=true;$("predict-btn").disabled=true;$("reset-btn").disabled=true;$("predict-label").textContent="Analyzing…";
  document.querySelectorAll("#order-form input,#order-form select,.preset").forEach(el=>el.disabled=true);
  try{const result=await api("predict",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(order)});renderResult(result,order);document.querySelector(".risk-panel").scrollIntoView({behavior:reduceMotion?"instant":"smooth",block:"nearest"});$("api-state").textContent="API connected";$("api-detail").textContent="Model ready";$("api-dot").className="online"}
  catch(err){showError(err.message==="Failed to fetch"?"Cannot reach the local dashboard server. Restart serve.py and refresh.":err.message);checkHealth()}
  finally{busy=false;$("top-submit").disabled=false;$("predict-btn").disabled=false;$("reset-btn").disabled=false;$("predict-label").textContent="Analyze delivery risk";document.querySelectorAll("#order-form input,#order-form select,.preset").forEach(el=>el.disabled=false)}
}
function makeMetric(label,value,detail){
  const el=document.createElement("article");el.className="metric";
  const a=document.createElement("span");a.className="metric-label";a.textContent=label;const b=document.createElement("strong");b.textContent=value;const c=document.createElement("small");c.textContent=detail;el.append(a,b,c);return el;
}
function renderHistory(){
  const flagged=history.filter(x=>x.flagged).length;
  $("history-metrics").replaceChildren(makeMetric("Assessments",history.length,"This browser session"),makeMetric("Flagged orders",flagged,"Needs review"),makeMetric("Not flagged",history.length-flagged,"Standard monitoring"));
  $("export-btn").disabled=history.length===0;
  const container=$("history-table");container.replaceChildren();
  if(!history.length){const p=document.createElement("p");p.className="empty";p.textContent="No assessments yet. Analyze an order to start your history.";container.append(p);return}
  const scroll=document.createElement("div");scroll.className="table-scroll";const table=document.createElement("table"),head=document.createElement("thead"),hr=document.createElement("tr");
  ["Time","State","Promised days","Model score","Alert"].forEach(x=>{let th=document.createElement("th");th.textContent=x;hr.append(th)});head.append(hr);table.append(head);
  const body=document.createElement("tbody");
  history.forEach(h=>{let tr=document.createElement("tr");[h.time.toLocaleTimeString(),h.order.customer_state,h.order.promised_delivery_days,percent(h.score),h.flagged?"High risk":"Not flagged"].forEach((v,i)=>{let td=document.createElement("td");if(i===4){let badge=document.createElement("span");badge.className="status "+(h.flagged?"high":"low");badge.textContent=v;td.append(badge)}else{td.textContent=v;if(i===3)td.className="table-score"}tr.append(td)});body.append(tr)});table.append(body);scroll.append(table);container.append(scroll);
}
function exportHistory(){
  if(!history.length)return;
  const rows=[["timestamp","customer_state","promised_delivery_days","risk_score","threshold","flagged"],...history.map(h=>[h.time.toISOString(),h.order.customer_state,h.order.promised_delivery_days,h.score,h.threshold,h.flagged])];
  const url=URL.createObjectURL(new Blob([rows.map(r=>r.join(",")).join("\r\n")],{type:"text/csv;charset=utf-8"}));
  const link=document.createElement("a");link.href=url;link.download="shipguard_predictions.csv";link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function renderImpact(){
  const success=Number($("success").value),value=Math.max(0,Number($("delay-value").value)||0),review=Math.max(0,Number($("review-cost").value)||0);
  const prevented=159*success/100,gross=prevented*value,cost=2182*review;
  const currency=n=>new Intl.NumberFormat("en-BR",{style:"currency",currency:"BRL"}).format(n);
  $("success-val").textContent=success+"%";$("prevented").textContent=prevented.toFixed(1);$("gross").textContent=currency(gross);$("cost").textContent=currency(cost);$("net").textContent=currency(gross-cost);$("net").style.color=gross>=cost?"var(--accent)":"var(--red)";
}
function route(){
  const key=location.hash.slice(1),page=["overview","predict","history","model","impact"].includes(key)?key:"overview";
  document.querySelectorAll(".page").forEach(el=>el.classList.toggle("active",el.id==="page-"+page));
  document.querySelectorAll(".nav").forEach(el=>{const active=el.dataset.page===page;el.classList.toggle("active",active);if(active)el.setAttribute("aria-current","page");else el.removeAttribute("aria-current")});
  $("breadcrumb").textContent={overview:"Overview",predict:"Risk assessment",history:"Prediction history",model:"Model insights",impact:"Impact simulator"}[page];if(page==="overview")overview();window.scrollTo({top:0,behavior:"instant"});
}
setupOverview();createFields();setPreset("standard");renderHistory();renderImpact();route();checkHealth();
document.querySelectorAll(".preset").forEach(b=>b.addEventListener("click",()=>setPreset(b.dataset.preset)));
$("order-form").addEventListener("submit",submit);
$("order-form").addEventListener("input",()=>{if(busy)return;document.querySelectorAll(".preset").forEach(b=>{b.classList.remove("selected");b.setAttribute("aria-pressed","false")});if(lastScore!==null)clearResult();$("form-error").hidden=true});
$("reset-btn").addEventListener("click",()=>setPreset("standard"));
$("retry-api").addEventListener("click",checkHealth);
$("export-btn").addEventListener("click",exportHistory);
["success","delay-value","review-cost"].forEach(id=>$(id).addEventListener("input",renderImpact));
window.addEventListener("hashchange",route);
function setupOverview(){
  window.expanded=false;
  for(const id of ["period","series","sort"])$(id).onchange=overview;
  $("expand").onclick=()=>{window.expanded=!window.expanded;overview()};
  new ResizeObserver(()=>{if($("volume").clientWidth)overview()}).observe($("volume").parentNode);
}
function overview(){
 const year=$("period").value, idx=+$("series").value, sort=+$("sort").value, regions={}, totals=[0,0],values=[];
 const fmt=n=>n.toLocaleString("en-US"),date=m=>new Date(m+"-01T12:00:00").toLocaleDateString("en-US",{month:"short",year:"numeric"});
 for(const [m,g] of Object.entries(monthly)){
  if(!m.startsWith(year))continue;
  let val=0;
  for(const [st,[n,l]] of Object.entries(g)){
   const r=regions[st]??=[0,0];r[0]+=n;r[1]+=l;totals[0]+=n;totals[1]+=l;val+=idx?l:n;
  }
  values.push([date(m),val]);
 }
 const [n,l]=totals;
 $("summary").replaceChildren(makeMetric("Delivered orders",fmt(n),"Completed deliveries"),makeMetric("On time",fmt(n-l),percent(1-l/n)+" of orders"),makeMetric("Late deliveries",fmt(l),percent(l/n)+" of orders"));
 $("span").textContent=values[0][0]+" – "+values.at(-1)[0]+" · by purchase month";
 $("ring").style.setProperty("--late",percent(l/n));$("rate").textContent=percent(1-l/n,1);
 $("legend").innerHTML='<div>On time <b>'+fmt(n-l)+'</b></div><div>Late <b>'+fmt(l)+'</b></div>';
 const states={SP:"São Paulo",RJ:"Rio de Janeiro",MG:"Minas Gerais",RS:"Rio Grande do Sul",PR:"Paraná",SC:"Santa Catarina",BA:"Bahia",DF:"Distrito Federal",ES:"Espírito Santo",GO:"Goiás",PE:"Pernambuco",CE:"Ceará",PA:"Pará",MT:"Mato Grosso",MA:"Maranhão",MS:"Mato Grosso do Sul",PB:"Paraíba",PI:"Piauí",RN:"Rio Grande do Norte",AL:"Alagoas",SE:"Sergipe",TO:"Tocantins",RO:"Rondônia",AM:"Amazonas",AC:"Acre",AP:"Amapá",RR:"Roraima"};
 const score=a=>sort===2?a[1]/a[0]:a[sort];
 $("regions").innerHTML=Object.entries(regions).sort((a,b)=>score(b[1])-score(a[1])).slice(0,window.expanded?27:5).map(([s,[count,late]])=>'<tr><td><b>'+s+'</b> '+states[s]+'</td><td>'+fmt(count)+'</td><td>'+fmt(count-late)+'</td><td>'+fmt(late)+'</td><td><span class="ratebar"><i style="width:'+percent(late/count)+'"></i></span>'+percent(late/count)+'</td></tr>').join("");
 $("expand").textContent=window.expanded?"Show fewer ↑":"Show all states ↓";
 const canvas=$("volume"),w=canvas.clientWidth,h=canvas.clientHeight,dpr=window.devicePixelRatio||1;if(w<10)return;
 canvas.width=w*dpr;canvas.height=h*dpr;const c=canvas.getContext("2d");c.scale(dpr,dpr);
 const base=h-30,step=Math.ceil(Math.max(...values.map(a=>a[1]))/4/100)*100;
 const points=values.map(([,v],i)=>[38+(w-50)*i/(values.length-1),base-v/(4*step)*(base-9)]);
 const color=idx?"#ffbd65":"#ff751f";
 function draw(focus=-1){
 c.clearRect(0,0,w,h);c.font="12px Segoe UI, sans-serif";c.fillStyle="#aaa7a4";c.textAlign="left";
 for(let i=0;i<=4;i++){let y=base-i*(base-9)/4;c.fillText(i*step>=1000?i*step/1000+"k":String(i*step),0,y+4);c.strokeStyle="#31302e";c.beginPath();c.moveTo(38,y);c.lineTo(w-10,y);c.stroke()}
 const path=new Path2D();points.forEach(([x,y],i)=>{if(!i)path.moveTo(x,y);else{const [px,py]=points[i-1];path.bezierCurveTo(px+(x-px)*.43,py,x-(x-px)*.43,y,x,y)}
 if(i%Math.ceil(values.length/(w/75))===0&&x<w-20){c.textAlign="center";c.fillText(values[i][0].replace(" 20"," ’"),x,h-6)}});
 c.lineWidth=2.6;c.strokeStyle=color;c.stroke(path);path.lineTo(w-12,base);path.lineTo(38,base);path.closePath();let fill=c.createLinearGradient(0,0,0,base);fill.addColorStop(0,color+"70");fill.addColorStop(1,color+"02");c.fillStyle=fill;c.fill(path);
 const [x,y]=points[focus<0?points.length-1:focus];c.beginPath();c.arc(x,y,5,0,7);c.fillStyle=color;c.fill();c.strokeStyle="#151515";c.stroke();
 }
 draw();$("tooltip").hidden=true;
 canvas.onpointermove=e=>{const i=Math.min(points.length-1,Math.max(0,Math.round((e.offsetX-38)/(w-50)*(points.length-1))));draw(i);const t=$("tooltip");t.hidden=false;t.style.left=Math.max(0,Math.min(w-150,points[i][0]-65))+"px";t.style.top=Math.max(0,points[i][1]-40)+"px";t.textContent=values[i][0]+" · "+fmt(values[i][1])};
 canvas.onpointerleave=()=>{draw();$("tooltip").hidden=true};
 canvas.setAttribute("aria-label",values.map(a=>a.join(": ")).join(", "));
}
