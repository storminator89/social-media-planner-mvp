import {createActionIcon} from './takt-icons.js';

export function node(tag,className='',text){
  const element=document.createElement(tag);
  if(className)element.className=className;
  if(text!==undefined)element.textContent=text;
  return element;
}
export function action(label,fn,icon='',style=''){
  const button=node('button','ed-button '+style);
  button.type='button';
  if(icon)button.append(createActionIcon(icon));
  button.append(document.createTextNode(label));
  button.onclick=fn;
  return button;
}
export function iconAction(label,fn,icon,style=''){
  const button=action('',fn,icon,'ed-icon '+style);
  button.title=label;
  button.setAttribute('aria-label',label);
  return button;
}
export function sourceLink(item){
  const a=node('a','ed-source');
  a.target='_blank';a.rel='noopener noreferrer';a.referrerPolicy='no-referrer';
  try{
    const url=new URL(item.url);
    if(url.protocol!=='https:'||url.username||url.password)throw Error();
    a.href=url.href;
    a.append(createActionIcon('link'),document.createTextNode(url.hostname.replace(/^www\./,'')));
  }catch{a.textContent='Quelle nicht verfügbar'}
  return a;
}
export function field(caption,control){
  const label=node('label','ed-field',caption);
  label.append(control);
  return label;
}
export function input(name,value,placeholder,max,lines=0){
  const control=node(lines?'textarea':'input');
  control.name=name;
  control.value=value??'';
  control.placeholder=placeholder;
  control.maxLength=max;
  if(lines)control.rows=lines;
  return control;
}
export function choose(choices,value,label){
  const select=node('select');
  for(const [id,title] of choices)select.add(new Option(title,id));
  select.value=value;
  select.setAttribute('aria-label',label);
  return select;
}
export function editorialDialog(title,icon='sparkles'){
  const dialog=node('dialog','ed-dialog');
  dialog.setAttribute('aria-label',title);
  const header=node('header','ed-head'),heading=node('h2','',title);
  const nav=node('div','ed-nav'),main=node('div','ed-body'),footer=node('footer','ed-foot');
  const status=node('span','ed-message');
  status.setAttribute('role','status');
  const tools=node('div','ed-actions');
  let busy=false;
  const close=()=>{if(!busy)dialog.close()};
  const x=iconAction('Schließen',close,'x','quiet');
  header.append(createActionIcon(icon),heading,x);
  footer.append(status,tools);
  dialog.append(header,nav,main,footer);
  document.body.append(dialog);
  dialog.oncancel=e=>{if(busy)e.preventDefault()};
  dialog.onclose=()=>dialog.remove();
  dialog.showModal();
  function message(text='',problem=false){
    status.textContent=text;status.classList.toggle('ed-problem',problem);
  }
  async function run(task,label='Wird geladen …'){
    if(busy)return;
    main.inert=nav.inert=tools.inert=x.disabled=busy=true;
    message(label);
    try{
      const result=await task();
      if(status.textContent===label)message('');
      return result;
    }catch(error){message(error.message||'Bitte erneut versuchen.',true)}
    finally{main.inert=nav.inert=tools.inert=x.disabled=busy=false}
  }
  function tab(label,fn,active){
    const button=action(label,fn);
    button.setAttribute('aria-pressed',String(active));return button;
  }
  function panel(tabs){
    nav.replaceChildren(...tabs);main.replaceChildren();tools.replaceChildren();
    main.scrollTop=0;message();
  }
  return {dialog,main,nav,tools,close,message,run,tab,panel};
}
