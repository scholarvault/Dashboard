/* ScholarVault optional analytics candidate. No tracker loads until explicit permission. */
(function(){
  "use strict";
  var frame=null, ready=false, pending=[], lastPage="";
  var key="sv:cookies", internal="sv-internal", event="sv:analytics-consent";
  var safeHosts={"app.scholarvault.in":true};
  var names={sign_up:true,abstract_submission_completed:true,registration_created:true,research_tool_completed:true};
  var tools={ask_ai:true,citation_audit:true,conference_check:true,conference_finder:true};
  var items={gold_monthly:true,gold_yearly:true,ai_credits_starter:true,ai_credits_research:true,ai_credits_thesis:true,conference_registration:true};
  function read(k){try{return localStorage.getItem(k)}catch(e){return null}}
  function eligible(){
    try{return location.protocol==="https:" && safeHosts[location.hostname]===true && window.top===window && read(internal)!=="1" && JSON.parse(read(key)||"null")?.analytics===true}catch(e){return false}
  }
  try{
    var flag=new URLSearchParams(location.search).get("sv_internal");
    if(flag==="1"||flag==="0"){localStorage.setItem(internal,flag); var u=new URL(location.href);u.searchParams.delete("sv_internal");history.replaceState(history.state,"",u.pathname+u.search+u.hash)}
  }catch(e){}
  function category(path){
    var p=String(path||"/").split("?")[0].split("#")[0];
    var parts=p.split("/").filter(Boolean);
    if(parts.length===0)return "home";
    if(["research","review","organize"].includes(parts[0])){
      var known=["home","overview","settings","plan","conferences","papers","assignments","abstracts","screening","reviewers","invitations","venue","cite","integrity","ask","vault","profile","help","sign-in"];
      return parts[0]+"/"+(known.includes(parts[1])?parts[1]:"workspace");
    }
    if(parts[0]==="c")return "conference";
    if(parts[0]==="p")return "paper";
    if(parts[0]==="v")return "credential";
    if(["sign-in","sign-up","sso-callback"].includes(parts[0]))return "authentication";
    return "other";
  }
  // Preserve only known campaign categories, never an arbitrary query parameter.
  var campaign={};
  try{
    var u=new URLSearchParams(location.search);
    var src=(u.get("utm_source")||"").toLowerCase(),med=(u.get("utm_medium")||"").toLowerCase(),name=(u.get("utm_campaign")||"").toLowerCase();
    if(["google","facebook","instagram","meta","linkedin","email","newsletter","conference","academic_partner"].includes(src))campaign.campaign_source=src;
    if(["cpc","paid_social","organic","email","referral"].includes(med))campaign.campaign_medium=med;
    if(["svacs2027","svacs_2027","svacs-2027","svacs-2027-my","svacs-2027-in","gold","research-tools"].includes(name))campaign.campaign_name=name;
  }catch(e){}
  function safePage(path){
    var c=category(path);
    var ref="";
    try{var u=new URL(document.referrer);if(u.protocol==="https:"||u.protocol==="http:")ref=u.origin+"/"}catch(e){}
    return Object.assign({page_location:location.origin+"/measurement/"+c,page_title:"ScholarVault | "+c,page_referrer:ref},campaign);
  }
  // Keep Google’s automated enhanced-measurement listeners outside the private app document.
  // This same-origin frame has a constant URL, no forms, user text, links or history changes.
  // Only explicit sanitized data is passed to it. The existing website stream is unchanged.
  function clearCookies(){
    if(location.protocol!=="https:"||safeHosts[location.hostname]!==true)return;
    try{
      document.cookie.split(";").forEach(function(pair){
        var k=pair.split("=")[0].trim();
        if(!/^svapp_?ga(?:_|$)/.test(k))return;
        ["","app.scholarvault.in"].forEach(function(domain){document.cookie=k+"=; Max-Age=0; path=/; secure; SameSite=Lax"+(domain?"; domain="+domain:"")});
      })
    }catch(e){}
  }
  function disable(){
    if(frame){
      try{frame.contentWindow.SVMeasurement?.disable()}catch(e){}
      frame.remove();frame=null;
    }
    ready=false;pending=[];lastPage="";
    try{sessionStorage.removeItem("sv:purchase-pending:v1")}catch(e){}
    clearCookies();
  }
  function enqueue(name,data){
    if(!eligible()||!frame)return false;
    try{
      if(ready&&frame.contentWindow.SVMeasurement)return frame.contentWindow.SVMeasurement.send(name,data)===true;
    }catch(e){return false}
    if(pending.length>=100)return false;
    pending.push([name,data]);return true;
  }
  function enable(){
    if(!eligible()){disable();return false}
    if(frame)return true;
    var f=document.createElement("iframe");
    f.hidden=true;f.title="Optional analytics";f.tabIndex=-1;
    f.setAttribute("aria-hidden","true");f.referrerPolicy="no-referrer";
    f.src="/sv-measurement.html";
    f.addEventListener("load",function(){
      if(frame!==f||!eligible())return;
      try{
        var measurement=f.contentWindow.SVMeasurement;
        if(!measurement||!measurement.init(safePage(location.pathname)))return;
        ready=true;var queued=pending;pending=[];
        queued.forEach(function(entry){measurement.send(entry[0],entry[1])});
      }catch(e){pending=[]}
    });
    frame=f;document.body.appendChild(f);return true;
  }
  function page(path){
    if(!enable())return false;
    var data=safePage(path);
    if(lastPage===data.page_location)return false;
    if(!enqueue("page_view",data))return false;
    lastPage=data.page_location;return true;
  }
  function send(name,params){
    if(!enable()||names[name]!==true)return false;
    var p=safePage(location.pathname);
    if(name==="research_tool_completed"){
      if(!params||tools[params.tool_type]!==true)return false;p.tool_type=params.tool_type;
    }
    if(name==="sign_up"){if(!params||params.method!=="email")return false;p.method="email"}
    return enqueue(name,p);
  }
  function purchase(r){
    if(!eligible()||!r||typeof r.transaction_id!=="string"||!/^sv-[0-9a-f]{64}$/.test(r.transaction_id)||!["INR","USD","MYR"].includes(r.currency)||!Number.isFinite(r.value)||r.value<=0||r.value>1e6||!Number.isFinite(r.tax)||r.tax<0||r.tax>1e6||!Array.isArray(r.items)||r.items.length!==1)return false;
    var i=r.items[0];
    if(!i||items[i.item_id]!==true||i.price!==r.value||i.quantity!==1||!enable())return false;
    return enqueue("purchase",Object.assign(safePage(location.pathname),{transaction_id:r.transaction_id,currency:r.currency,value:r.value,tax:r.tax,items:[{item_id:i.item_id,price:r.value,quantity:1}]}));
  }
  function consent(){if(eligible()){enable();page(location.pathname)}else disable()}
  window.SVAnalytics={canMeasure:eligible,page:page,send:send,purchase:purchase};
  window.addEventListener(event,consent);
  window.addEventListener("storage",function(e){if(e.key===key||e.key===internal||e.key===null)consent()});
  // Suppress browser identity/analytics until consent; root router calls the first pageview.
  if(!eligible())disable();
})();
