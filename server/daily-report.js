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
async function makeDailyReport(day,rows){
 await document.fonts.ready;
 const {unique,products,total,riel,missing,requests,confirmed}=summarizeReport(rows);
 const t=reportText,money=n=>'$'+(n/100).toFixed(2),dual=(usd,khr)=>money(usd)+' / '+khr.toLocaleString('en-US')+' KHR';
 const canvas=document.createElement('canvas');canvas.width=1240;canvas.height=1754;
 const ctx=canvas.getContext('2d'),pages=[],margin=50;
 function clear(){ctx.fillStyle='white';ctx.fillRect(0,0,1240,1754);ctx.fillStyle='#17151c'}
 function save(){ctx.font='22px system-ui';ctx.fillText('518 Mall · '+day+' · '+(pages.length+1),margin,1725);pages.push(canvas.toDataURL('image/jpeg',.88).split(',')[1]);clear()}
 clear();let y=90;
 function summaryLine(text,size=30){if(y>1640){save();y=90}ctx.font=size+'px system-ui';ctx.fillText(text,margin,y,1140);y+=size*1.8}
 summaryLine(t('របាយការណ៍លក់ប្រចាំថ្ងៃ','Daily sales report','每日销售报告')+' · '+day,44);
 summaryLine(t('ទឹកប្រាក់សរុប','Sales total','销售合计')+'   '+dual(total,riel),39);
 summaryLine(t('ស្នើព្រីន / បញ្ជាក់ព្រីនរួច','Sheets requested / confirmed','请求打印 / 确认打印')+'   '+requests+' / '+confirmed);
 if(missing)summaryLine(t('បុងខ្វះតម្លៃ','Receipts missing prices','缺少价格的单据')+'   '+missing);
 for(const [name,[qty,cost]] of [...products].sort((a,b)=>b[1][0]-a[1][0]||b[1][1]-a[1][1]))summaryLine(name+'   × '+qty+'    '+money(cost));
 save();
 let slot=0;
 function cell(){if(slot===4){save();slot=0}const x=margin+(slot%2)*580,y=40+Math.floor(slot/2)*825;slot++;return {x,y}}
 function draftCard(row){
  const d=row.d;
  const text=[row.day+' · '+row.seller,[d.person,d.phone].filter(Boolean).join(' · '),d.place,d.items,row.s?.total!=null?dual(row.s.total,row.s.riel):t('ខ្វះទិន្នន័យតម្លៃ','Price unavailable','缺少价格')].filter(Boolean).join('\n');
  let count=0,pos=cell();const lines=[];
  ctx.font='26px system-ui';for(const paragraph of text.split('\n')){
   let line='';for(const ch of Array.from(paragraph)){if(line&&ctx.measureText(line+ch).width>520){lines.push(line);line=''}line+=ch}lines.push(line)
  }
  for(const line of lines){if(count===17){pos=cell();count=0}ctx.font='26px system-ui';ctx.fillText(line,pos.x+12,pos.y+40+count*44,530);count++}
 }
 for(const row of [...unique.values()].reverse()){
  const numbers=String(row.images||'').split(',').map(Number).filter(Boolean).sort((a,b)=>a-b);
  if(numbers.length!==row.pages||!numbers.length){draftCard(row);continue}
  for(const page of numbers){
   const image=new Image();image.src='/api/report-image?'+new URLSearchParams({kind:row.cursor[0],id:row.id,page});
   await image.decode();
   const {x,y}=cell(),scale=Math.min(554/image.naturalWidth,800/image.naturalHeight);
   const w=image.naturalWidth*scale,h=image.naturalHeight*scale;ctx.drawImage(image,x+(554-w)/2,y,w,h);
  }
 }
 if(slot)save();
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
