// Shared by the daily report and staff print history.
const reportText=(km,en,zh)=>({km,en,zh}[document.documentElement.lang]||km);
async function fetchReportRows(day,phone='',signal){
 const query=new URLSearchParams({day,phone}),rows=[];
 while(true){
  const response=await fetch('/api/daily-sales?'+query,{signal});
  if(!response.ok)throw Error('report');
  const page=await response.json();rows.push(...page.rows);
  if(!page.more)return rows;
  query.set('after',page.rows.at(-1).cursor);
 }
}
function summarizeReport(rows,search=false){
 const unique=new Map(),products=new Map();let total=0,riel=0,missing=0,requests=0,confirmed=0;
 rows.sort((a,b)=>a.created-b.created||a.cursor.localeCompare(b.cursor));
 for(const row of rows){
  requests+=row.pages;confirmed+=row.confirmed||0;
  row.d=JSON.parse(row.order_draft)||{};row.s=JSON.parse(row.sale_data);
  unique.set(JSON.stringify([row.cursor[0],row.staff,row.d.saleKey||row.id]),row);
 }
 for(const r of unique.values()){
  if(!search&&r.origin&&r.origin!==r.day)continue;
  if(r.s?.total==null){missing++;continue}
  total+=r.s.total;riel+=r.s.riel;
  for(const [name,qty,cost] of r.s.items){
   const item=products.get(name)||[0,0];item[0]+=qty;item[1]+=cost;products.set(name,item);
  }
 }
 return {unique,products,total,riel,missing,requests,confirmed};
}
function reportScope(layout){
 return document.documentElement.dataset?.scope==='admin'?reportText('អ្នកព្រីនទាំងអស់','All staff','所有打印人'):layout.tables.at(-1).rows[0]?.[0]||reportText('របស់ខ្ញុំ','My sales','我的销售');
}
function reportLayout(summary,selectedDay){
 const t=reportText, usd=n=>'$'+(n/100).toFixed(2),khr=n=>n===null?'—':n.toLocaleString('en-US')+' ៛';
 const labels={bills:t('បុងលក់','Receipts','销售单数'),units:t('ចំនួនទំនិញ','Units sold','销量'),product:t('ផលិតផល','Product','商品'),day:t('ថ្ងៃ','Date','日期'),staff:t('អ្នកព្រីន','Printed by','打印人'),total:t('សរុប','Total','合计'),best:t('លក់ដាច់ជាងគេ','Best seller','畅销商品')};
 const sellers=new Map(),days=new Map(),products=new Map();
 let units=0,bills=0,goods=0,goodsKHR=0,delivery=0,deliveryKHR=0,splitKnown=true,paid=0;
 function group(map,key,name){if(!map.has(key))map.set(key,{name,count:0,qty:0,cents:0,khr:0,items:new Map()});return map.get(key)}
 for(const r of summary.unique.values()){
  if(selectedDay&&r.origin&&r.origin!==r.day)continue;
  if(r.s?.total==null)continue;
  const sale=r.s,rate=sale.rate,known=Number.isFinite(rate)&&rate>0;
  const seller=group(sellers,r.cursor[0]+r.staff,r.seller),day=group(days,r.day,r.day);
  const ids=new Set();let subtotal=0,quantity=0,lineKHR=0;
  for(const [name,qty,cost] of sale.items){
   const p=group(products,name,name);if(!ids.has(name)){p.count++;ids.add(name)}
   p.qty+=qty;p.cents+=cost;
   if(known){const amount=Math.round(cost*rate/100);lineKHR+=amount;if(p.khr!==null)p.khr+=amount}else p.khr=null;
   subtotal+=cost;quantity+=qty;day.items.set(name,(day.items.get(name)||0)+qty);
  }
  const fee=sale.total-subtotal;goods+=subtotal;delivery+=fee;goodsKHR+=lineKHR;
  if(known)deliveryKHR+=Math.round(fee*rate/100);else splitKnown=false;
  bills++;units+=quantity;if(r.d.payment==='paid')paid++;
  for(const g of [seller,day]){g.count++;g.qty+=quantity;g.cents+=sale.total;g.khr+=sale.riel}
 }
 const cards=[[labels.bills,bills],[labels.units,units],[t('សរុបជាដុល្លារ','Total USD','美元合计'),usd(summary.total)],[t('សរុបជារៀល','Total KHR','瑞尔合计'),khr(summary.riel)]];
 const metrics=[t('សន្លឹកស្នើព្រីន','Sheets requested','请求打印')+' '+summary.requests,t('បញ្ជាក់ព្រីនរួច','Confirmed printed','确认打印')+' '+summary.confirmed,t('បានបង់','Paid','已付款')+' '+paid,t('មិនទាន់បង់','Unpaid','未付款')+' '+(bills-paid)];
 if(summary.missing)metrics.push(t('បុងខ្វះតម្លៃ','Unpriced receipts','缺少价格')+' '+summary.missing);
 const cols=[labels.bills,labels.units,'USD','KHR'],totals=[bills,units,usd(summary.total),khr(summary.riel)];
 const ranked=[...products.values()].sort((a,b)=>b.qty-a.qty||b.cents-a.cents);
 const row=g=>[g.count,g.qty,usd(g.cents),khr(g.khr)];
 const tables=[
 {title:t('ផលិតផលលក់ដាច់','Best-selling products','畅销商品排行'),cols:[labels.product,...cols],rows:ranked.map((g,i)=>[(i+1)+'. '+g.name,...row(g)]),sum:[labels.total,bills,units,usd(goods),khr(splitKnown?goodsKHR:null)]},
 {title:t('ទឹកប្រាក់លក់','Sales breakdown','销售金额明细'),cols:[t('ប្រភេទ','Category','类别'),'USD','KHR'],rows:[[t('ទំនិញ','Merchandise','商品金额'),usd(goods),khr(splitKnown?goodsKHR:null)],[t('ថ្លៃដឹក','Delivery','运费'),usd(delivery),khr(splitKnown?deliveryKHR:null)],[t('កែតម្រូវ / បង្គត់','Adjustment / rounding','调整 / 舍入'),usd(0),khr(splitKnown?summary.riel-goodsKHR-deliveryKHR:null)]],sum:[labels.total,...totals.slice(2)]},
 {title:t('សរុបប្រចាំថ្ងៃ','Daily totals','每日合计'),cols:[labels.day,labels.best,...cols],rows:[...days.values()].sort((a,b)=>b.name.localeCompare(a.name)).map(g=>[g.name,[...g.items].sort((a,b)=>b[1]-a[1]).slice(0,1).map(([n,q])=>n+' × '+q).join(''),...row(g)]),sum:[labels.total,'',...totals]},
 {title:t('សរុបតាមអ្នកព្រីន','Totals by staff member','按打印人汇总'),cols:[labels.staff,...cols],rows:[...sellers.values()].sort((a,b)=>b.cents-a.cents).map(g=>[g.name,...row(g)]),sum:[labels.total,...totals]}
 ];
 const note=splitKnown?'':t('— បុងចាស់ខ្លះមិនមានអត្រាប្តូរប្រាក់ដែលបានរក្សាទុក។','— Some older receipts have no saved exchange rate.','— 部分历史单据未保存汇率。');
 return {cards,metrics,tables,note};
}

