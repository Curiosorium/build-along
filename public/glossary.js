export const TERMS=[
  {id:'normal',name:'法线',aliases:['法向量'],plain:'想象在曲面上竖起一根小箭头，箭头与这个位置的曲面垂直。它表示曲面在这里朝向哪一边。',example:'比较两块平面补面的法线方向，可以判断它们是否在同一个平面方向上，或是否存在折角。',note:'曲面弯曲时，不同位置的法线方向也会变化。法线不是模型上的一条实体边。'},
  {id:'naked-edge',name:'裸边',plain:'只连着一张面的边，像衣服还没有缝起来的边缘。外壳有开口时，开口周围通常就是裸边。',example:'补面后让新面与原面接合，裸边从6条降到0条，说明这些边都已连接起来。',note:'裸边为0只是检查的一部分，还要检查模型有效和封闭。'},
  {id:'coplanar',name:'共面',plain:'几个点、边或面能够落在同一张平板上，就可以说它们共面。',example:'平面缺口可以用一块平面补齐；带折角的开口整体不共面，可能需要拆成两块面。',note:'方向相同不一定共面：两张平行但错开位置的平板不共面。'},
  {id:'surface',name:'曲面',plain:'模型的一层“皮肤”。它可以是平的，也可以弯曲；单独一张曲面不一定围出有厚度的空间。',example:'修复外壳时，要保留原来的皮肤，再为缺口添加新的面。'},
  {id:'patch',name:'补面',aliases:['面片'],plain:'给模型缺口补上的一块“皮肤”，类似给破洞补上一块布。',example:'折角盒子要用两块有夹角的补面，才能保留原来的转折。',note:'补面还需要与周围的面连接，放在一起并不等于已经接合。'},
  {id:'join',name:'接合',plain:'把边缘能对上的面连接成一个对象，像把几块布沿边缝起来。',example:'将新补的底面与原外壳接合，再检查是否形成封闭实体。',note:'接合不会自动填上所有缺口，也不代表把所有面变成一张面。'},
  {id:'solid',name:'封闭实体',aliases:['封闭性'],plain:'表面完全围住内部空间，没有敞开的口，像一个完整密封的盒子。',example:'补齐外壳后，系统检查它是否已成为封闭实体。',note:'这是几何模型的封闭，不代表它已经满足制造、强度或材料要求。'},
  {id:'tolerance',name:'公差',plain:'判断两个位置能不能算“对得上”时，允许的很小误差范围。',example:'边缘相差极小、落在公差范围内时，几何程序可能把它们视为相接。',note:'公差越大并不越好，过大会掩盖真实问题。'},
  {id:'boundary',name:'边界',plain:'一张面或一个开口的外围轮廓，像一张纸的边缘。',example:'系统先找开口的边界，再判断应该怎样补面。'},
  {id:'loop',name:'闭合环',aliases:['闭合子环'],plain:'沿一圈边走，最后能回到起点，中间没有断开的轮廓。',example:'把折角开口分成两个共面的闭合子环，就可以分别尝试建面。'},
  {id:'sample',name:'采样',plain:'在模型上挑选一批位置进行检查，像抽查一组测量点。',example:'比较原曲面上的采样点与修复模型的距离，检查原形是否基本保留。',note:'抽样通过不等于证明每一个位置都完全不变。'},
  {id:'deviation',name:'偏差',plain:'两个位置或两个形状之间相差多少。数值越小，通常说明越接近。',example:'采样偏差为0表示本次选中的测量位置没有检测到距离变化。',note:'这个数值取决于检查方式，不代表整个模型的所有误差。'},
  {id:'bbox',name:'包围盒',plain:'能把模型装进去的一个方盒子，用来描述模型占据的范围。',example:'比较修复前后的包围盒，可以帮助发现模型是否意外变大或移动。'},
  {id:'brep',name:'Brep',plain:'Rhino用一组面、边和顶点来描述一个形状的方式。可以把它理解成“用外壳边界描述的模型”。',example:'修复程序接收Brep，补上缺口后返回新的Brep。'},
  {id:'rollback',name:'回退',plain:'尝试的修改不合适时，放弃这次结果，保留之前可接受的状态。',example:'补面后模型无效，系统回退并停止，这次尝试的截图仍可查看。'},
  {id:'iteration',name:'迭代',plain:'按“尝试修改—检查结果”的顺序做一轮，再根据结果决定要不要继续。',example:'一轮已经通过验收就结束，不会为了展示过程人为增加重试。'}
];
export function termById(id){return TERMS.find(term=>term.id===id)}
export function conciseTeachingText(value){
  const pieces=String(value||'').match(/[^。！？；\n]+[。！？；]?/g)||[];
  const boilerplate=/(?:不代表|不意味着|不一定|不能保证|仅供|仅用于|测试夹具|未作图片|未进行图片|未做图片|本次(?:无参考|只有文字|没有图片)|没有参考图|非照片测量|不是.*测量值|建议值.*测量|未明确的绝对尺寸|无标尺图片|尺寸.*概念.*建议|概念.*(?:制造|施工|加工)|不在.*(?:本测试范围|本次范围)|本模型省略|(?:需|需要|待)人工(?:核对|确认|复核|检查)|几何检查与.*(?:两件事|不同)|当前包含多个独立构造体|补面尚未接合时|当前显示上一次尝试|这张截图来自本步实际几何|这是本轮实际返回的模型)/;
  return pieces.filter(piece=>!boilerplate.test(piece)).join('').trim();
}
export function termSegments(value){
  const names=TERMS.flatMap(term=>[term.name,...(term.aliases||[])].map(name=>({name,id:term.id}))).sort((a,b)=>b.name.length-a.name.length);
  const pieces=[];let start=0,index=0;
  while(index<value.length){const term=names.find(item=>value.startsWith(item.name,index));if(!term){index++;continue}if(index>start)pieces.push({text:value.slice(start,index)});pieces.push({text:term.name,id:term.id});index+=term.name.length;start=index}
  if(start<value.length)pieces.push({text:value.slice(start)});return pieces;
}
export function linkTerms(root){
  const nodes=[];const walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);
  while(walker.nextNode()){const node=walker.currentNode;if(!node.parentElement?.closest('a,button,input,textarea,select,script,style,title,[data-no-terms]')&&termSegments(node.nodeValue).some(p=>p.id))nodes.push(node)}
  for(const node of nodes){const svg=node.parentElement.namespaceURI==='http://www.w3.org/2000/svg',fragment=document.createDocumentFragment();
    for(const part of termSegments(node.nodeValue)){
      if(!part.id){fragment.append(document.createTextNode(part.text));continue}
      const anchor=svg?document.createElementNS('http://www.w3.org/2000/svg','a'):document.createElement('a');anchor.setAttribute('href','#term='+part.id);anchor.setAttribute('class','term-link');anchor.setAttribute('data-term',part.id);anchor.setAttribute('aria-label',part.text+'：查看通俗解释');anchor.textContent=part.text;fragment.append(anchor);
    }node.replaceWith(fragment);
  }
}
const floatingDictionaries=new Set();
let floatingDialogOrder=1000,escapeListenerInstalled=false;
export function initFloatingDictionary(dialog,search){
  let returnFocus=null,drag=null,modalOwner=null;
  function ownerClosed(){if(dialog.open)dialog.close();document.body.append(dialog);modalOwner=null}
  function attachToModal(){
    const modal=[...document.querySelectorAll('dialog:modal')].filter(item=>!floatingDictionaries.has(item)).at(-1)||null;
    if(modalOwner!==modal){modalOwner?.removeEventListener('close',ownerClosed);modalOwner=modal;modalOwner?.addEventListener('close',ownerClosed,{once:true})}
    const parent=modal||document.body;if(dialog.parentElement!==parent)parent.append(dialog);
  }
  const heading=dialog.querySelector('.dialog-heading,.glossary-heading');
  if(!dialog.querySelector('.dictionary-scroll')){
    const content=document.createElement('div');content.className='dictionary-scroll';
    for(const child of [...dialog.childNodes])if(child!==heading)content.append(child);
    const definition=content.querySelector('article'),tags=content.querySelector('nav');
    if(definition&&tags)content.insertBefore(definition,tags);
    dialog.append(content);
  }
  const front=()=>{dialog.style.zIndex=String(++floatingDialogOrder)};
  function constrain(left,top){
    if(!dialog.open)return;
    const viewport=window.visualViewport;
    const x=(viewport?.offsetLeft||0)+8,y=(viewport?.offsetTop||0)+8;
    const width=viewport?.width||window.innerWidth,height=viewport?.height||window.innerHeight;
    dialog.style.maxWidth=Math.max(0,width-16)+'px';dialog.style.maxHeight=Math.max(0,height-16)+'px';
    const rect=dialog.getBoundingClientRect();
    dialog.style.left=Math.max(x,Math.min(left??rect.left,x+Math.max(0,width-16-rect.width)))+'px';
    dialog.style.top=Math.max(y,Math.min(top??rect.top,y+Math.max(0,height-16-rect.height)))+'px';
  }
  function open(){
    const opening=!dialog.open;
    if(opening)returnFocus=document.activeElement;
    attachToModal();
    if(opening)dialog.show();
    dialog.querySelector('.dictionary-scroll').scrollTop=0;
    Object.assign(dialog.style,{position:'fixed',margin:'0',right:'auto',bottom:'auto',boxSizing:'border-box'});
    const rect=dialog.getBoundingClientRect(),viewport=window.visualViewport;
    const width=viewport?.width||window.innerWidth,height=viewport?.height||window.innerHeight;
    constrain((viewport?.offsetLeft||0)+(width-rect.width)/2,(viewport?.offsetTop||0)+(height-rect.height)/2);front();
    if(opening||!dialog.contains(document.activeElement))search.focus({preventScroll:true});
  }
  function finishDrag(event){
    if(!drag||(event&&event.pointerId!==drag.id))return;
    const id=drag.id;drag=null;
    if(heading.hasPointerCapture(id))heading.releasePointerCapture(id);
  }
  dialog.addEventListener('pointerdown',front,{capture:true});
  dialog.addEventListener('focusin',front);
  dialog.addEventListener('close',()=>{
    if(dialog.open)return;
    finishDrag();
    const active=document.activeElement;
    if((active===document.body||dialog.contains(active))&&returnFocus?.isConnected&&!returnFocus.closest('dialog:not([open])'))returnFocus.focus({preventScroll:true});
  });
  if(heading){
    heading.style.touchAction='none';
    heading.addEventListener('pointerdown',event=>{
      if(event.button!==0||event.isPrimary===false||event.target.closest('button,a,input,textarea,select,[contenteditable]'))return;
      const rect=dialog.getBoundingClientRect();
      drag={id:event.pointerId,x:event.clientX,y:event.clientY,left:rect.left,top:rect.top};
      heading.setPointerCapture(event.pointerId);event.preventDefault();
      if(!dialog.contains(document.activeElement))search.focus({preventScroll:true});
    });
    heading.addEventListener('pointermove',event=>{
      if(!drag||event.pointerId!==drag.id)return;
      constrain(drag.left+event.clientX-drag.x,drag.top+event.clientY-drag.y);
    });
    for(const type of ['pointerup','pointercancel','lostpointercapture'])heading.addEventListener(type,finishDrag);
  }
  window.addEventListener('resize',()=>constrain());
  window.visualViewport?.addEventListener('resize',()=>constrain());
  window.visualViewport?.addEventListener('scroll',()=>constrain());
  if(typeof ResizeObserver!=='undefined')new ResizeObserver(()=>constrain()).observe(dialog);
  floatingDictionaries.add(dialog);
  if(!escapeListenerInstalled){
    escapeListenerInstalled=true;
    document.addEventListener('keydown',event=>{
      if(event.key!=='Escape'||event.defaultPrevented||event.isComposing)return;
      const focused=document.activeElement?.closest('dialog');
      const modal=[...document.querySelectorAll('dialog:modal')].at(-1);
      const candidates=[...floatingDictionaries].filter(item=>item.open&&(!modal||modal.contains(item)));
      const relevant=floatingDictionaries.has(focused)&&focused.open?focused:candidates.sort((a,b)=>Number(b.style.zIndex)-Number(a.style.zIndex))[0];
      if(!relevant)return;
      event.preventDefault();event.stopPropagation();relevant.close();
    },{capture:true});
  }
  return {open};
}
export function initGlossary(){
  const dialog=document.getElementById('glossaryDialog'),list=document.getElementById('glossaryList'),search=document.getElementById('glossarySearch');
  const floating=initFloatingDictionary(dialog,search);
  function show(id){const term=termById(id);document.getElementById('termDefinition').replaceChildren();
    if(term){const container=document.getElementById('termDefinition');for(const [tag,text]of [['h3',term.name],['p',term.plain],['p',term.example]]){const el=document.createElement(tag);el.textContent=text;container.append(el)}}
    draw();floating.open();
  }
  function draw(){list.replaceChildren();for(const term of TERMS.filter(term=>(term.name+' '+(term.aliases||[]).join(' ')+' '+term.plain).includes(search.value.trim()))){const a=document.createElement('a');a.href='#term='+term.id;a.dataset.term=term.id;a.textContent=term.name;list.append(a)}}
  document.addEventListener('click',event=>{const anchor=event.target.closest('[data-term]');if(!anchor||event.ctrlKey||event.metaKey||event.shiftKey)return;event.preventDefault();show(anchor.dataset.term)});
  document.getElementById('openGlossary').onclick=()=>show();search.oninput=draw;
  document.getElementById('closeGlossary').onclick=()=>dialog.close();
  const linked=location.hash.match(/^#term=([a-z-]+)$/);if(linked)show(linked[1]);
}
