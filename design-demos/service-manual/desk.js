const main = document.querySelector('main');
const orders = [
  {id:1042, customer:'Papelaria Horizonte', equipment:'Laser printer', issue:'The paper jams on the second page.', status:'In progress', tech:'Rafael Nunes', opened:'08:52', started:'09:10', updated:'09:18', work:'Replaced the feed roller.', result:'Five pages printed without a jam.', tested:true},
  {id:1041, customer:'Estúdio Norte', equipment:'Laser printer', issue:'Toner leaves a faint line along the left margin.', status:'Open', opened:'08:34', updated:'08:34'},
  {id:1040, customer:'Lima Arquitetura', equipment:'Laser printer', issue:'The output tray does not catch the sheets.', status:'Completed', tech:'Rafael Nunes', opened:'07:50', started:'08:00', updated:'08:20', work:'Reseated the output tray.', result:'Ten sheets stacked correctly.', tested:true}
];
let filter = 'All';
const escapeText = value => String(value ?? '').replace(/[&<>"']/g, ch => ({
  '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'
}[ch]));
const now = () => new Intl.DateTimeFormat('en-GB',{timeZone:'America/Sao_Paulo',hour:'2-digit',minute:'2-digit'}).format(new Date());
const notice = '<p class="feedback" role="status"></p>';
const back = '<a class="back" href="#list">← Service orders</a>';
const statusTag = o => '<span class="status" data-s="'+o.status+'">'+o.status+'</span>';
function field(key,label,value='',multi=false,required=false) {
  const length = {customer:100,equipment:120,tech:100}[key] || 2000;
  const attrs = 'name="'+key+'" maxlength="'+length+'" '+(required?'required':'');
  const control = multi ? '<textarea rows="2" '+attrs+'>'+escapeText(value)+'</textarea>' :
    '<input type="text" '+attrs+' value="'+escapeText(value)+'">';
  return '<label class="field"><span>'+label+'</span>'+control+'</label>';
}
function feedback(form,msg,key) {
  const out = form.querySelector('.feedback');
  out.classList.toggle('error',Boolean(key)); out.textContent=msg;
  if(key) form.elements[key].focus();
}
function list() {
  const buttons=['All','Open','In progress','Completed'].map(s=>'<button data-filter="'+s+'" aria-pressed="'+(s===filter)+'">'+s+'</button>').join('');
  const rows=orders.filter(o=>filter==='All'||o.status===filter).map(o=>`<a class="row" href="#${o.id}">
    <span class="id">#${o.id}</span><span class="customer"><strong>${escapeText(o.customer)}</strong>
    <small>${escapeText(o.issue)}</small></span><span>${escapeText(o.equipment)}</span>${statusTag(o)}<time>${o.updated}</time></a>`);
  main.innerHTML='<div class="list-head"><h1>Service orders</h1><a class="button primary" href="#new">New order</a></div>'+
    '<div class="filters" role="group" aria-label="Order status">'+buttons+'</div>'+
    '<div class="labels" aria-hidden="true"><span>Order</span><span>Customer / Reported issue</span><span>Equipment</span><span>Status</span><span>Updated</span></div>'+
    (rows.join('')||'<p class="empty">No orders with this status.</p>');
  for(const button of main.querySelectorAll('[data-filter]'))button.onclick=()=>{filter=button.dataset.filter;list();};
}
function intake() {
  main.innerHTML=back+'<div class="intake-grid"><h1>New service order</h1><form id="intake">'+
    field('customer','Customer','',false,true)+field('equipment','Equipment identification','',false,true)+
    field('issue','Customer report','',true,true)+notice+'<div class="actions"><button class="primary">Create order</button><a class="button" href="#list">Cancel</a></div></form></div>';
  const form=main.querySelector('form');
  form.onsubmit=e=>{
    e.preventDefault();
    const values=Object.fromEntries([...new FormData(form)].map(([k,v])=>[k,v.trim()]));
    for(const k of Object.keys(values))if(!values[k])return feedback(form,'Enter a value for this field.',k);
    const id=Math.max(...orders.map(o=>o.id))+1;
    orders.unshift({...values,id,status:'Open',opened:now(),updated:now()});location.hash=String(id);
  };
}
function photo(o,editable) {
  return `<div class="attachment"><b>Order photo</b><small id="filename">${escapeText(o.fileName || 'No photo attached')}</small>
  ${editable?'<label class="file">Choose photo<input id="upload" type="file" accept="image/jpeg,image/png"></label>':''}</div>
  <div id="attachment-preview">${o.photo?'<img class="preview-image" src="'+o.photo+'" alt="Order attachment">':''}</div><p id="photo-note" role="status"></p>`;
}
function record(o) {
  if(o.status==='Open') return '<div class="section-title"><h2>Start service</h2></div><form id="start">'+field('tech','Technician','Rafael Nunes',false,true)+notice+'<div class="actions"><button class="primary">Start service</button></div></form>';
  if(o.status==='Completed')return '<div class="section-title"><h2>Service report</h2><small>Closed '+o.updated+'</small></div><dl class="report"><div><dt>Work performed</dt><dd>'+escapeText(o.work)+'</dd></div><div><dt>Print test completed</dt><dd>'+escapeText(o.result)+'</dd></div></dl><button class="primary" id="print">Print report</button>'+photo(o,false);
  return '<div class="section-title"><h2>Service record</h2><small id="saved">Updated '+o.updated+'</small></div><form id="record"><div class="fields">'+
    field('work','Work performed',o.work,true)+field('result','Test result',o.result,true)+'</div>'+
    '<div class="work-footer"><label class="check"><input name="tested" type="checkbox" '+(o.tested?'checked':'')+'> Print test completed</label>'+
    '<div class="actions"><button value="save">Save progress</button><button value="complete" class="primary">Complete order</button></div></div>'+
    notice+'</form>'+photo(o,true);
}
function bindPhoto(o,input) {
  input.onchange=async()=>{
    const f=input.files[0], note=main.querySelector('#photo-note');
    if(!f)return;
    if(!['image/jpeg','image/png'].includes(f.type)||f.size>2*1024*1024){note.textContent='Choose a JPEG or PNG up to 2 MiB.';return;}
    const img=new Image();img.src=URL.createObjectURL(f);
    try{await img.decode();}catch{URL.revokeObjectURL(img.src);note.textContent='This image could not be opened.';return;}
    if(!input.isConnected||input.files[0]!==f){URL.revokeObjectURL(img.src);return;}
    if(o.photo)URL.revokeObjectURL(o.photo);
    Object.assign(o,{photo:img.src,fileName:f.name,updated:now()});img.className='preview-image';img.alt='Order attachment';
    main.querySelector('#attachment-preview').replaceChildren(img);main.querySelector('#filename').textContent=f.name;main.querySelector('#saved').textContent='Updated '+o.updated;note.textContent='';
  };
}
function detail(o) {
  const illustration = '<figure class="diagram"><img src="hardware-workbench.png" alt="Line drawing of a laptop, a monitor and a Wi-Fi router on a repair bench"><figcaption>Workshop illustration</figcaption></figure>';
  const data=[['Customer',o.customer],['Technician',o.tech||'Unassigned'],['Opened',o.opened],['Service started',o.started||'—']];
  main.innerHTML=back+'<div class="plate"><div class="summary">'+
    '<div class="order-line"><b class="id">Order #'+o.id+'</b> '+statusTag(o)+'</div><h1>'+escapeText(o.equipment)+'</h1>'+
    '<dl class="customer-note"><dt>Customer report</dt><dd class="complaint">'+escapeText(o.issue)+'</dd></dl></div>'+illustration+'</div>'+
    '<dl class="specs">'+data.map(([k,v])=>'<div><dt>'+k+'</dt><dd>'+escapeText(v)+'</dd></div>').join('')+'</dl>'+
    '<section class="form-section">'+record(o)+'</section>';
  const start=main.querySelector('#start'),form=main.querySelector('#record'),print=main.querySelector('#print');
  if(start)start.onsubmit=e=>{
    e.preventDefault();const tech=start.elements.tech.value.trim();if(!tech)return feedback(start,'Enter the technician name.','tech');
    Object.assign(o,{tech,status:'In progress',started:now(),updated:now()});detail(o);
  };
  if(form)form.onsubmit=e=>{
    e.preventDefault();const work=form.elements.work.value.trim(),result=form.elements.result.value.trim(),tested=form.elements.tested.checked;
    const close=e.submitter?.value==='complete';
    if(close&&!work)return feedback(form,'Describe the work performed.','work');
    if(close&&!result)return feedback(form,'Enter the test result.','result');
    if(close&&!tested)return feedback(form,'Confirm that the print test was completed.','tested');
    Object.assign(o,{work,result,tested,updated:now()});
    if(close){o.status='Completed';detail(o);}
    else{feedback(form,'Progress saved in this preview.');main.querySelector('#saved').textContent='Updated '+o.updated;}
  };
  if(print)print.onclick=()=>window.print();
  const upload=main.querySelector('#upload');if(upload)bindPhoto(o,upload);
}
function render() {
  const route=location.hash.slice(1)||'1042';
  if(route==='new')intake();else if(route==='list')list();else detail(orders.find(o=>o.id===Number(route))||orders.find(o=>o.id===1042));
  window.scrollTo(0,0);
}
const refs=document.querySelector('#references');
document.querySelector('#sources').onclick=()=>refs.showModal();
document.querySelector('#dismiss').onclick=()=>refs.close();
window.addEventListener('hashchange',render);
render();
