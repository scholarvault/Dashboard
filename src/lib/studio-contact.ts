import {channels,dial,formatContact,isPhone,normalizeContact,regions} from "./abstractContact";
import {countryOption,COUNTRY_OPTIONS} from "../app/countries";

document.querySelectorAll<HTMLElement>("[data-sv-contact]").forEach((root,i)=>{
 const form=root.closest("form");
 if(!form||root.dataset.ready)return;
 root.dataset.ready="true";
 const country=form.querySelector<HTMLInputElement>('input[name="author_country"],input[name="country"]');
 if(country){
   const list=document.createElement("datalist");
   list.id="sv-countries-"+i;
   for(const c of COUNTRY_OPTIONS)list.append(new Option(c.label,c.label));
   country.setAttribute("list",list.id);
   country.autocomplete="country-name";
   root.append(list);
 }
 const toggle=document.createElement("button");
 toggle.type="button";
 toggle.style.cssText="background:none;border:0;color:inherit;text-decoration:underline;text-underline-offset:4px;padding:8px 0;cursor:pointer;font:inherit;min-height:44px";
 const panel=document.createElement("div");
 panel.id="sv-contact-"+i;
 toggle.setAttribute("aria-controls",panel.id);
 panel.innerHTML='<p>For submission updates only. Official decisions arrive by email.</p><div style="display:grid;gap:8px;grid-template-columns:repeat(auto-fit,minmax(min(100%,170px),1fr))"><select class="form-input" aria-label="Contact method" name="contact_method"></select><select class="form-input" aria-label="Calling code" name="dial_region"></select></div><label><span></span><input class="form-input" name="contact_value" autocapitalize="none"></label><small role="alert"></small>';
 root.append(toggle,panel);
 const [method,area]=panel.querySelectorAll("select");
 const input=panel.querySelector("input")!;
 const error=panel.querySelector("small")!;
 for(const el of [input,area,method])el.style.cssText="min-width:0;width:100%;font-size:16px;min-height:44px";
 for(const m of channels)method.add(new Option(m,m));
 for(const c of COUNTRY_OPTIONS)if(regions.some(r=>r===c.value))area.add(new Option(c.label+" "+dial(c.value),c.value));
 let manual=false;
 function sync(){
   if(!manual&&!input.value)area.value=countryOption(country?.value)?.value||"IN";
   if(!area.value)area.value="IN";
 }
 function validate(){
   try{normalizeContact(method.value,input.value,area.value);error.textContent=""}
   catch(e){error.textContent=(e as Error).message}
   input.setCustomValidity(error.textContent||"");
 }
 function change(){
   input.value="";
   const phone=isPhone(method.value);
   area.hidden=!phone;
   area.style.display=phone?"":"none";
   area.disabled=Boolean(panel.hidden)||!phone;
   input.type=phone?"tel":"text";
   input.autocomplete=phone?"tel":"off";
   input.placeholder=phone?"Local number or +country code":"Username or ID";
   panel.querySelector("span")!.textContent=method.value+(phone?" number":" ID")+" (optional)";
   sync();validate();
 }
 function show(open:boolean){
   panel.hidden=!open;
   method.disabled=input.disabled=!open;
   toggle.textContent=open?"Remove alternate contact":"+ Add another contact (optional)";
   toggle.setAttribute("aria-expanded",String(open));
   manual=false;method.selectedIndex=0;change();
   if(open)method.focus();
 }
 toggle.onclick=()=>show(Boolean(panel.hidden));
 country?.addEventListener("input",sync);
 area.onchange=()=>{manual=true;validate()};
 method.onchange=change;
 input.oninput=()=>{
   if(isPhone(method.value)){
     const f=formatContact(input.value,area.value);
     if(area.value!==f.code){manual=true;area.value=f.code}
     if(input.selectionStart===input.value.length)input.value=f.display;
   }
   input.setCustomValidity("");error.textContent="";
 };
 input.onblur=validate;
 form.addEventListener("submit",e=>{
   if(panel.hidden)return;
   validate();
   if(!input.validity.valid){e.preventDefault();e.stopImmediatePropagation();input.reportValidity()}
 },true);
 form.addEventListener("reset",()=>queueMicrotask(()=>show(false)));
 show(false);
});
