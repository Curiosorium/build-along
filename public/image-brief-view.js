import {conciseTeachingText} from './glossary.js';
export function initImageBrief({api,testing,onChange,onGoal,getModel,onImagesSelected=()=>{}}){
  const $=id=>document.getElementById(id),suffix=testing?'?test=1':'';
  let images=[],brief=null,uploading=false,ready=false,locked=false,polling=false,timer=null;
  const node=(tag,value)=>{const element=document.createElement(tag);element.textContent=value;return element};
  const reference=()=>brief?.status==='confirmed'?{id:brief.id,hash:brief.confirmationHash}:null;
  const busy=()=>uploading||brief?.status==='analyzing';
  function render(){
    $('referenceImages').disabled=locked||busy();$('clearReferences').disabled=locked||busy();
    $('analyzeImages').disabled=!ready||locked||busy()||!images.length;
    $('reviewImages').hidden=!brief?.result;$('referenceHint').disabled=locked||busy();
    $('referenceState').textContent=uploading?'上传中':brief?.status==='analyzing'?'归纳中':brief?.status==='confirmed'?'已确认':brief?.status==='review'?'待确认':brief?.error||(['error','interrupted'].includes(brief?.status)?'已中断':images.length?images.length+' 张':'');
    $('referencePreview').replaceChildren();
    images.forEach((image,index)=>{const a=document.createElement('a');a.href='/api/image-briefs/images/'+image.id;a.target='_blank';a.rel='noopener';a.title=(index+1)+'. '+image.name;const img=document.createElement('img');img.src=a.href;img.alt=a.title;const number=node('small',String(index+1));a.append(img,number);$('referencePreview').append(a)});
  }
  function drawBrief(){
    if(!brief?.result)return;const result=brief.result;
    $('imageBriefError').textContent='';
    $('imageBriefTitle').textContent=result.title;$('imageBriefSummary').textContent=conciseTeachingText(result.summary);
    $('imageBriefFeatures').replaceChildren(...result.features.map(feature=>{const li=node('li',conciseTeachingText(feature.description)+' ');for(const index of feature.imageNumbers){const a=node('a','图片'+index);a.href='/api/image-briefs/images/'+brief.images[index-1].id;a.target='_blank';a.rel='noopener';li.append(a,document.createTextNode(' '))}return li}));
    $('imageBriefVariations').replaceChildren(...result.variations.map(value=>node('li',conciseTeachingText(value))));
    $('imageBriefVerification').replaceChildren(...result.verification.map(item=>node('li',({geometry:'几何',visual:'外观',needs_user:'补充'})[item.method]+'：'+item.criterion)));
    $('imageBriefGoal').value=brief.confirmedGoal||result.suggestedGoal;
    $('confirmImageBrief').disabled=locked||brief.snapshot===true;
    if(brief.snapshot)$('imageBriefError').textContent='';
  }
  function updateUrl(){const url=new URL(location.href);url.searchParams.set('imageBriefJob',brief.id);history.replaceState(null,'',url.pathname+url.search)}
  function forgetUrl(){const url=new URL(location.href);url.searchParams.delete('imageBriefJob');history.replaceState(null,'',url.pathname+url.search)}
  async function poll(){
    if(polling||!brief?.id)return;polling=true;
    try{brief=await api('/api/image-briefs/'+brief.id);images=brief.images;render();onChange();
      if(brief.status!=='analyzing'){clearInterval(timer);timer=null;if(brief.result){drawBrief();if(!$('imageBriefDialog').open)$('imageBriefDialog').showModal()}else $('referenceError').textContent=brief.error||'归纳中断，请重试。'}
    }catch(error){$('referenceError').textContent=error.message}finally{polling=false}
  }
  $('referenceImages').onchange=async()=>{
    const selected=[...$('referenceImages').files];if(!selected.length)return;
    if(selected.length>12){$('referenceError').textContent='每组最多12张图片，请分组归纳。';$('referenceImages').value='';return}
    uploading=true;brief=null;images=[];forgetUrl();$('referenceError').textContent='';render();onChange();
    try{for(const file of selected){if(file.size>8*1024*1024)throw Error('每张图片不能超过8MB：'+file.name);const response=await fetch('/api/image-briefs/upload'+suffix,{method:'POST',headers:{'content-type':'application/octet-stream','x-file-name':encodeURIComponent(file.name)},body:file});const image=await response.json();if(!response.ok)throw Error(image.error);images.push(image)}}
    catch(error){images=[];$('referenceError').textContent=error.message}finally{uploading=false;if(images.length)onImagesSelected();render();onChange()}
  };
  $('referenceHint').oninput=()=>{if(brief&&!busy()){brief=null;forgetUrl();render()}onChange()};
  $('analyzeImages').onclick=async()=>{
    uploading=true;$('referenceError').textContent='';render();onChange();
    try{brief=await api('/api/image-briefs'+suffix,{imageIds:images.map(image=>image.id),hint:$('referenceHint').value,model:getModel()});updateUrl();clearInterval(timer);timer=setInterval(poll,1200)}catch(error){$('referenceError').textContent=error.message}finally{uploading=false;render();onChange()}
  };
  $('reviewImages').onclick=()=>{drawBrief();$('imageBriefDialog').showModal()};
  $('closeImageBrief').onclick=()=>$('imageBriefDialog').close();
  $('confirmImageBrief').onclick=async()=>{
    $('confirmImageBrief').disabled=true;
    try{brief=await api('/api/image-briefs/'+brief.id+'/confirm',{expectedHash:brief.resultHash,confirmed:true,goal:$('imageBriefGoal').value});onGoal(brief.confirmedGoal);$('imageBriefDialog').close();render();onChange()}
    catch(error){$('imageBriefError').textContent=error.message}finally{$('confirmImageBrief').disabled=false}
  };
  function reset(){clearInterval(timer);timer=null;brief=null;images=[];$('referenceImages').value='';$('referenceHint').value='';$('referenceError').textContent='';render()}
  $('clearReferences').onclick=()=>{reset();const url=new URL(location.href);url.searchParams.delete('imageBriefJob');history.replaceState(null,'',url.pathname+url.search);onChange()};
  return {reference,busy,canExecute:()=>!images.length||!!reference(),reset,hasImages:()=>images.length>0,generationInput:()=>({imageIds:images.map(image=>image.id),hint:$('referenceHint').value,...(reference()?{imageBrief:reference()}:{})}),
    setAvailability(available,isLocked){ready=available;locked=isLocked;render()},
    async resume(){const id=new URLSearchParams(location.search).get('imageBriefJob');if(!id)return;try{brief=await api('/api/image-briefs/'+encodeURIComponent(id));images=brief.images;$('referenceHint').value=brief.hint||'';render();if(brief.status==='confirmed')onGoal(brief.confirmedGoal);if(brief.status==='analyzing')timer=setInterval(poll,1200);else if(brief.result)drawBrief();onChange()}catch(error){$('referenceError').textContent=error.message}},
    restore(value){if(!value)return;brief={id:value.id,status:'confirmed',snapshot:true,confirmationHash:value.hash,confirmedGoal:value.goal,result:value.result,images:value.images};images=value.images;render()}
  };
}