function receiptDetail(row){
 const d=row.d||{},s=row.s,t=reportText,usd=c=>'$'+(c/100).toFixed(2);
 const time=new Date(row.created*1000).toLocaleTimeString('en-GB',{timeZone:'Asia/Phnom_Penh'});
 const columns=[t('មុខទំនិញ','Product','商品'),t('ចំនួន','Qty','数量'),t('តម្លៃ','Unit','单价'),t('សរុប','Amount','金额')];
 const lines=(s?.items||[]).map(([name,qty,cost,note])=>[typeof note==='string'&&note?name+' '+(note.startsWith('(')&&note.endsWith(')')?note:'('+note+')'):name,String(qty),qty?usd(cost/qty):'—',usd(cost)]);
 if(!lines.length||s?.total==null){if(d.items)lines.push([d.items.replaceAll(' · 🎨 ',' '),'—','—','—'])}
 const fee=s?.total==null?null:s.total-s.items.reduce((sum,item)=>sum+item[2],0);
 if(fee)lines.push([t('ថ្លៃដឹក','Delivery','运费'),'','',usd(fee)]);
 return {name:[d.person,d.phone].filter(Boolean).join(' · '),meta:[row.day,time,row.seller].filter(Boolean).join(' · '),address:d.place||'',columns,lines,
 total:s?.total==null?t('ខ្វះទិន្នន័យតម្លៃ','Price unavailable','缺少价格'):usd(s.total)+' / '+s.riel.toLocaleString('en-US')+' ៛'};
}
function receiptColumns(count){return count>3?2:1}
// Layout in rows of equal height; exceptionally long receipts continue on following pages.
function* receiptSheets(rows,caption,total,riel,products){
 const cols=receiptColumns(rows.length),w=1240,h=1754,lineHeight=34,gap=16,margin=48,cw=(w-2*margin-gap*(cols-1))/cols;
 let canvas,ctx,y;
 function page(){
  canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;ctx=canvas.getContext('2d');
  ctx.fillStyle='white';ctx.fillRect(0,0,w,h);ctx.fillStyle='#202830';ctx.font='bold 31px system-ui';ctx.fillText('518 Mall · '+caption,margin,62,w-2*margin);y=92;
 }
 page();
 function wrappedBand(value,width,bold=false){
  const weight=bold?'bold ':'';
  ctx.font=weight+'22px system-ui';
  const measured=String(value).split('\n').reduce((max,line)=>Math.max(max,ctx.measureText(line).width),0);
  const size=measured>width?Math.max(17,Math.floor(22*width/measured)):22;
  ctx.font=weight+size+'px system-ui';const lines=[];
  for(const para of String(value).split('\n')){
   let buf='';const chars=typeof Intl.Segmenter==='function'?[...new Intl.Segmenter(undefined,{granularity:'grapheme'}).segment(para)].map(s=>s.segment):Array.from(para);
   for(const ch of chars){if(buf&&ctx.measureText(buf+ch).width>width){lines.push(buf);buf=''}buf+=ch}lines.push(buf)
  }return {lines,size};
 }
 const widths=[.46,.12,.19,.23].map(n=>n*(cw-20));
 function bands(r){
  const d=receiptDetail(r),out=[];
  function full(value,bold,fill){if(!value)return;const {lines,size}=wrappedBand(value,cw-20,bold);for(const text of lines)out.push({cells:[text],bold,fill,size})}
  full(d.name,true,'#ebf2ef');full(d.meta,false);full(d.address,false);
  out.push({cells:d.columns,bold:true,fill:'#f1f1f4'});
  for(const [name,...values] of d.lines){const {lines,size}=wrappedBand(name,widths[0]-6);lines.forEach((n,i)=>out.push({size,cells:[n,...(i?['','','']:values)]}))}
  full(reportText('សរុប','Total','合计')+'   '+d.total,true,'#e5f1eb');return out;
 }
 function draw(b,x,top){
  if(b.fill){ctx.fillStyle=b.fill;ctx.fillRect(x,top,cw,lineHeight)}
  ctx.fillStyle='#1b2229';let px=x+9;
  b.cells.forEach((value,k)=>{ctx.font=(b.bold?'bold ':'')+(k===0?(b.size||22):22)+'px system-ui';ctx.fillText(value,px,top+25,b.cells.length===1?cw-20:widths[k]-6);px+=widths[k]});
 }
 for(let i=0;i<rows.length;i+=cols){
  const group=rows.slice(i,i+cols).map(bands),height=Math.max(...group.map(v=>v.length))*lineHeight;
  if(y>92&&y+Math.min(height,1540)>1650){yield canvas;page()}
  let offset=0,remaining=Math.max(...group.map(v=>v.length));
  while(remaining){
   const n=Math.min(remaining,Math.floor((1650-y)/lineHeight));
   if(!n){yield canvas;page();continue}
   group.forEach((lines,col)=>lines.slice(offset,offset+n).forEach((b,j)=>draw(b,margin+col*(cw+gap),y+j*lineHeight)));
   y+=n*lineHeight;offset+=n;remaining-=n;
  }
  ctx.fillStyle='#aebcb6';ctx.fillRect(margin,y,w-2*margin,2);y+=8;
 }
 if(products.rows.length){
  const title=reportText('សរុបតាមមុខទំនិញ','Product totals','商品汇总');
  const fractions=[.44,.12,.12,.15,.17];
  function summaryRow(values,header=false){
   if(header){ctx.fillStyle='#e5f1eb';ctx.fillRect(margin,y,w-2*margin,lineHeight)}
   ctx.fillStyle='#1b2229';ctx.font=(header?'bold ':'')+'22px system-ui';let x=margin+8;
   values.forEach((v,i)=>{const width=(w-2*margin)*fractions[i];ctx.fillText(String(v),x,y+25,width-12);x+=width});y+=lineHeight;
  }
  function heading(){ctx.fillStyle='#182f28';ctx.font='bold 25px system-ui';ctx.fillText(title,margin,y+26);y+=38;summaryRow(products.cols,true)}
  if(y+145>1650){yield canvas;page()}heading();
  for(const values of products.rows){
   if(y+lineHeight>1650){yield canvas;page();heading()}summaryRow(values);
  }
  if(y+lineHeight+66>1690){yield canvas;page();heading()}
  summaryRow(products.sum,true);y+=4;
 }
 if(y+70>1690){yield canvas;page()}
 ctx.fillStyle='#182f28';ctx.fillRect(margin,y,w-2*margin,58);ctx.fillStyle='white';ctx.font='bold 28px system-ui';
 ctx.fillText(reportText('សរុបបុងមានតម្លៃ','Priced receipts total','有价格单据合计')+'    $'+(total/100).toFixed(2)+' / '+riel.toLocaleString('en-US')+' ៛',margin+14,y+39,w-2*margin-28);
 yield canvas;
}

async function makeDailyReport(day,rows){
 await document.fonts.ready;
 const summary=summarizeReport(rows),{unique}=summary,layout=reportLayout(summary,day);
 const t=reportText,money=n=>'$'+(n/100).toFixed(2),dual=(usd,khr)=>money(usd)+' / '+khr.toLocaleString('en-US')+' KHR';
 const canvas=document.createElement('canvas');canvas.width=1240;canvas.height=1754;
 const ctx=canvas.getContext('2d'),pages=[],margin=50;
 function clear(){ctx.fillStyle='white';ctx.fillRect(0,0,1240,1754);ctx.fillStyle='#17151c'}
 function save(){ctx.font='22px system-ui';ctx.fillText('518 Mall · '+day+' · '+(pages.length+1),margin,1725);pages.push(canvas.toDataURL('image/jpeg',.88).split(',')[1]);clear()}
 clear();let y=76;
 function write(text,x,baseline,width,size,bold=false,color='#202136'){
  ctx.fillStyle=color;ctx.font=(bold?'bold ':'')+size+'px system-ui';ctx.fillText(String(text),x,baseline,width);
 }
 function room(height){if(y+height>1650){save();y=64}}
 write('518 Mall · '+t('របាយការណ៍លក់','Sales report','销售报告'),margin,y,1140,43,true);y+=52;
 write(day+' · '+reportScope(layout),margin,y,1140,29);y+=26;
 layout.cards.forEach(([label,value],i)=>{const x=margin+i*287;ctx.fillStyle=['#f1f2f5','#f1f2f5','#ebe8fc','#e1f4ed'][i];ctx.fillRect(x,y,276,108);
  write(label,x+14,y+37,250,23);write(value,x+14,y+84,250,37,true)});
 y+=151;write(layout.metrics.join('   ·   '),margin,y,1140,22);y+=42;
 for(const table of layout.tables){
  room(145);write(table.title,margin,y,1140,29,true);y+=17;
  const widths=table.cols.length===3?[.54,.23,.23]:table.cols.length===6?[.16,.29,.10,.10,.16,.19]:[.40,.10,.10,.19,.21];
  function line(cells,band,bold){if(band){ctx.fillStyle=band;ctx.fillRect(margin,y,1140,42)}
   let x=margin;cells.forEach((value,i)=>{const w=widths[i]*1140;write(value,x+8,y+30,w-16,22,bold);x+=w});y+=43}
  line(table.cols,'#eeeef5',true);
  for(const cells of table.rows){if(y+48>1650){save();y=52;line(table.cols,'#eeeef5',true)}line(cells,null,false)}
  room(46);line(table.sum,'#e3f3ec',true);y+=42;
 }
 if(layout.note){room(48);write(layout.note,margin,y,1140,22)}
 save();
 for(const sheet of receiptSheets([...unique.values()].reverse(),day,summary.total,summary.riel,layout.tables[0])){
  pages.push(sheet.toDataURL('image/jpeg',.9).split(',')[1]);
 }
 // Image-only history predates stored order fields. Retain its original evidence.
 for(const row of unique.values()){
  if(row.d?.items||row.s?.items?.length)continue;
  for(const n of String(row.images||'').split(',').map(Number).filter(Boolean)){
   const image=new Image();image.src='/api/report-image?'+new URLSearchParams({kind:row.cursor[0],id:row.id,page:n});await image.decode();
   const scale=Math.min(1140/image.naturalWidth,1560/image.naturalHeight);clear();ctx.drawImage(image,margin,40,image.naturalWidth*scale,image.naturalHeight*scale);save();
  }
 }
 return new File([makePdf(pages,595.2756,841.8898,1240,1754)],'518-Mall-Sales-'+day+'.pdf',{type:'application/pdf'});
}
function installDailyShare(){
 const by=id=>document.getElementById(id),button=by('dailyShare'),status=by('dailyStatus'),date=by('day'),t=reportText;
 const label=t('ស៊ែររបាយការណ៍ប្រចាំថ្ងៃជា PDF ទៅ Telegram','Share daily report PDF to Telegram','分享每日销售报告 PDF 到 Telegram');
 button.textContent=label;let prepared=null,version=0;
 function reset(){version++;prepared=null;button.disabled=false;button.textContent=label;status.textContent=''}
 date.addEventListener('change',reset);
 button.onclick=async()=>{
  const day=date.value,rev=version;button.disabled=true;
  try{
   if(!prepared){
    status.textContent=t('កំពុងរៀបចំ PDF…','Preparing PDF…','正在生成 PDF…');
    const rows=await fetchReportRows(day);if(rev!==version)return;
    if(!rows.length){status.textContent=t('គ្មានបុងនៅថ្ងៃនេះ។','No receipts for this day.','当天没有单据。');return}
    const file=await makeDailyReport(day,rows);if(rev!==version)return;prepared=file;
   }
   const data={files:[prepared]},native=navigator.canShare?.(data);
   if(native&&navigator.userActivation&&!navigator.userActivation.isActive){
    status.textContent=t('PDF រួចរាល់។ ចុចប៊ូតុងម្ដងទៀត ហើយជ្រើស Telegram។','PDF ready. Tap again and choose Telegram.','PDF 已生成。请再次点击并选择 Telegram。');return
   }
   if(native){try{await navigator.share(data);reset();return}catch(error){if(error.name==='AbortError'){status.textContent='';return}}}
   const url=URL.createObjectURL(prepared),link=document.createElement('a');link.href=url;link.download=prepared.name;link.click();setTimeout(()=>URL.revokeObjectURL(url),60000);
   reset();status.textContent=t('បានទាញយក PDF។ សូមភ្ជាប់ឯកសារនេះក្នុង Telegram។','PDF downloaded. Attach it in Telegram.','PDF 已下载，请在 Telegram 中发送该文件。');
  }catch{if(rev===version)status.textContent=t('រៀបចំ PDF មិនបាន។ សូមសាកម្ដងទៀត។','Could not prepare PDF. Please retry.','未能生成 PDF，请重试。')}
  finally{if(version===rev)button.disabled=false}
 };
}
